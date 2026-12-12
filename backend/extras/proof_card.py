"""Frozen Project Proof Card builder and public HTML renderer (no code, secrets, or findings)."""

from __future__ import annotations

import html
import secrets
from typing import Any


def generate_proof_id() -> str:
    """Generate a URL-safe random identifier for a public proof card."""
    return secrets.token_urlsafe(12)


def _normalize_public_result(raw_result: str | None) -> str:
    if not raw_result:
        return "untested"
    low = raw_result.strip().lower()
    if low in {"verified (tested)", "working"}:
        return "working"
    if low == "broken":
        return "broken"
    if low == "not tested by design":
        return "not tested by design"
    return "untested"


def build_frozen_proof_snapshot(
    *,
    project_name: str,
    repo_url: str,
    tested_on: str,
    commit_sha: str | None,
    features: list[dict[str, Any]],
    test_runs: list[dict[str, Any]],
    viva_correct: int,
    viva_total: int,
) -> dict[str, Any]:
    """Build a frozen, public-safe snapshot with zero code, secrets, credentials, or findings."""
    result_by_flow: dict[str, str] = {}
    for tr in test_runs:
        fname = str(tr.get("flow_name", "")).strip()
        if fname:
            result_by_flow[fname] = _normalize_public_result(tr.get("result"))

    features_tested: list[dict[str, str]] = []
    not_tested: list[str] = []
    seen_names: set[str] = set()

    for feat in features:
        label = str(feat.get("ui_label") or "").strip()
        if not label or label in seen_names:
            continue
        seen_names.add(label)
        event_type = feat.get("event_type", "click")
        flow_key = f"{'Submit' if event_type == 'submit' else 'Click'} '{label}'"
        status = result_by_flow.get(flow_key) or result_by_flow.get(label) or "untested"
        features_tested.append({"name": label, "status": status})
        if status in {"untested", "not tested by design"}:
            not_tested.append(f"{label} ({status})")

    # Include any test_runs not directly matched to a feature label
    for fname, status in result_by_flow.items():
        if not any(
            fname == f"Click '{ft['name']}'" or fname == f"Submit '{ft['name']}'" or fname == ft["name"]
            for ft in features_tested
        ):
            features_tested.append({"name": fname, "status": status})
            if status in {"untested", "not tested by design"}:
                not_tested.append(f"{fname} ({status})")

    return {
        "project_name": project_name,
        "repo_url": repo_url,
        "tested_on": tested_on,
        "commit_sha": commit_sha or "unknown",
        "features_tested": features_tested,
        "not_tested": not_tested,
        "viva": {
            "score_correct": viva_correct,
            "score_total": viva_total,
            "label": "self-taken, unsupervised",
        },
    }


def is_proof_out_of_date(proof_commit_sha: str | None, latest_commit_sha: str | None) -> bool:
    """Return True if the repository has a newer commit than the proof card's commit."""
    if not latest_commit_sha or not proof_commit_sha or proof_commit_sha == "unknown":
        return False
    return latest_commit_sha.strip() != proof_commit_sha.strip()


def render_proof_html(snapshot: dict[str, Any], out_of_date: bool = False) -> str:
    """Render a clean, standalone public Proof Card HTML page (never includes code/secrets/findings)."""
    proj = html.escape(str(snapshot.get("project_name", "Project")))
    tested_on = html.escape(str(snapshot.get("tested_on", "")))
    commit_sha = html.escape(str(snapshot.get("commit_sha", "unknown")))
    viva = snapshot.get("viva") or {}
    v_corr = int(viva.get("score_correct", 0))
    v_tot = int(viva.get("score_total", 0))
    v_label = html.escape(str(viva.get("label", "self-taken, unsupervised")))

    out_badge = (
        '<span class="badge badge-warn">out of date — newer commit exists</span>'
        if out_of_date
        else '<span class="badge badge-ok">up to date with latest scanned commit</span>'
    )

    rows_html = []
    for item in snapshot.get("features_tested", []):
        name = html.escape(str(item.get("name", "")))
        st = str(item.get("status", "untested"))
        cls = {
            "working": "badge-ok",
            "broken": "badge-bad",
            "not tested by design": "badge-muted",
        }.get(st, "badge-warn")
        rows_html.append(
            f'<div class="row"><span>{name}</span><span class="badge {cls}">{html.escape(st)}</span></div>'
        )
    features_block = "\n".join(rows_html) if rows_html else '<p class="muted">No features recorded.</p>'

    not_tested_items = snapshot.get("not_tested", [])
    not_tested_block = (
        "<ul>" + "".join(f"<li>{html.escape(str(x))}</li>" for x in not_tested_items) + "</ul>"
        if not_tested_items
        else '<p class="muted">All traced features were executed.</p>'
    )

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{proj} — CodeNadi Project Proof</title>
  <style>
    body {{
      margin: 0; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif;
      background: #070b12; color: #f1f5f9; padding: 32px 16px;
    }}
    .wrap {{ max-width: 780px; margin: 0 auto; display: grid; gap: 18px; }}
    .card {{
      background: #101726; border: 1px solid rgba(148,163,184,0.18);
      border-radius: 14px; padding: 22px 24px;
    }}
    .tag {{ font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.08em; color: #4ade80; font-weight: 700; }}
    h1 {{ margin: 6px 0 6px; font-size: 1.65rem; }}
    .muted {{ color: #94a3b8; font-size: 0.9rem; }}
    .meta {{ display: flex; flex-wrap: wrap; gap: 12px; margin-top: 12px; align-items: center; }}
    .badge {{
      display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 600;
    }}
    .badge-ok {{ background: rgba(34,197,94,0.16); color: #4ade80; border: 1px solid rgba(34,197,94,0.35); }}
    .badge-bad {{ background: rgba(239,68,68,0.16); color: #fca5a5; border: 1px solid rgba(239,68,68,0.35); }}
    .badge-warn {{ background: rgba(245,158,11,0.16); color: #fcd34d; border: 1px solid rgba(245,158,11,0.35); }}
    .badge-muted {{ background: rgba(148,163,184,0.14); color: #cbd5e1; border: 1px solid rgba(148,163,184,0.28); }}
    .row {{
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      padding: 10px 12px; border-radius: 9px; background: #0b111d;
      border: 1px solid rgba(148,163,184,0.12); margin-top: 8px;
    }}
    code {{ background: #0b111d; padding: 2px 6px; border-radius: 6px; font-size: 0.85rem; color: #7dd3fc; }}
  </style>
</head>
<body>
  <div class="wrap">
    <section class="card">
      <div class="tag">CodeNadi Project Proof Card</div>
      <h1>{proj}</h1>
      <div class="meta">
        <span>tested on <strong>{tested_on}</strong></span>
        <span>Commit: <code>{commit_sha[:12]}</code></span>
        {out_badge}
      </div>
    </section>

    <section class="card">
      <div class="tag">Viva Understanding Score</div>
      <div class="row" style="margin-top:10px;">
        <span><strong>{v_corr} / {v_tot}</strong> answered correctly</span>
        <span class="badge badge-muted">{v_label}</span>
      </div>
    </section>

    <section class="card">
      <div class="tag">Features Tested</div>
      {features_block}
    </section>

    <section class="card">
      <div class="tag">Not Tested</div>
      {not_tested_block}
    </section>
  </div>
</body>
</html>"""
