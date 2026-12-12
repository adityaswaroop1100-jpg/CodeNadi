"""CodeNadi's built-in deterministic Graph-Rubric & Template Engine (zero external APIs)."""

import re
from dataclasses import dataclass

from backend.explain.sanitizer import sanitize_for_llm

_OP_SYNONYMS: dict[str, set[str]] = {
    "insert": {"insert", "inserts", "inserted", "add", "adds", "added", "create", "creates", "created", "save", "saves", "saved", "store", "stores", "write", "writes", "post", "submit", "submits"},
    "select": {"select", "selects", "read", "reads", "load", "loads", "loaded", "fetch", "fetches", "fetched", "get", "gets", "list", "lists", "show", "shows", "query", "queries", "refresh", "refreshes"},
    "update": {"update", "updates", "updated", "edit", "edits", "edited", "modify", "modifies", "change", "changes", "patch"},
    "upsert": {"upsert", "upserts", "save", "saves", "update", "updates", "insert", "inserts"},
    "delete": {"delete", "deletes", "deleted", "remove", "removes", "removed", "erase", "drop", "clear"},
}

_VERDICT_SYNONYMS: dict[str, set[str]] = {
    "broken": {"broken", "fail", "fails", "failed", "error", "errors", "doesn't work", "does not work", "not working", "nothing", "no request"},
    "verified": {"works", "working", "verified", "pass", "passes", "passed", "succeed", "succeeds", "succeeded", "ok"},
}


@dataclass
class RubricGradeResult:
    """Structured grade from CodeNadi's deterministic Graph-Rubric Engine."""

    is_correct: bool
    feedback: str
    grading_label: str = "Rubric-graded"


def _tokenize(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9_/-]+", text.lower()))


def _matches_term(term: str, answer_low: str, answer_tokens: set[str]) -> bool:
    t = term.lower()
    if t in answer_low:
        return True
    # Match bare function name without component prefix (e.g. "handleAddNote" for "App.handleAddNote")
    if "." in t and t.split(".")[-1] in answer_low:
        return True
    # Check operation synonyms
    if t in _OP_SYNONYMS:
        return bool(_OP_SYNONYMS[t] & answer_tokens)
    if t in _VERDICT_SYNONYMS:
        return any(syn in answer_low for syn in _VERDICT_SYNONYMS[t])
    return False


def explain_feature_deterministic(fact_summary: str, feature: dict | None = None) -> str:
    """Generate a clean, factual plain-language explanation from graph facts."""
    if not feature:
        return sanitize_for_llm(fact_summary)

    ui_label = feature.get("ui_label", "this control")
    comp = feature.get("component_name", "the component")
    fpath = feature.get("file_path", "")
    line = feature.get("line_number", 1)
    verb = "submits" if feature.get("event_type") == "submit" else "clicks"

    clauses: list[str] = [f"When a user {verb} '{ui_label}' in {comp} ({fpath}:{line})"]

    funcs = feature.get("functions_called") or []
    if funcs:
        f0 = funcs[0]
        clauses.append(f"it runs {f0['name']} ({f0['file_path']}:{f0['line_number']})")

    apis = feature.get("api_routes") or []
    if apis:
        a0 = apis[0]
        clauses.append(f"which sends a {a0.get('method', 'HTTP')} request to {a0['path']}")

    tables = feature.get("tables_touched") or []
    if tables:
        t0 = tables[0]
        op = t0.get("operation", "query")
        clauses.append(f"to {op} data in the '{t0['table']}' Supabase table ({t0['file_path']}:{t0['line_number']})")

    auths = feature.get("auth_actions") or []
    if auths:
        au0 = auths[0]
        clauses.append(f"to call Supabase auth.{au0['action']} ({au0['file_path']}:{au0['line_number']})")

    if feature.get("evidence_label") == "Guess":
        reason = feature.get("unresolved_reason") or "could not be traced to a backend table or route"
        clauses.append(f"(Guess: {reason})")

    return sanitize_for_llm(", ".join(clauses) + ".")


def grade_with_rubric(
    expected_fact: str,
    user_answer: str,
    feature: dict | None = None,
    live_result: str | None = None,
) -> RubricGradeResult:
    """
    Grade a free-text Viva answer deterministically against traced graph & test facts,
    reporting exactly which rubric items were matched vs missed.
    """
    ans_clean = sanitize_for_llm(user_answer).strip()
    if len(ans_clean) < 3:
        return RubricGradeResult(
            is_correct=False,
            feedback=f"Answer is too short. Expected details about: {sanitize_for_llm(expected_fact)}",
        )

    ans_low = ans_clean.lower()
    ans_tokens = _tokenize(ans_clean)

    # Build explicit rubric items: (display_label, match_key)
    rubric_items: list[tuple[str, str]] = []
    if feature:
        for t in feature.get("tables_touched") or []:
            tbl = str(t.get("table", ""))
            if tbl and not tbl.startswith("<"):
                rubric_items.append((f"table '{tbl}'", tbl))
            op = str(t.get("operation", ""))
            if op and op != "query":
                rubric_items.append((f"operation '{op}'", op))
        for a in feature.get("api_routes") or []:
            if a.get("path"):
                rubric_items.append((f"route '{a['path']}'", a["path"]))
        for fn in (feature.get("functions_called") or [])[:1]:
            if fn.get("name"):
                rubric_items.append((f"function '{fn['name']}'", fn["name"]))
        for au in feature.get("auth_actions") or []:
            if au.get("action"):
                rubric_items.append((f"auth '{au['action']}'", au["action"]))
        if live_result == "broken":
            rubric_items.append(("broken live status", "broken"))
        elif live_result == "Verified (tested)":
            rubric_items.append(("working live status", "verified"))

    # Fallback: extract key tokens from expected_fact if no structured feature dict was passed
    if not rubric_items:
        raw_tokens = sorted(
            {
                t
                for t in re.findall(r"[A-Za-z0-9_./-]{4,}", expected_fact)
                if t.lower() not in {"from", "code", "table", "file", "line", "clicking", "submitting", "performs", "verified", "tested"}
            }
        )
        rubric_items = [(tok, tok) for tok in raw_tokens[:4]]

    if not rubric_items:
        return RubricGradeResult(is_correct=True, feedback="Answer recorded against traced feature.")

    matched = [label for label, key in rubric_items if _matches_term(key, ans_low, ans_tokens)]
    missed = [label for label, key in rubric_items if not _matches_term(key, ans_low, ans_tokens)]

    ratio = len(matched) / len(rubric_items)
    is_ok = ratio >= 0.5 or (len(matched) >= 1 and len(rubric_items) <= 2)

    if is_ok:
        feedback = f"Correct ({len(matched)}/{len(rubric_items)} key facts): Matched {', '.join(matched)}."
        if missed:
            feedback += f" (You could also mention: {', '.join(missed)}.)"
    else:
        matched_str = ", ".join(matched) if matched else "none"
        feedback = (
            f"Needs detail ({len(matched)}/{len(rubric_items)} key facts). "
            f"Matched: {matched_str}. Missed: {', '.join(missed)}."
        )

    return RubricGradeResult(is_correct=is_ok, feedback=feedback)
