"""Deterministic Viva question generator backed by project graph facts."""

import hashlib
import re
from dataclasses import dataclass, field

_FALLBACK_TABLES = ["profiles", "sessions", "audit_logs", "settings", "notifications"]
_FALLBACK_ROUTES = ["/api/auth", "/api/profile", "/api/health", "/api/settings"]
_FALLBACK_FUNCS = ["handleReset", "loadDashboard", "validateInput", "syncState"]
_FALLBACK_AUTH = ["signInWithPassword", "signUp", "signOut", "resetPasswordForEmail"]

_ICON_ONLY_RE = re.compile(r"^[\s✕✖×✓✔→←↑↓☰•·+=\-*/|<>()\[\]{}…!?.,:;]+$")
_GENERIC_CONTROL_RE = re.compile(
    r"^(?:button|form|div|span|a|input|select|document\.getElementById|document\.querySelector)(?:\s*\([^)]*\))?$",
    re.I,
)
_EMOJI_RE = re.compile(r"[\U00010000-\U0010ffff\u2460-\u27bf\u2300-\u23ff\ufe0f]+")


def _clean_prompt_label(raw: str) -> str:
    cleaned = re.sub(r"\s*\(onClick\)|\s*\(onSubmit\)", "", raw or "", flags=re.I)
    cleaned = _EMOJI_RE.sub("", cleaned).strip()
    return cleaned or raw


def _is_high_signal_label(raw: str) -> bool:
    cleaned = _clean_prompt_label(raw)
    if len(cleaned) < 2 or len(cleaned) > 60:
        return False
    if _ICON_ONLY_RE.match(cleaned):
        return False
    if _GENERIC_CONTROL_RE.match(cleaned):
        return False
    if re.match(r"^(?:interactive\s+)?\w*button$", cleaned, re.I):
        return False
    if ".addEventListener" in raw or "document.getElementById" in raw:
        return False
    return bool(re.search(r"[A-Za-z0-9]{2,}", cleaned))


@dataclass
class VivaQuestion:
    """A single Viva question derived from a verified/traced project graph fact."""

    question_id: str
    feature_id: str
    feature_label: str
    question_type: str  # "mcq" | "free_text"
    prompt: str
    options: list[str] = field(default_factory=list)
    correct_answer: str = ""
    expected_fact: str = ""
    evidence_ref: str = ""
    hint: str = ""


def _deterministic_options(question_id: str, correct: str, pool: list[str], fallback_pool: list[str]) -> list[str]:
    distractors: list[str] = []
    for item in pool + fallback_pool:
        if item != correct and item not in distractors:
            distractors.append(item)
        if len(distractors) >= 3:
            break
    choices = [correct] + distractors
    return sorted(
        choices,
        key=lambda c: hashlib.sha256(f"{question_id}:{c}".encode("utf-8")).hexdigest(),
    )


def generate_viva_questions(
    features: list[dict],
    graph_nodes: list[dict] | None = None,
    test_runs: list[dict] | None = None,
    include_free_text: bool = False,
    max_questions: int = 10,
) -> list[VivaQuestion]:
    """
    Generate curated, high-signal Viva questions strictly from traced graph facts.
    Every question is answerable from the project map.
    """
    graph_nodes = graph_nodes or []
    test_runs = test_runs or []

    project_tables: list[str] = []
    project_funcs: list[str] = []
    project_routes: list[str] = []
    project_components: list[str] = []

    for n in graph_nodes:
        ntype = n.get("node_type")
        lbl = n.get("label") or ""
        if not lbl or lbl.startswith("<"):
            continue
        if ntype == "table" and lbl not in project_tables:
            project_tables.append(lbl)
        elif ntype == "function" and lbl not in project_funcs:
            if "(" not in lbl and len(lbl) <= 45:
                project_funcs.append(lbl)
        elif ntype == "api_route" and lbl not in project_routes:
            project_routes.append(lbl)
        elif ntype == "component" and lbl not in project_components and lbl != "Module":
            project_components.append(lbl)

    for f in features:
        comp_n = f.get("component_name") or ""
        if comp_n and comp_n != "Module" and comp_n not in project_components:
            project_components.append(comp_n)
        for t in f.get("tables_touched") or []:
            if t.get("table") and not str(t["table"]).startswith("<") and t["table"] not in project_tables:
                project_tables.append(t["table"])
        for fn in f.get("functions_called") or []:
            fname = fn.get("name", "")
            if fname and "(" not in fname and len(fname) <= 45 and fname not in project_funcs:
                project_funcs.append(fname)
        for api in f.get("api_routes") or []:
            if api.get("path") and api["path"] not in project_routes:
                project_routes.append(api["path"])

    test_by_flow = {tr.get("flow_name", ""): tr for tr in test_runs}
    questions: list[VivaQuestion] = []

    # Prefer features traced in code or verified, fall back to all if none traced
    traced_features = [f for f in features if f.get("evidence_label") in {"Found in code", "Verified (tested)"}]
    pool = traced_features if traced_features else features

    # Filter to high-signal named controls when available
    high_signal = [f for f in pool if _is_high_signal_label(f.get("ui_label", ""))]
    candidates = high_signal if high_signal else pool

    # Prioritize backend/auth/API features first, then clean function-backed features
    def _priority(f: dict) -> tuple[int, int]:
        has_backend = bool(f.get("tables_touched") or f.get("api_routes") or f.get("auth_actions"))
        has_fn = bool(f.get("functions_called"))
        return (0 if has_backend else 1 if has_fn else 2, int(f.get("line_number") or 1))

    ordered = sorted(candidates, key=_priority)

    seen_labels: set[str] = set()
    for feat in ordered:
        if len(questions) >= max_questions:
            break
        fid = feat.get("feature_id", "feat")
        raw_label = feat.get("ui_label", fid)
        ui_label = _clean_prompt_label(raw_label)
        if ui_label in seen_labels and len(ordered) > 3:
            continue
        seen_labels.add(ui_label)

        fpath = feat.get("file_path", "")
        line = feat.get("line_number", 1)
        ev_ref = f"{fpath}:{line}"

        tables = [t for t in (feat.get("tables_touched") or []) if not str(t.get("table", "")).startswith("<")]
        apis = feat.get("api_routes") or []
        funcs = feat.get("functions_called") or []
        auths = feat.get("auth_actions") or []

        # 1. Table MCQ
        if tables and len(questions) < max_questions:
            t0 = tables[0]
            tbl = t0["table"]
            op = t0.get("operation", "touch")
            op_phrase = {
                "insert": "save new data to",
                "select": "read data from",
                "update": "update data in",
                "upsert": "save or update data in",
                "delete": "delete data from",
            }.get(op, f"{op} data in")
            qid = f"q_{fid}_table"
            questions.append(
                VivaQuestion(
                    question_id=qid,
                    feature_id=fid,
                    feature_label=ui_label,
                    question_type="mcq",
                    prompt=f"When a user uses '{ui_label}' ({ev_ref}), which database table does the app {op_phrase}?",
                    options=_deterministic_options(qid, tbl, project_tables, _FALLBACK_TABLES),
                    correct_answer=tbl,
                    expected_fact=f"'{ui_label}' performs {op} on table '{tbl}' at {t0.get('file_path')}:{t0.get('line_number')}.",
                    evidence_ref=f"{t0.get('file_path')}:{t0.get('line_number')}",
                    hint=f"Look at the database call in {t0.get('file_path')} around line {t0.get('line_number')}.",
                )
            )

        # 2. API route or Function MCQ
        if apis and len(questions) < max_questions:
            a0 = apis[0]
            apath = a0["path"]
            qid = f"q_{fid}_api"
            questions.append(
                VivaQuestion(
                    question_id=qid,
                    feature_id=fid,
                    feature_label=ui_label,
                    question_type="mcq",
                    prompt=f"Which backend API endpoint handles '{ui_label}' ({ev_ref})?",
                    options=_deterministic_options(qid, apath, project_routes, _FALLBACK_ROUTES),
                    correct_answer=apath,
                    expected_fact=f"'{ui_label}' calls {a0.get('method', '')} {apath} at {a0.get('file_path')}:{a0.get('line_number')}.",
                    evidence_ref=f"{a0.get('file_path')}:{a0.get('line_number')}",
                    hint=f"Check the fetch/API call in {a0.get('file_path')} around line {a0.get('line_number')}.",
                )
            )
        elif funcs and len(questions) < max_questions:
            fn0 = funcs[0]
            fname = fn0["name"]
            qid = f"q_{fid}_fn"
            questions.append(
                VivaQuestion(
                    question_id=qid,
                    feature_id=fid,
                    feature_label=ui_label,
                    question_type="mcq",
                    prompt=f"When a user clicks '{ui_label}' ({ev_ref}), which function in your code handles it?",
                    options=_deterministic_options(qid, fname, project_funcs, _FALLBACK_FUNCS),
                    correct_answer=fname,
                    expected_fact=f"'{ui_label}' invokes {fname} ({fn0.get('file_path')}:{fn0.get('line_number')}).",
                    evidence_ref=f"{fn0.get('file_path')}:{fn0.get('line_number')}",
                    hint=f"Open {fpath} at line {line} to see what runs when '{ui_label}' is clicked.",
                )
            )

        # 3. Auth MCQ
        if auths and len(questions) < max_questions:
            au0 = auths[0]
            act = au0["action"]
            qid = f"q_{fid}_auth"
            questions.append(
                VivaQuestion(
                    question_id=qid,
                    feature_id=fid,
                    feature_label=ui_label,
                    question_type="mcq",
                    prompt=f"Which authentication action runs when a user submits '{ui_label}' ({ev_ref})?",
                    options=_deterministic_options(qid, act, _FALLBACK_AUTH, _FALLBACK_AUTH),
                    correct_answer=act,
                    expected_fact=f"'{ui_label}' calls supabase.auth.{act} at {au0.get('file_path')}:{au0.get('line_number')}.",
                    evidence_ref=f"{au0.get('file_path')}:{au0.get('line_number')}",
                    hint=f"Check the supabase.auth call in {au0.get('file_path')} at line {au0.get('line_number')}.",
                )
            )

        # 3b. Component / Screen Location MCQ (adds variety when project has multiple screens)
        comp_name = feat.get("component_name") or ""
        if (
            comp_name
            and comp_name != "Module"
            and len(project_components) >= 2
            and not tables
            and not apis
            and len(questions) < max_questions
        ):
            qid = f"q_{fid}_comp"
            questions.append(
                VivaQuestion(
                    question_id=qid,
                    feature_id=fid,
                    feature_label=ui_label,
                    question_type="mcq",
                    prompt=f"Which screen or component in your project contains the '{ui_label}' feature?",
                    options=_deterministic_options(qid, comp_name, project_components, ["App", "Dashboard", "Settings", "Home"]),
                    correct_answer=comp_name,
                    expected_fact=f"'{ui_label}' is defined in {comp_name} ({ev_ref}).",
                    evidence_ref=ev_ref,
                    hint=f"Check the component defined in {fpath}.",
                )
            )

        # 4. Optional free-text question
        if include_free_text and len(questions) < max_questions:
            tr = test_by_flow.get(raw_label) or test_by_flow.get(ui_label)
            live_note = f" Live test result: {tr['result']}." if tr else ""
            qid = f"q_{fid}_free"
            questions.append(
                VivaQuestion(
                    question_id=qid,
                    feature_id=fid,
                    feature_label=ui_label,
                    question_type="free_text",
                    prompt=f"Explain in simple words what happens when a user triggers '{ui_label}' ({ev_ref}) — what screen updates or data changes?",
                    options=[],
                    correct_answer="",
                    expected_fact=f"{feat.get('description', '')}{live_note}",
                    evidence_ref=ev_ref,
                    hint=f"Mention the function, screen update, or table traced from {ev_ref}.",
                )
            )

    return questions
