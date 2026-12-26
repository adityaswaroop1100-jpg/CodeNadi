"""FastAPI entrypoint and scan endpoints (Phase 1 ingest + Phase 2 graph)."""

import hashlib
import hmac
import json
import os
import shutil
import sqlite3
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import Cookie, Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from pydantic import BaseModel

from backend.api.auth import extract_current_user, sign_session_token, verify_session_token
from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.jobs import RateLimitExceeded, RateLimiter, ScanJobQueue
from backend.api.logging_config import configure_logging
from backend.explain.adapter import GeminiAdapter
from backend.explain.project_brief import build_project_brief
from backend.extras.change_guard import (
    decrypt_test_credentials,
    diff_snapshots,
    encrypt_test_credentials,
)
from backend.extras.proof_card import (
    build_frozen_proof_snapshot,
    generate_proof_id,
    is_proof_out_of_date,
    render_proof_html,
)
from backend.extras.rescan import compare_scans
from backend.extras.rls_check import check_sql_migrations_rls
from backend.extras.secrets_scan import run_gitleaks_scan
from backend.graph.builder import build_project_graph
from backend.ingest.cloner import (
    CloneError,
    clone_repository,
    compute_repo_file_hashes,
    get_commit_sha,
)
from backend.ingest.detector import detect_stack
from backend.ingest.live_verify import LiveVerificationError, verify_live_site_ownership
from backend.ingest.validator import (
    IngestValidationError,
    validate_live_url,
    validate_ownership,
    validate_repo_url,
)
from backend.parser.ts_parser import parse_repository
from backend.tester.planner import build_test_plan
from backend.tester.runner import run_test_flows
from backend.viva.generator import generate_viva_questions
from backend.viva.scorer import score_viva_submission

logger = configure_logging()
rate_limiter = RateLimiter(window_seconds=3600)
job_queue = ScanJobQueue(max_workers=4)
_webhook_last_seen: dict[str, float] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite tables on startup."""
    init_db()
    yield


app = FastAPI(title="CodeNadi API", version="1.0.0", lifespan=lifespan)

_extra_origins = [
    o.strip()
    for o in os.environ.get("CORS_ORIGINS", "").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://localhost:5173", *_extra_origins],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def current_user_dep(
    authorization: str | None = Header(default=None),
    codenadi_session: str | None = Cookie(default=None),
    codenadi_workspace: str | None = Cookie(default=None),
    settings: Settings = Depends(get_settings),
) -> dict | None:
    """Resolve current user or per-browser guest workspace; enforces 401 when AUTH_REQUIRED=true."""
    user = extract_current_user(
        authorization=authorization,
        codenadi_session=codenadi_session,
        secret=settings.session_secret,
        auth_required=settings.auth_required,
    )
    if user is not None:
        return user
    ws_uid = _workspace_uid_from_cookie(codenadi_workspace, settings)
    if ws_uid is not None:
        return {"uid": ws_uid, "usr": "guest"}
    return None


def _workspace_uid_from_cookie(codenadi_workspace: str | None, settings: Settings) -> int | None:
    if not codenadi_workspace:
        return None
    data = verify_session_token(codenadi_workspace.strip(), settings.session_secret)
    if not data or "uid" not in data:
        return None
    return int(data["uid"])


def _get_or_create_workspace_uid(
    conn: Any,
    settings: Settings,
    user: dict | None,
    codenadi_workspace: str | None,
    response: Response | None,
) -> int:
    """Return the authenticated user's id or an isolated per-browser guest workspace id."""
    if user is not None:
        return int(user["uid"])
    existing = _workspace_uid_from_cookie(codenadi_workspace, settings)
    if existing is not None:
        row = conn.execute("SELECT id FROM users WHERE id = ? LIMIT 1", (existing,)).fetchone()
        if row is not None:
            return existing
    cur = conn.execute(
        "INSERT INTO users (github_id, username, settings_json) VALUES (?, 'guest', '{}')",
        (f"anon:{uuid.uuid4().hex[:16]}",),
    )
    conn.commit()
    new_uid = int(cur.lastrowid)
    token = sign_session_token(new_uid, "guest", settings.session_secret, ttl_seconds=86400 * 30)
    if response is not None:
        response.set_cookie(
            key="codenadi_workspace",
            value=token,
            httponly=True,
            samesite="lax",
            max_age=86400 * 30,
        )
    return new_uid


def _ensure_user_exists(conn: Any, user: dict | None) -> None:
    """Ensure user['uid'] exists in users table (handles ephemeral serverless SQLite containers)."""
    if user is None or "uid" not in user:
        return
    uid = int(user["uid"])
    row = conn.execute("SELECT id FROM users WHERE id = ? LIMIT 1", (uid,)).fetchone()
    if row is None:
        conn.execute(
            "INSERT INTO users (id, github_id, username, settings_json) VALUES (?, ?, ?, '{}')",
            (uid, f"anon:{uid}:{uuid.uuid4().hex[:8]}", str(user.get("usr") or "guest")),
        )
        conn.commit()


def _assert_scan_access(
    conn: Any,
    scan_id: int,
    user: dict | None,
    settings: Settings,
) -> Any:
    """Verify scan exists and belongs to the current user or isolated browser workspace."""
    row = conn.execute(
        """
        SELECT s.*, p.user_id, p.repo_url, p.live_url, p.verification_token, p.verification_status
        FROM scans s
        JOIN projects p ON p.id = s.project_id
        WHERE s.id = ?
        """,
        (scan_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"Scan {scan_id} not found.")
    owner_id = row["user_id"]
    if settings.auth_required:
        if user is None or owner_id != user["uid"]:
            raise HTTPException(status_code=403, detail="Access denied to this scan.")
    else:
        if owner_id is not None and (user is None or owner_id != user["uid"]):
            raise HTTPException(status_code=403, detail="Access denied to this scan.")
    return row


class CreateScanRequest(BaseModel):
    """Payload to start a CodeNadi repository scan."""

    repo_url: str
    live_url: str | None = None
    ownership_confirmed: bool = False


class EvidenceItem(BaseModel):
    """File and line evidence for a detected fact."""

    name: str
    file_path: str
    line_number: int
    evidence_label: str


class FeatureItem(BaseModel):
    """Plain-language traced feature."""

    feature_id: str
    ui_label: str
    event_type: str
    component_name: str
    file_path: str
    line_number: int
    evidence_label: str
    description: str
    functions_called: list[dict] = []
    api_routes: list[dict] = []
    tables_touched: list[dict] = []
    auth_actions: list[dict] = []
    unresolved_reason: str | None = None


class ModuleSummaryItem(BaseModel):
    """Plain-English summary of a page or major UI module."""

    name: str
    file_path: str
    role: str
    sample_actions: list[str] = []


class TechHighlightItem(BaseModel):
    """What a detected framework, library, or table is used for."""

    name: str
    purpose: str


class LanguageRoleItem(BaseModel):
    """Which language is used to build what part of the project."""

    language: str
    file_count: int
    percentage: int
    role: str
    sample_files: list[str] = []


class PitchSectionsItem(BaseModel):
    """Structured multi-part hackathon pitch."""

    hook: str
    solution: str
    architecture: str
    proof: str


class ProjectBriefItem(BaseModel):
    """Comprehensive plain-English project understanding and pitch."""

    project_name: str
    tagline: str
    what_it_does: str
    how_it_works: str
    pages_and_modules: list[ModuleSummaryItem] = []
    tech_highlights: list[TechHighlightItem] = []
    language_breakdown: list[LanguageRoleItem] = []
    key_capabilities: list[str] = []
    pitch_sections: PitchSectionsItem
    full_pitch: str = ""


class ScanResponse(BaseModel):
    """Scan summary response."""

    scan_id: int
    project_id: int
    status: str
    repo_url: str
    live_url: str | None
    languages: list[str]
    frameworks: list[str]
    is_supported: bool
    unsupported_reason: str | None = None
    has_sql_migrations: bool = False
    pulse_verified: int = 0
    pulse_traced: int = 0
    pulse_viva: int = 0
    commit_sha: str | None = None
    evidence: list[EvidenceItem] = []
    features: list[FeatureItem] = []
    unresolved_guesses: list[FeatureItem] = []
    project_brief: ProjectBriefItem | None = None
    graph_nodes: list[dict[str, Any]] = []
    graph_edges: list[dict[str, Any]] = []
    findings: list[dict[str, Any]] = []
    viva_questions: list[dict[str, Any]] = []
    error_message: str | None = None


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness check."""
    return {"status": "ok"}


@app.get("/privacy", response_class=HTMLResponse)
def privacy_page() -> str:
    """Privacy policy page explaining data handling, deletion, and secret masking."""
    return """<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>CodeNadi Privacy</title></head>
<body style="font-family:sans-serif;max-width:720px;margin:2rem auto;line-height:1.6;">
  <h1>CodeNadi Privacy Policy</h1>
  <ul>
    <li><strong>Static parsing only:</strong> CodeNadi never executes code from cloned repositories.</li>
    <li><strong>Immediate cleanup:</strong> Cloned repositories and in-memory test credentials are deleted immediately after each scan/test run by default.</li>
    <li><strong>Opt-in webhook test credentials:</strong> Only when you explicitly opt in for Change Guard push webhooks, a dedicated test account is stored encrypted and can be deleted at any time in Settings. Without opt-in, push checks run code-diff analysis only.</li>
    <li><strong>No full secrets stored:</strong> Detected secrets are stored only as masked previews (e.g. <code>ghp_****uv</code>) and stripped before any optional LLM call.</li>
    <li><strong>Per-user isolation:</strong> Your scans, graphs, findings, and Viva sessions are isolated to your account.</li>
    <li><strong>Least-privilege GitHub sign-in:</strong> CodeNadi requests only <code>read:user</code> scope for sign-in.</li>
  </ul>
</body>
</html>"""


@app.get("/api/auth/github/login")
def github_login(settings: Settings = Depends(get_settings)) -> RedirectResponse:
    """Redirect to GitHub OAuth with least-privilege read:user scope."""
    if not settings.github_client_id:
        raise HTTPException(status_code=501, detail="GitHub OAuth is not configured on this server.")
    params = urlencode(
        {
            "client_id": settings.github_client_id,
            "redirect_uri": settings.github_oauth_redirect_uri,
            "scope": "read:user",
        }
    )
    return RedirectResponse(f"https://github.com/login/oauth/authorize?{params}")


@app.get("/api/auth/github/callback")
def github_callback(
    code: str,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    """Exchange GitHub OAuth code for user identity and set signed HttpOnly cookie."""
    if not settings.github_client_id or not settings.github_client_secret:
        raise HTTPException(status_code=501, detail="GitHub OAuth is not configured.")

    token_resp = httpx.post(
        "https://github.com/login/oauth/access_token",
        headers={"Accept": "application/json"},
        data={
            "client_id": settings.github_client_id,
            "client_secret": settings.github_client_secret,
            "code": code,
            "redirect_uri": settings.github_oauth_redirect_uri,
        },
        timeout=10.0,
    )
    access_token = token_resp.json().get("access_token")
    if not access_token:
        raise HTTPException(status_code=400, detail="GitHub OAuth exchange failed.")

    gh_user = httpx.get(
        "https://api.github.com/user",
        headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        timeout=10.0,
    ).json()
    gh_id = str(gh_user.get("id") or "")
    username = str(gh_user.get("login") or "github-user")
    if not gh_id:
        raise HTTPException(status_code=400, detail="Could not read GitHub user profile.")

    existing = conn.execute("SELECT id FROM users WHERE github_id = ?", (gh_id,)).fetchone()
    if existing:
        user_id = existing["id"]
    else:
        cur = conn.cursor()
        cur.execute("INSERT INTO users (github_id, username) VALUES (?, ?)", (gh_id, username))
        user_id = cur.lastrowid
        conn.commit()

    session_tok = sign_session_token(user_id=user_id, username=username, secret=settings.session_secret)
    resp = RedirectResponse(url="/", status_code=302)
    resp.set_cookie("codenadi_session", session_tok, httponly=True, samesite="lax")
    return resp


@app.get("/api/auth/me")
def auth_me(
    authorization: str | None = Header(default=None),
    codenadi_session: str | None = Cookie(default=None),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Return current signed-in user or null."""
    user = extract_current_user(
        authorization=authorization,
        codenadi_session=codenadi_session,
        secret=settings.session_secret,
        auth_required=False,
    )
    return {
        "user": user,
        "auth_required": settings.auth_required,
        "github_oauth_configured": bool(settings.github_client_id and settings.github_client_secret),
    }


@app.post("/api/auth/logout")
def auth_logout(response: Response) -> dict[str, bool]:
    """Clear session cookie."""
    response.delete_cookie("codenadi_session")
    return {"ok": True}


@app.get("/api/scans")
def list_scans(
    response: Response,
    codenadi_workspace: str | None = Cookie(default=None),
    conn: Any = Depends(db_session),
    user: dict | None = Depends(current_user_dep),
    settings: Settings = Depends(get_settings),
) -> list[dict]:
    """List recent scans scoped to the current user or isolated browser workspace."""
    if settings.auth_required:
        uid = user["uid"] if user else -1
    else:
        uid = _get_or_create_workspace_uid(conn, settings, user, codenadi_workspace, response)

    rows = conn.execute(
        """
        SELECT s.id AS scan_id, s.project_id, s.status, s.started_at, s.finished_at,
               s.pulse_verified, s.pulse_traced, s.pulse_viva,
               s.detected_languages_json, s.detected_frameworks_json,
               s.error_message,
               p.repo_url, p.live_url,
               (SELECT COUNT(*) FROM graph_nodes gn WHERE gn.scan_id = s.id AND gn.node_type = 'feature') AS features_count
        FROM scans s
        JOIN projects p ON p.id = s.project_id
        WHERE p.user_id = ?
        ORDER BY s.id DESC
        LIMIT 25
        """,
        (uid,),
    ).fetchall()
    return [
        {
            "scan_id": r["scan_id"],
            "project_id": r["project_id"],
            "status": r["status"],
            "repo_url": r["repo_url"],
            "live_url": r["live_url"],
            "is_supported": r["status"] != "unsupported",
            "unsupported_reason": r["error_message"] if r["status"] == "unsupported" else None,
            "pulse_verified": r["pulse_verified"],
            "pulse_traced": r["pulse_traced"],
            "pulse_viva": r["pulse_viva"],
            "features_count": r["features_count"],
            "languages": json.loads(r["detected_languages_json"]),
            "frameworks": json.loads(r["detected_frameworks_json"]),
            "started_at": r["started_at"],
            "finished_at": r["finished_at"],
        }
        for r in rows
    ]


def _execute_scan_pipeline(
    payload: CreateScanRequest,
    conn: Any,
    settings: Settings,
    user: dict | None,
) -> ScanResponse:
    """Core synchronous scan execution with cloned code deletion in finally."""
    allow_local = settings.codenadi_allow_local_test_targets
    try:
        validate_ownership(payload.ownership_confirmed)
        repo_url = validate_repo_url(payload.repo_url, allow_local_test_targets=allow_local)
        live_url = validate_live_url(payload.live_url, allow_local_test_targets=allow_local)
    except IngestValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    user_id = user["uid"] if user else None
    verification_token = uuid.uuid4().hex[:24]

    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO projects (user_id, repo_url, live_url, ownership_confirmed, verification_status, verification_token)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (user_id, repo_url, live_url, 1, "ownership_confirmed", verification_token),
    )
    project_id = cur.lastrowid

    cur.execute(
        "INSERT INTO scans (project_id, status) VALUES (?, ?)",
        (project_id, "running"),
    )
    scan_id = cur.lastrowid
    conn.commit()
    logger.info(f"Started scan_id={scan_id} project_id={project_id}")

    clone_dir = Path(settings.clone_base_dir) / f"scan_{scan_id}"
    graph_result = None
    extra_findings = []
    project_brief_dict: dict[str, Any] | None = None
    commit_sha: str | None = None
    file_hashes: dict[str, str] = {}
    try:
        clone_repository(
            repo_url=repo_url,
            dest_dir=clone_dir,
            timeout_seconds=settings.clone_timeout_seconds,
            max_repo_mb=settings.clone_max_repo_mb,
        )
        commit_sha = get_commit_sha(clone_dir)
        file_hashes = compute_repo_file_hashes(clone_dir)
        detection = detect_stack(clone_dir)
        if detection.is_supported:
            parsed_files = parse_repository(clone_dir)
            graph_result = build_project_graph(parsed_files)
            extra_findings.extend(run_gitleaks_scan(clone_dir))
            extra_findings.extend(check_sql_migrations_rls(clone_dir))
            brief = build_project_brief(
                repo_dir=clone_dir,
                repo_url=repo_url,
                languages=detection.languages,
                frameworks=detection.frameworks,
                graph_result=graph_result,
                findings=extra_findings,
                pulse_verified=0,
                pulse_traced=graph_result.pulse_traced if graph_result else 0,
            )
            project_brief_dict = brief.to_dict()
    except CloneError as exc:
        cur.execute(
            """
            UPDATE scans
            SET status = 'failed', finished_at = datetime('now'), error_message = ?
            WHERE id = ?
            """,
            (str(exc), scan_id),
        )
        conn.commit()
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    finally:
        shutil.rmtree(clone_dir, ignore_errors=True)
        logger.info(f"Cleaned up clone_dir for scan_id={scan_id}")

    status = "completed" if detection.is_supported else "unsupported"
    pulse_traced = graph_result.pulse_traced if graph_result else 0

    cur.execute(
        """
        UPDATE scans
        SET status = ?,
            finished_at = datetime('now'),
            pulse_traced = ?,
            detected_languages_json = ?,
            detected_frameworks_json = ?,
            commit_sha = ?,
            error_message = ?
        WHERE id = ?
        """,
        (
            status,
            pulse_traced,
            json.dumps(detection.languages),
            json.dumps(detection.frameworks),
            commit_sha,
            detection.unsupported_reason,
            scan_id,
        ),
    )

    for idx, ev in enumerate(detection.evidence):
        cur.execute(
            """
            INSERT INTO graph_nodes
                (scan_id, node_key, node_type, label, file_path, line_number, evidence_label)
            VALUES (?, ?, 'framework', ?, ?, ?, ?)
            """,
            (scan_id, f"fw_{idx}_{ev.name}", ev.name, ev.file_path, ev.line_number, ev.evidence_label),
        )

    if graph_result:
        for node in graph_result.nodes:
            cur.execute(
                """
                INSERT INTO graph_nodes
                    (scan_id, node_key, node_type, label, file_path, line_number, evidence_label, metadata_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    scan_id,
                    node["node_key"],
                    node["node_type"],
                    node["label"],
                    node["file_path"],
                    node["line_number"],
                    node["evidence_label"],
                    json.dumps(node.get("metadata", {})),
                ),
            )
        for edge in graph_result.edges:
            cur.execute(
                """
                INSERT INTO graph_edges
                    (scan_id, source_key, target_key, edge_type, metadata_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    scan_id,
                    edge["source_key"],
                    edge["target_key"],
                    edge["edge_type"],
                    json.dumps(edge.get("metadata", {})),
                ),
            )
        for feat in graph_result.features:
            cur.execute(
                """
                INSERT INTO graph_nodes
                    (scan_id, node_key, node_type, label, file_path, line_number, evidence_label, metadata_json)
                VALUES (?, ?, 'feature', ?, ?, ?, ?, ?)
                """,
                (
                    scan_id,
                    feat.feature_id,
                    feat.ui_label,
                    feat.file_path,
                    feat.line_number,
                    feat.evidence_label,
                    json.dumps(
                        {
                            "event_type": feat.event_type,
                            "component_name": feat.component_name,
                            "description": feat.description,
                            "functions_called": feat.functions_called,
                            "api_routes": feat.api_routes,
                            "tables_touched": feat.tables_touched,
                            "auth_actions": feat.auth_actions,
                            "unresolved_reason": feat.unresolved_reason,
                        }
                    ),
                ),
            )

    for sf in extra_findings:
        cur.execute(
            """
            INSERT INTO findings
                (scan_id, finding_type, severity, file_path, line_number, evidence_label, masked_preview, fix_prompt, metadata_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                scan_id,
                sf.finding_type,
                sf.severity,
                sf.file_path,
                sf.line_number,
                sf.evidence_label,
                sf.masked_preview,
                sf.fix_prompt,
                json.dumps({"description": sf.description}),
            ),
        )

    if project_brief_dict is not None:
        cur.execute(
            """
            INSERT INTO graph_nodes
                (scan_id, node_key, node_type, label, file_path, line_number, evidence_label, metadata_json)
            VALUES (?, 'project_brief', 'project_brief', ?, '', 1, 'Found in code', ?)
            """,
            (scan_id, project_brief_dict.get("project_name", ""), json.dumps(project_brief_dict)),
        )

    cur.execute(
        """
        INSERT INTO graph_nodes
            (scan_id, node_key, node_type, label, file_path, line_number, evidence_label, metadata_json)
        VALUES (?, 'snapshot_meta', 'snapshot_meta', ?, '', 1, 'Found in code', ?)
        """,
        (scan_id, commit_sha or "", json.dumps({"commit_sha": commit_sha, "file_hashes": file_hashes})),
    )

    conn.commit()

    features_out = [FeatureItem(**feat.__dict__) for feat in graph_result.features] if graph_result else []
    guesses_out = [FeatureItem(**feat.__dict__) for feat in graph_result.unresolved_guesses] if graph_result else []
    nodes_out = (
        [
            {
                "node_key": node_id,
                "node_type": attrs.get("node_type", ""),
                "label": attrs.get("label", ""),
                "file_path": attrs.get("file_path"),
                "line_number": attrs.get("line_number"),
                "evidence_label": attrs.get("evidence_label", "Found in code"),
            }
            for node_id, attrs in graph_result.graph.nodes(data=True)
        ]
        if graph_result
        else []
    )
    edges_out = (
        [
            {
                "source_key": src,
                "target_key": dst,
                "edge_type": attrs.get("edge_type", "calls"),
            }
            for src, dst, attrs in graph_result.graph.edges(data=True)
        ]
        if graph_result
        else []
    )
    findings_out = [
        {
            "finding_type": sf.finding_type,
            "severity": sf.severity,
            "file_path": sf.file_path,
            "line_number": sf.line_number,
            "evidence_label": sf.evidence_label,
            "masked_preview": sf.masked_preview,
            "fix_prompt": sf.fix_prompt,
            "description": sf.description,
        }
        for sf in extra_findings
    ]

    viva_out = (
        [
            {
                "question_id": q.question_id,
                "feature_id": q.feature_id,
                "feature_label": q.feature_label,
                "question_type": q.question_type,
                "prompt": q.prompt,
                "options": q.options,
                "correct_answer": q.correct_answer,
                "expected_fact": q.expected_fact,
                "evidence_ref": q.evidence_ref,
                "hint": q.hint,
            }
            for q in generate_viva_questions(
                [feat.__dict__ for feat in graph_result.features],
                graph_nodes=nodes_out,
                include_free_text=False,
            )
        ]
        if graph_result and detection.is_supported
        else []
    )

    return ScanResponse(
        scan_id=scan_id,
        project_id=project_id,
        status=status,
        repo_url=repo_url,
        live_url=live_url,
        languages=detection.languages,
        frameworks=detection.frameworks,
        is_supported=detection.is_supported,
        unsupported_reason=detection.unsupported_reason,
        has_sql_migrations=detection.has_sql_migrations,
        pulse_verified=0,
        pulse_traced=pulse_traced,
        pulse_viva=0,
        commit_sha=commit_sha,
        evidence=[
            EvidenceItem(
                name=ev.name,
                file_path=ev.file_path,
                line_number=ev.line_number,
                evidence_label=ev.evidence_label,
            )
            for ev in detection.evidence
        ],
        features=features_out,
        unresolved_guesses=guesses_out,
        project_brief=ProjectBriefItem(**project_brief_dict) if project_brief_dict else None,
        graph_nodes=nodes_out,
        graph_edges=edges_out,
        findings=findings_out,
        viva_questions=viva_out,
        error_message=detection.unsupported_reason,
    )


def _rate_key(request: Request, user: dict | None) -> str:
    if user is not None:
        return f"user:{user['uid']}"
    host = request.client.host if request.client else "unknown"
    return f"ip:{host}"


@app.post("/api/scans", response_model=ScanResponse)
def create_scan(
    payload: CreateScanRequest,
    request: Request,
    response: Response,
    codenadi_workspace: str | None = Cookie(default=None),
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> ScanResponse:
    """Validate ownership/URLs, enforce rate limit, clone repo (never execute), and scan."""
    try:
        rate_limiter.check_and_record(_rate_key(request, user), settings.rate_limit_scans_per_hour)
    except RateLimitExceeded as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    effective_user = user
    if effective_user is None and not settings.auth_required:
        ws_uid = _get_or_create_workspace_uid(conn, settings, None, codenadi_workspace, response)
        effective_user = {"uid": ws_uid, "usr": "guest"}
    _ensure_user_exists(conn, effective_user)
    return _execute_scan_pipeline(payload, conn, settings, effective_user)


@app.post("/api/scans/async")
def create_scan_async(
    payload: CreateScanRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Enqueue a scan on the background job queue with timeout & rate limits."""
    try:
        rate_limiter.check_and_record(_rate_key(request, user), settings.rate_limit_scans_per_hour)
    except RateLimitExceeded as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc

    allow_local = settings.codenadi_allow_local_test_targets
    try:
        validate_ownership(payload.ownership_confirmed)
        validate_repo_url(payload.repo_url, allow_local_test_targets=allow_local)
        validate_live_url(payload.live_url, allow_local_test_targets=allow_local)
    except IngestValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    def _job_fn() -> dict:
        job_conn = get_connection(settings.database_url)
        try:
            res = _execute_scan_pipeline(payload, job_conn, settings, user)
            return res.model_dump()
        finally:
            job_conn.close()

    job = job_queue.enqueue(
        _job_fn,
        user_id=user["uid"] if user else None,
        timeout_seconds=settings.scan_timeout_seconds,
    )
    return {"job_id": job.job_id, "status": job.status}


@app.get("/api/jobs/{job_id}")
def get_job_status(
    job_id: str,
    user: dict | None = Depends(current_user_dep),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Poll background scan job status (enforcing per-user isolation)."""
    job = job_queue.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    if settings.auth_required and (user is None or job.user_id != user["uid"]):
        raise HTTPException(status_code=403, detail="Access denied to this job.")
    if user is not None and job.user_id is not None and job.user_id != user["uid"]:
        raise HTTPException(status_code=403, detail="Access denied to this job.")
    return {
        "job_id": job.job_id,
        "status": job.status,
        "scan_id": job.scan_id,
        "result": job.result,
        "error_message": job.error_message,
    }


def _load_features(conn: sqlite3.Connection, scan_id: int) -> tuple[list[FeatureItem], list[FeatureItem]]:
    feat_rows = conn.execute(
        """
        SELECT node_key, label, file_path, line_number, evidence_label, metadata_json
        FROM graph_nodes
        WHERE scan_id = ? AND node_type = 'feature'
        ORDER BY id ASC
        """,
        (scan_id,),
    ).fetchall()
    features: list[FeatureItem] = []
    guesses: list[FeatureItem] = []
    for r in feat_rows:
        meta = json.loads(r["metadata_json"])
        item = FeatureItem(
            feature_id=r["node_key"],
            ui_label=r["label"],
            event_type=meta.get("event_type", "click"),
            component_name=meta.get("component_name", ""),
            file_path=r["file_path"] or "",
            line_number=r["line_number"] or 1,
            evidence_label=r["evidence_label"],
            description=meta.get("description", ""),
            functions_called=meta.get("functions_called", []),
            api_routes=meta.get("api_routes", []),
            tables_touched=meta.get("tables_touched", []),
            auth_actions=meta.get("auth_actions", []),
            unresolved_reason=meta.get("unresolved_reason"),
        )
        features.append(item)
        if item.evidence_label == "Guess":
            guesses.append(item)
    return features, guesses


@app.get("/api/scans/{scan_id}", response_model=ScanResponse)
def get_scan(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> ScanResponse:
    """Fetch a stored scan, its detected stack, evidence, and traced features."""
    row = _assert_scan_access(conn, scan_id, user, settings)

    ev_rows = conn.execute(
        """
        SELECT label, file_path, line_number, evidence_label
        FROM graph_nodes
        WHERE scan_id = ? AND node_type = 'framework'
        """,
        (scan_id,),
    ).fetchall()

    features, guesses = _load_features(conn, scan_id)
    brief_row = conn.execute(
        """
        SELECT metadata_json
        FROM graph_nodes
        WHERE scan_id = ? AND node_type = 'project_brief'
        LIMIT 1
        """,
        (scan_id,),
    ).fetchone()
    project_brief = None
    if brief_row and brief_row["metadata_json"]:
        try:
            project_brief = ProjectBriefItem(**json.loads(brief_row["metadata_json"]))
        except Exception:
            project_brief = None
    languages = json.loads(row["detected_languages_json"])
    frameworks = json.loads(row["detected_frameworks_json"])
    is_supported = row["status"] in {"detected", "completed"}

    return ScanResponse(
        scan_id=row["id"],
        project_id=row["project_id"],
        status=row["status"],
        repo_url=row["repo_url"],
        live_url=row["live_url"],
        languages=languages,
        frameworks=frameworks,
        is_supported=is_supported,
        unsupported_reason=row["error_message"] if not is_supported else None,
        pulse_verified=row["pulse_verified"],
        pulse_traced=row["pulse_traced"],
        pulse_viva=row["pulse_viva"],
        commit_sha=row["commit_sha"] if "commit_sha" in row.keys() else None,
        evidence=[
            EvidenceItem(
                name=r["label"],
                file_path=r["file_path"],
                line_number=r["line_number"],
                evidence_label=r["evidence_label"],
            )
            for r in ev_rows
        ],
        features=features,
        unresolved_guesses=guesses,
        project_brief=project_brief,
        error_message=row["error_message"],
    )


@app.get("/api/scans/{scan_id}/graph")
def get_scan_graph(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Return full NetworkX nodes, edges, and traced features for a scan."""
    scan = _assert_scan_access(conn, scan_id, user, settings)

    node_rows = conn.execute(
        """
        SELECT node_key, node_type, label, file_path, line_number, evidence_label, metadata_json
        FROM graph_nodes
        WHERE scan_id = ? AND node_type NOT IN ('framework', 'feature')
        """,
        (scan_id,),
    ).fetchall()
    edge_rows = conn.execute(
        """
        SELECT source_key, target_key, edge_type, metadata_json
        FROM graph_edges
        WHERE scan_id = ?
        """,
        (scan_id,),
    ).fetchall()
    features, guesses = _load_features(conn, scan_id)

    return {
        "scan_id": scan_id,
        "pulse_traced": scan["pulse_traced"],
        "nodes": [
            {
                "node_key": r["node_key"],
                "node_type": r["node_type"],
                "label": r["label"],
                "file_path": r["file_path"],
                "line_number": r["line_number"],
                "evidence_label": r["evidence_label"],
                "metadata": json.loads(r["metadata_json"]),
            }
            for r in node_rows
        ],
        "edges": [
            {
                "source_key": r["source_key"],
                "target_key": r["target_key"],
                "edge_type": r["edge_type"],
                "metadata": json.loads(r["metadata_json"]),
            }
            for r in edge_rows
        ],
        "features": [f.model_dump() for f in features],
        "unresolved_guesses": [g.model_dump() for g in guesses],
    }


class RunLiveTestRequest(BaseModel):
    """Payload to run Playwright live tests for a scan (passwords are never stored)."""

    live_url: str | None = None
    selected_feature_ids: list[str] | None = None
    test_email: str | None = None
    test_password: str | None = None


@app.get("/api/scans/{scan_id}/verification-token")
def get_verification_token(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Return the live-site verification token and instructions for a scan's project."""
    row = _assert_scan_access(conn, scan_id, user, settings)
    token = row["verification_token"] or ""
    return {
        "scan_id": scan_id,
        "live_url": row["live_url"],
        "verification_token": token,
        "verification_status": row["verification_status"],
        "file_path": "/.well-known/codenadi-verify.txt",
        "expected_content": f"codenadi-verify={token}",
    }


class VerifyLiveSiteRequest(BaseModel):
    """Payload to verify live-site ownership via /.well-known/codenadi-verify.txt."""

    live_url: str | None = None


@app.post("/api/scans/{scan_id}/verify-live")
def verify_scan_live_site(
    scan_id: int,
    payload: VerifyLiveSiteRequest,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Verify /.well-known/codenadi-verify.txt on the live site and mark project live_verified."""
    row = _assert_scan_access(conn, scan_id, user, settings)
    target_url = (payload.live_url or row["live_url"] or "").strip()
    if not target_url:
        raise HTTPException(status_code=400, detail="Enter your Live Site URL first.")
    try:
        validated_url = validate_live_url(
            target_url,
            allow_local_test_targets=settings.codenadi_allow_local_test_targets,
        )
        verify_live_site_ownership(
            validated_url,
            expected_token=row["verification_token"] or "",
            allow_local_test_targets=settings.codenadi_allow_local_test_targets,
        )
    except (IngestValidationError, LiveVerificationError) as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    conn.execute(
        "UPDATE projects SET live_url = ?, verification_status = 'live_verified' WHERE id = ?",
        (validated_url, row["project_id"]),
    )
    conn.commit()
    return {"scan_id": scan_id, "live_url": validated_url, "verification_status": "live_verified"}


@app.post("/api/scans/{scan_id}/test")
def run_scan_live_tests(
    scan_id: int,
    payload: RunLiveTestRequest,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Run Playwright live tests on traced flows (skipping delete/payment actions)."""
    scan = _assert_scan_access(conn, scan_id, user, settings)

    raw_live_url = payload.live_url or scan["live_url"]
    if not raw_live_url:
        raise HTTPException(status_code=400, detail="live_url is required to run live tests.")

    try:
        live_url = validate_live_url(
            raw_live_url,
            allow_local_test_targets=settings.codenadi_allow_local_test_targets,
        )
    except IngestValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    assert live_url is not None
    if settings.require_live_site_verification:
        try:
            verify_live_site_ownership(
                live_url=live_url,
                expected_token=scan["verification_token"] or "",
                allow_local_test_targets=settings.codenadi_allow_local_test_targets,
            )
            conn.execute(
                "UPDATE projects SET verification_status = 'live_verified' WHERE id = ?",
                (scan["project_id"],),
            )
            conn.commit()
        except LiveVerificationError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
    features, _ = _load_features(conn, scan_id)
    feat_dicts = [f.model_dump() for f in features]

    plans = build_test_plan(
        features=feat_dicts,
        live_url=live_url,
        selected_feature_ids=payload.selected_feature_ids,
        test_email=payload.test_email,
        test_password=payload.test_password,
    )

    screenshot_dir = Path(settings.clone_base_dir) / "screenshots"
    results = run_test_flows(
        flows=plans,
        live_url=live_url,
        screenshot_dir=screenshot_dir,
        scan_id=scan_id,
    )

    # Clear previous test_runs for this scan and persist new ones (never store passwords)
    conn.execute("DELETE FROM test_runs WHERE scan_id = ?", (scan_id,))
    verified_count = 0
    for res in results:
        if res.result == "Verified (tested)":
            verified_count += 1
            conn.execute(
                """
                UPDATE graph_nodes
                SET evidence_label = 'Verified (tested)'
                WHERE scan_id = ? AND node_key = ?
                """,
                (scan_id, res.feature_id),
            )
        conn.execute(
            """
            INSERT INTO test_runs (scan_id, flow_name, result, screenshot_path, error_message)
            VALUES (?, ?, ?, ?, ?)
            """,
            (scan_id, res.flow_name, res.result, res.screenshot_path, res.error_message),
        )

    conn.execute(
        "UPDATE scans SET pulse_verified = ? WHERE id = ?",
        (verified_count, scan_id),
    )
    conn.execute(
        "DELETE FROM findings WHERE scan_id = ? AND finding_type = 'broken_feature'",
        (scan_id,),
    )
    for res in results:
        if res.result == "broken":
            conn.execute(
                """
                INSERT INTO findings
                    (scan_id, finding_type, severity, file_path, line_number, evidence_label, masked_preview, fix_prompt, metadata_json)
                VALUES (?, 'broken_feature', 'high', NULL, NULL, 'Verified (tested)', ?, ?, ?)
                """,
                (
                    scan_id,
                    res.flow_name,
                    (
                        f"Fix broken UI flow '{res.flow_name}': {res.error_message}. "
                        f"Ensure the handler triggers the expected Supabase/API request, succeeds (HTTP 2xx), "
                        f"updates the visible UI, and logs zero console errors."
                    ),
                    json.dumps({"description": f"Live test marked '{res.flow_name}' broken: {res.error_message}"}),
                ),
            )

    conn.commit()

    return {
        "scan_id": scan_id,
        "live_url": live_url,
        "pulse_verified": verified_count,
        "test_runs": [
            {
                "feature_id": r.feature_id,
                "flow_name": r.flow_name,
                "result": r.result,
                "evidence_label": r.evidence_label,
                "screenshot_path": r.screenshot_path,
                "error_message": r.error_message,
                "visible_change": r.visible_change,
                "console_errors": r.console_errors or [],
                "matched_requests": r.matched_requests or [],
            }
            for r in results
        ],
    }


@app.get("/api/scans/{scan_id}/tests")
def get_scan_tests(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Fetch stored Playwright test results for a scan."""
    scan = _assert_scan_access(conn, scan_id, user, settings)

    rows = conn.execute(
        """
        SELECT flow_name, result, screenshot_path, error_message, created_at
        FROM test_runs
        WHERE scan_id = ?
        ORDER BY id ASC
        """,
        (scan_id,),
    ).fetchall()
    return {
        "scan_id": scan_id,
        "pulse_verified": scan["pulse_verified"],
        "test_runs": [dict(r) for r in rows],
    }


@app.get("/api/scans/{scan_id}/screenshots/{filename}")
def get_scan_screenshot(
    scan_id: int,
    filename: str,
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    """Serve a Playwright screenshot safely by basename for a scan."""
    safe_name = Path(filename).name
    if not safe_name.startswith(f"scan_{scan_id}_") or not safe_name.endswith(".png"):
        raise HTTPException(status_code=400, detail="Invalid screenshot filename.")
    shot_path = Path(settings.clone_base_dir) / "screenshots" / safe_name
    if not shot_path.exists():
        raise HTTPException(status_code=404, detail="Screenshot not found.")
    return FileResponse(shot_path, media_type="image/png")


class StartVivaRequest(BaseModel):
    """Payload to start a Viva quiz session for a scan."""

    include_free_text: bool = False


class SubmitVivaRequest(BaseModel):
    """Payload to submit Viva answers."""

    session_id: int
    answers: dict[str, str]


@app.post("/api/scans/{scan_id}/viva/start")
def start_viva_session(
    scan_id: int,
    payload: StartVivaRequest,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Generate Viva questions from the project's graph facts and create a session."""
    _assert_scan_access(conn, scan_id, user, settings)

    features, _ = _load_features(conn, scan_id)
    node_rows = conn.execute(
        """
        SELECT node_key, node_type, label, file_path, line_number, evidence_label
        FROM graph_nodes
        WHERE scan_id = ? AND node_type NOT IN ('framework', 'feature')
        """,
        (scan_id,),
    ).fetchall()
    test_rows = conn.execute(
        "SELECT flow_name, result FROM test_runs WHERE scan_id = ?",
        (scan_id,),
    ).fetchall()

    questions = generate_viva_questions(
        features=[f.model_dump() for f in features],
        graph_nodes=[dict(r) for r in node_rows],
        test_runs=[dict(r) for r in test_rows],
        include_free_text=payload.include_free_text,
    )
    q_dicts = [q.__dict__ for q in questions]

    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO viva_sessions (scan_id, questions_json, score_total)
        VALUES (?, ?, ?)
        """,
        (scan_id, json.dumps(q_dicts), len(q_dicts)),
    )
    session_id = cur.lastrowid
    conn.commit()

    return {
        "session_id": session_id,
        "scan_id": scan_id,
        "questions": [
            {
                "question_id": q.question_id,
                "feature_id": q.feature_id,
                "feature_label": q.feature_label,
                "question_type": q.question_type,
                "prompt": q.prompt,
                "options": q.options,
                "evidence_ref": q.evidence_ref,
                "hint": q.hint,
            }
            for q in questions
        ],
    }


@app.post("/api/scans/{scan_id}/viva/submit")
def submit_viva_session(
    scan_id: int,
    payload: SubmitVivaRequest,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Score Viva answers (MCQ exact-match; free-text LLM or rule-graded) and update pulse_viva."""
    _assert_scan_access(conn, scan_id, user, settings)
    sess = conn.execute(
        "SELECT * FROM viva_sessions WHERE id = ? AND scan_id = ?",
        (payload.session_id, scan_id),
    ).fetchone()
    if sess is None:
        raise HTTPException(status_code=404, detail="Viva session not found.")

    questions = json.loads(sess["questions_json"])
    features, _ = _load_features(conn, scan_id)
    features_by_id = {f.feature_id: f.model_dump() for f in features}
    test_rows = conn.execute(
        "SELECT flow_name, result FROM test_runs WHERE scan_id = ?",
        (scan_id,),
    ).fetchall()
    live_results_by_flow = {r["flow_name"]: r["result"] for r in test_rows}

    llm = GeminiAdapter(api_key=settings.gemini_api_key, model=settings.gemini_model)
    result = score_viva_submission(
        questions=questions,
        answers=payload.answers,
        llm_provider=llm,
        features_by_id=features_by_id,
        live_results_by_flow=live_results_by_flow,
    )

    conn.execute(
        """
        UPDATE viva_sessions
        SET answers_json = ?,
            feedback_json = ?,
            score_correct = ?,
            score_total = ?
        WHERE id = ?
        """,
        (
            json.dumps(payload.answers),
            json.dumps(
                {
                    "per_feature_scores": result["per_feature_scores"],
                    "graded_answers": result["graded_answers"],
                }
            ),
            result["score_correct"],
            result["score_total"],
            payload.session_id,
        ),
    )
    conn.execute(
        "UPDATE scans SET pulse_viva = ? WHERE id = ?",
        (result["score_correct"], scan_id),
    )
    conn.commit()

    return {
        "session_id": payload.session_id,
        "scan_id": scan_id,
        "pulse_viva": result["score_correct"],
        **result,
    }


@app.get("/api/scans/{scan_id}/viva")
def get_latest_viva(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Return the latest Viva session and scores for a scan."""
    scan = _assert_scan_access(conn, scan_id, user, settings)

    sess = conn.execute(
        "SELECT * FROM viva_sessions WHERE scan_id = ? ORDER BY id DESC LIMIT 1",
        (scan_id,),
    ).fetchone()
    if sess is None:
        return {"scan_id": scan_id, "pulse_viva": scan["pulse_viva"], "session": None}

    fb = json.loads(sess["feedback_json"]) if sess["feedback_json"] else {}
    return {
        "scan_id": scan_id,
        "pulse_viva": scan["pulse_viva"],
        "session": {
            "session_id": sess["id"],
            "score_correct": sess["score_correct"],
            "score_total": sess["score_total"],
            "per_feature_scores": fb.get("per_feature_scores", []),
            "graded_answers": fb.get("graded_answers", []),
        },
    }


def _load_findings(conn: sqlite3.Connection, scan_id: int) -> list[dict]:
    rows = conn.execute(
        """
        SELECT id, finding_type, severity, file_path, line_number, evidence_label,
               masked_preview, fix_prompt, metadata_json
        FROM findings
        WHERE scan_id = ?
        ORDER BY id ASC
        """,
        (scan_id,),
    ).fetchall()
    out: list[dict] = []
    for r in rows:
        meta = json.loads(r["metadata_json"]) if r["metadata_json"] else {}
        out.append(
            {
                "id": r["id"],
                "finding_type": r["finding_type"],
                "severity": r["severity"],
                "file_path": r["file_path"],
                "line_number": r["line_number"],
                "evidence_label": r["evidence_label"],
                "masked_preview": r["masked_preview"],
                "fix_prompt": r["fix_prompt"],
                "description": meta.get("description", ""),
            }
        )
    return out


@app.get("/api/scans/{scan_id}/findings")
def get_scan_findings(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Return supporting security & broken-feature findings separately from Pulse numbers."""
    _assert_scan_access(conn, scan_id, user, settings)
    return {"scan_id": scan_id, "findings": _load_findings(conn, scan_id)}


@app.post("/api/scans/{scan_id}/rescan", response_model=ScanResponse)
def rescan_project(
    scan_id: int,
    request: Request,
    response: Response,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> ScanResponse:
    """Re-scan the project from an existing scan (preserving ownership confirmation)."""
    _assert_scan_access(conn, scan_id, user, settings)
    row = conn.execute(
        """
        SELECT p.repo_url, p.live_url, p.ownership_confirmed
        FROM scans s
        JOIN projects p ON p.id = s.project_id
        WHERE s.id = ?
        """,
        (scan_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"Scan {scan_id} not found.")

    return create_scan(
        payload=CreateScanRequest(
            repo_url=row["repo_url"],
            live_url=row["live_url"],
            ownership_confirmed=bool(row["ownership_confirmed"]),
        ),
        request=request,
        response=response,
        conn=conn,
        settings=settings,
        user=user,
    )


@app.get("/api/scans/{before_scan_id}/compare/{after_scan_id}")
def compare_two_scans(
    before_scan_id: int,
    after_scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Compare before vs after scans (Pulse numbers and findings diff)."""
    before_row = _assert_scan_access(conn, before_scan_id, user, settings)
    after_row = _assert_scan_access(conn, after_scan_id, user, settings)

    before_dict = {**dict(before_row), "scan_id": before_row["id"], "findings": _load_findings(conn, before_scan_id)}
    after_dict = {**dict(after_row), "scan_id": after_row["id"], "findings": _load_findings(conn, after_scan_id)}
    return compare_scans(before_dict, after_dict)


@app.get("/api/scans/{scan_id}/explain")
def explain_scan_features(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict:
    """Return plain-language explanations per feature, cached per scan in graph_nodes."""
    _assert_scan_access(conn, scan_id, user, settings)
    features, _ = _load_features(conn, scan_id)

    cached_rows = conn.execute(
        """
        SELECT node_key, metadata_json
        FROM graph_nodes
        WHERE scan_id = ? AND node_type = 'feature_explanation'
        """,
        (scan_id,),
    ).fetchall()
    cached = {r["node_key"]: json.loads(r["metadata_json"]).get("explanation", "") for r in cached_rows}

    llm = GeminiAdapter(api_key=settings.gemini_api_key, model=settings.gemini_model)
    explanations: list[dict] = []
    for feat in features:
        cache_key = f"explain_{feat.feature_id}"
        if cache_key in cached:
            text = cached[cache_key]
        else:
            text = llm.explain_feature(feat.description, feature=feat.model_dump())
            conn.execute(
                """
                INSERT INTO graph_nodes
                    (scan_id, node_key, node_type, label, file_path, line_number, evidence_label, metadata_json)
                VALUES (?, ?, 'feature_explanation', ?, ?, ?, ?, ?)
                """,
                (
                    scan_id,
                    cache_key,
                    feat.ui_label,
                    feat.file_path,
                    feat.line_number,
                    feat.evidence_label,
                    json.dumps({"explanation": text}),
                ),
            )
        explanations.append(
            {
                "feature_id": feat.feature_id,
                "ui_label": feat.ui_label,
                "explanation": text,
                "evidence_label": feat.evidence_label,
            }
        )
    conn.commit()
    return {"scan_id": scan_id, "llm_used": llm.is_available, "explanations": explanations}


def _load_snapshot_data(conn: Any, scan_id: int) -> tuple[str | None, dict[str, str], list[dict], list[dict]]:
    scan_row = conn.execute("SELECT commit_sha FROM scans WHERE id = ?", (scan_id,)).fetchone()
    commit_sha = scan_row["commit_sha"] if scan_row else None
    meta_row = conn.execute(
        "SELECT metadata_json FROM graph_nodes WHERE scan_id = ? AND node_type = 'snapshot_meta' LIMIT 1",
        (scan_id,),
    ).fetchone()
    file_hashes: dict[str, str] = {}
    if meta_row and meta_row["metadata_json"]:
        meta = json.loads(meta_row["metadata_json"])
        commit_sha = commit_sha or meta.get("commit_sha")
        file_hashes = meta.get("file_hashes", {})

    features, _ = _load_features(conn, scan_id)
    feat_dicts = [f.model_dump() for f in features]

    test_rows = conn.execute(
        "SELECT flow_name, result, screenshot_path FROM test_runs WHERE scan_id = ?",
        (scan_id,),
    ).fetchall()
    test_dicts: list[dict] = []
    prefix = f"scan_{scan_id}_"
    for r in test_rows:
        fid = None
        shot = r["screenshot_path"] or ""
        if shot:
            stem = Path(shot).stem
            if stem.startswith(prefix):
                fid = stem[len(prefix):]
        test_dicts.append({"feature_id": fid, "flow_name": r["flow_name"], "result": r["result"]})
    return commit_sha, file_hashes, feat_dicts, test_dicts


@app.get("/api/scans/{scan_id}/change-guard")
def get_change_guard_diff(
    scan_id: int,
    baseline_scan_id: int | None = None,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Compare a scan snapshot against an earlier snapshot and attribute likely changed-file causes."""
    row = _assert_scan_access(conn, scan_id, user, settings)
    if baseline_scan_id is None:
        prev = conn.execute(
            """
            SELECT s.id
            FROM scans s
            JOIN projects p ON p.id = s.project_id
            WHERE p.repo_url = ? AND s.id < ? AND s.status = 'completed'
            ORDER BY s.id DESC
            LIMIT 1
            """,
            (row["repo_url"], scan_id),
        ).fetchone()
        if not prev:
            return {
                "has_baseline": False,
                "message": "No earlier completed scan found for this repository yet.",
                "after_scan_id": scan_id,
                "after_commit_sha": row["commit_sha"] if "commit_sha" in row.keys() else None,
            }
        baseline_scan_id = int(prev["id"])
    else:
        _assert_scan_access(conn, baseline_scan_id, user, settings)

    b_sha, b_hashes, b_feats, b_tests = _load_snapshot_data(conn, baseline_scan_id)
    a_sha, a_hashes, a_feats, a_tests = _load_snapshot_data(conn, scan_id)

    diff = diff_snapshots(
        before_scan_id=baseline_scan_id,
        after_scan_id=scan_id,
        before_commit_sha=b_sha,
        after_commit_sha=a_sha,
        before_features=b_feats,
        after_features=a_feats,
        before_tests=b_tests,
        after_tests=a_tests,
        before_file_hashes=b_hashes,
        after_file_hashes=a_hashes,
    )
    return {"has_baseline": True, **diff.to_dict()}


class TestCredentialsOptInRequest(BaseModel):
    """Opt-in request for storing an encrypted dedicated test account for push webhooks."""

    opt_in: bool
    repo_url: str | None = None
    test_email: str | None = None
    test_password: str | None = None


def _get_or_create_settings_user_id(conn: Any, user: dict | None) -> int:
    if user is not None:
        return int(user["uid"])
    row = conn.execute("SELECT id FROM users WHERE github_id = 'local_default' LIMIT 1").fetchone()
    if row:
        return int(row["id"])
    cur = conn.execute(
        "INSERT INTO users (github_id, username, settings_json) VALUES ('local_default', 'local-guest', '{}')"
    )
    conn.commit()
    return int(cur.lastrowid)


@app.get("/api/settings/test-credentials")
def get_test_credentials_setting(
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Return whether opt-in encrypted webhook test credentials are configured (never returns secrets)."""
    if settings.auth_required and user is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    uid = _get_or_create_settings_user_id(conn, user)
    row = conn.execute("SELECT settings_json FROM users WHERE id = ?", (uid,)).fetchone()
    cfg = json.loads(row["settings_json"]) if row and row["settings_json"] else {}
    cg = cfg.get("change_guard_test_creds", {})
    return {
        "opt_in": bool(cg.get("opt_in", False)),
        "repo_url": cg.get("repo_url"),
        "has_credentials": bool(cg.get("encrypted_blob")),
    }


@app.put("/api/settings/test-credentials")
def update_test_credentials_setting(
    payload: TestCredentialsOptInRequest,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Opt in (encrypted) or opt out of storing a dedicated test account for push webhooks."""
    if settings.auth_required and user is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    uid = _get_or_create_settings_user_id(conn, user)
    row = conn.execute("SELECT settings_json FROM users WHERE id = ?", (uid,)).fetchone()
    cfg = json.loads(row["settings_json"]) if row and row["settings_json"] else {}

    if not payload.opt_in:
        cfg.pop("change_guard_test_creds", None)
        conn.execute("UPDATE users SET settings_json = ? WHERE id = ?", (json.dumps(cfg), uid))
        conn.commit()
        return {"opt_in": False, "repo_url": None, "has_credentials": False}

    if not payload.test_email or not payload.test_password:
        raise HTTPException(status_code=400, detail="test_email and test_password are required when opting in.")

    enc_secret = settings.credential_encryption_key or settings.session_secret
    encrypted_blob = encrypt_test_credentials(
        {"test_email": payload.test_email.strip(), "test_password": payload.test_password},
        enc_secret,
    )
    cfg["change_guard_test_creds"] = {
        "opt_in": True,
        "repo_url": payload.repo_url.strip() if payload.repo_url else None,
        "encrypted_blob": encrypted_blob,
    }
    conn.execute("UPDATE users SET settings_json = ? WHERE id = ?", (json.dumps(cfg), uid))
    conn.commit()
    return {"opt_in": True, "repo_url": cfg["change_guard_test_creds"]["repo_url"], "has_credentials": True}


@app.delete("/api/settings/test-credentials")
def delete_test_credentials_setting(
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Immediately delete any stored opt-in encrypted test credentials."""
    if settings.auth_required and user is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    uid = _get_or_create_settings_user_id(conn, user)
    row = conn.execute("SELECT settings_json FROM users WHERE id = ?", (uid,)).fetchone()
    cfg = json.loads(row["settings_json"]) if row and row["settings_json"] else {}
    cfg.pop("change_guard_test_creds", None)
    conn.execute("UPDATE users SET settings_json = ? WHERE id = ?", (json.dumps(cfg), uid))
    conn.commit()
    return {"opt_in": False, "repo_url": None, "has_credentials": False}


@app.post("/api/webhooks/github")
async def github_push_webhook(
    request: Request,
    x_hub_signature_256: str | None = Header(default=None),
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """GitHub push webhook: verifies signature, debounces pushes, rate-limits, and scans."""
    raw_body = await request.body()
    if settings.github_webhook_secret:
        if not x_hub_signature_256 or not x_hub_signature_256.startswith("sha256="):
            raise HTTPException(status_code=401, detail="Missing or invalid webhook signature.")
        expected = "sha256=" + hmac.new(
            settings.github_webhook_secret.encode("utf-8"),
            raw_body,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, x_hub_signature_256):
            raise HTTPException(status_code=401, detail="Invalid webhook signature.")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON payload.") from exc

    repo_info = payload.get("repository") or {}
    repo_url = (repo_info.get("html_url") or repo_info.get("clone_url") or "").strip()
    if not repo_url:
        raise HTTPException(status_code=400, detail="Missing repository URL in webhook payload.")

    validate_repo_url(repo_url, allow_local_test_targets=settings.codenadi_allow_local_test_targets)
    after_sha = payload.get("after")

    now = time.monotonic()
    repo_key = repo_url.rstrip("/").removesuffix(".git").lower()
    last_seen = _webhook_last_seen.get(repo_key)
    if last_seen is not None and (now - last_seen) < settings.webhook_debounce_seconds:
        return {"status": "debounced", "repo_url": repo_url, "commit_sha": after_sha}
    _webhook_last_seen[repo_key] = now

    proj_row = conn.execute(
        "SELECT user_id, live_url FROM projects WHERE lower(repo_url) LIKE ? ORDER BY id DESC LIMIT 1",
        (f"%{repo_key}%",),
    ).fetchone()
    owner_uid = proj_row["user_id"] if proj_row else None
    rate_key = f"user:{owner_uid}" if owner_uid is not None else f"webhook:{repo_key}"
    try:
        rate_limiter.check_and_record(rate_key, settings.rate_limit_scans_per_hour)
    except RateLimitExceeded as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc

    # Check if user explicitly opted in to encrypted dedicated test credentials
    mode = "code_diff_only"
    if owner_uid is not None:
        u_row = conn.execute("SELECT settings_json FROM users WHERE id = ?", (owner_uid,)).fetchone()
        if u_row and u_row["settings_json"]:
            cg = json.loads(u_row["settings_json"]).get("change_guard_test_creds", {})
            if cg.get("opt_in") and cg.get("encrypted_blob"):
                enc_secret = settings.credential_encryption_key or settings.session_secret
                if decrypt_test_credentials(cg["encrypted_blob"], enc_secret) is not None:
                    mode = "full_scan_with_opt_in_credentials"

    live_url = proj_row["live_url"] if proj_row else None

    def _run_job() -> dict[str, Any]:
        c = get_connection(settings.database_url)
        try:
            res = _run_scan_pipeline(
                CreateScanRequest(repo_url=repo_url, live_url=live_url, ownership_confirmed=True),
                c,
                settings,
                user={"uid": owner_uid} if owner_uid is not None else None,
            )
            return res.model_dump()
        finally:
            c.close()

    job_id = job_queue.enqueue(_run_job, user_id=owner_uid, timeout_seconds=settings.scan_timeout_seconds)
    return {
        "status": "queued",
        "job_id": job_id,
        "repo_url": repo_url,
        "commit_sha": after_sha,
        "mode": mode,
    }


class ProofCardUpdateRequest(BaseModel):
    """Owner controls for a Project Proof Card."""

    is_public: bool | None = None
    regenerate: bool = False


def _proof_out_of_date_for_row(conn: Any, project_id: int, proof_commit_sha: str | None) -> bool:
    proj_row = conn.execute("SELECT repo_url FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj_row:
        return False
    latest = conn.execute(
        """
        SELECT s.commit_sha
        FROM scans s
        JOIN projects p ON p.id = s.project_id
        WHERE p.repo_url = ? AND s.status = 'completed' AND s.commit_sha IS NOT NULL
        ORDER BY s.id DESC
        LIMIT 1
        """,
        (proj_row["repo_url"],),
    ).fetchone()
    latest_sha = latest["commit_sha"] if latest else None
    return is_proof_out_of_date(proof_commit_sha, latest_sha)


@app.post("/api/scans/{scan_id}/proof")
def create_proof_card(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Create a frozen public Proof Card only if live-site ownership passed and scan completed."""
    row = _assert_scan_access(conn, scan_id, user, settings)
    if row["status"] != "completed":
        raise HTTPException(status_code=400, detail="Proof Card requires a completed scan.")

    proj = conn.execute(
        "SELECT id, user_id, repo_url, verification_status FROM projects WHERE id = ?",
        (row["project_id"],),
    ).fetchone()
    if not proj or proj["verification_status"] != "live_verified":
        raise HTTPException(
            status_code=403,
            detail="Live-site ownership verification must pass before creating a Proof Card.",
        )

    features, _ = _load_features(conn, scan_id)
    feat_dicts = [f.model_dump() for f in features]
    test_rows = conn.execute(
        "SELECT flow_name, result FROM test_runs WHERE scan_id = ? ORDER BY id ASC",
        (scan_id,),
    ).fetchall()
    test_dicts = [{"flow_name": r["flow_name"], "result": r["result"]} for r in test_rows]

    viva_row = conn.execute(
        "SELECT score_correct, score_total FROM viva_sessions WHERE scan_id = ? ORDER BY id DESC LIMIT 1",
        (scan_id,),
    ).fetchone()
    viva_correct = int(viva_row["score_correct"]) if viva_row else 0
    viva_total = int(viva_row["score_total"]) if viva_row else 0

    repo_name = str(proj["repo_url"]).rstrip("/").split("/")[-1].removesuffix(".git") or "Project"
    tested_on = str(row["finished_at"] or row["started_at"] or "")[:10] or "today"
    commit_sha = row["commit_sha"] if "commit_sha" in row.keys() else None

    snapshot = build_frozen_proof_snapshot(
        project_name=repo_name,
        repo_url=proj["repo_url"],
        tested_on=tested_on,
        commit_sha=commit_sha,
        features=feat_dicts,
        test_runs=test_dicts,
        viva_correct=viva_correct,
        viva_total=viva_total,
    )

    # Remove any prior proof card for this scan so regenerating replaces it cleanly
    conn.execute("DELETE FROM proof_cards WHERE scan_id = ?", (scan_id,))
    proof_id = generate_proof_id()
    conn.execute(
        """
        INSERT INTO proof_cards (proof_id, scan_id, project_id, user_id, is_public, snapshot_json)
        VALUES (?, ?, ?, ?, 1, ?)
        """,
        (proof_id, scan_id, proj["id"], proj["user_id"], json.dumps(snapshot)),
    )
    conn.commit()
    out_of_date = _proof_out_of_date_for_row(conn, proj["id"], commit_sha)
    return {
        "exists": True,
        "proof_id": proof_id,
        "proof_url": f"/proof/{proof_id}",
        "is_public": True,
        "out_of_date": out_of_date,
        "snapshot": snapshot,
    }


@app.get("/api/scans/{scan_id}/proof")
def get_scan_proof_card(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Fetch the owner's Proof Card metadata for a scan."""
    row = _assert_scan_access(conn, scan_id, user, settings)
    pc = conn.execute(
        "SELECT proof_id, project_id, is_public, snapshot_json FROM proof_cards WHERE scan_id = ? LIMIT 1",
        (scan_id,),
    ).fetchone()
    if not pc:
        return {"exists": False}
    snapshot = json.loads(pc["snapshot_json"])
    out_of_date = _proof_out_of_date_for_row(conn, pc["project_id"], snapshot.get("commit_sha"))
    return {
        "exists": True,
        "proof_id": pc["proof_id"],
        "proof_url": f"/proof/{pc['proof_id']}",
        "is_public": bool(pc["is_public"]),
        "out_of_date": out_of_date,
        "snapshot": snapshot,
    }


@app.patch("/api/scans/{scan_id}/proof")
def update_scan_proof_card(
    scan_id: int,
    payload: ProofCardUpdateRequest,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Allow the owner to make a Proof Card private/public or regenerate its random URL ID."""
    _assert_scan_access(conn, scan_id, user, settings)
    pc = conn.execute(
        "SELECT id, proof_id, project_id, is_public, snapshot_json FROM proof_cards WHERE scan_id = ? LIMIT 1",
        (scan_id,),
    ).fetchone()
    if not pc:
        raise HTTPException(status_code=404, detail="Proof Card not found.")

    new_proof_id = generate_proof_id() if payload.regenerate else pc["proof_id"]
    new_is_public = int(payload.is_public) if payload.is_public is not None else int(pc["is_public"])
    conn.execute(
        "UPDATE proof_cards SET proof_id = ?, is_public = ? WHERE id = ?",
        (new_proof_id, new_is_public, pc["id"]),
    )
    conn.commit()
    snapshot = json.loads(pc["snapshot_json"])
    out_of_date = _proof_out_of_date_for_row(conn, pc["project_id"], snapshot.get("commit_sha"))
    return {
        "exists": True,
        "proof_id": new_proof_id,
        "proof_url": f"/proof/{new_proof_id}",
        "is_public": bool(new_is_public),
        "out_of_date": out_of_date,
        "snapshot": snapshot,
    }


@app.delete("/api/scans/{scan_id}/proof")
def delete_scan_proof_card(
    scan_id: int,
    conn: Any = Depends(db_session),
    settings: Settings = Depends(get_settings),
    user: dict | None = Depends(current_user_dep),
) -> dict[str, Any]:
    """Immediately delete a Proof Card so its public URL returns 404."""
    _assert_scan_access(conn, scan_id, user, settings)
    conn.execute("DELETE FROM proof_cards WHERE scan_id = ?", (scan_id,))
    conn.commit()
    return {"deleted": True}


@app.get("/api/proofs/{proof_id}")
def get_public_proof_json(
    proof_id: str,
    conn: Any = Depends(db_session),
) -> dict[str, Any]:
    """Public JSON view of a frozen Proof Card (returns 404 if missing or private)."""
    pc = conn.execute(
        "SELECT project_id, snapshot_json FROM proof_cards WHERE proof_id = ? AND is_public = 1 LIMIT 1",
        (proof_id,),
    ).fetchone()
    if not pc:
        raise HTTPException(status_code=404, detail="Proof Card not found.")
    snapshot = json.loads(pc["snapshot_json"])
    out_of_date = _proof_out_of_date_for_row(conn, pc["project_id"], snapshot.get("commit_sha"))
    return {"proof_id": proof_id, "out_of_date": out_of_date, "snapshot": snapshot}


@app.get("/proof/{proof_id}", response_class=HTMLResponse)
def get_public_proof_page(
    proof_id: str,
    conn: Any = Depends(db_session),
) -> str:
    """Public HTML Proof Card page at /proof/<random_id> (404 if deleted or private)."""
    pc = conn.execute(
        "SELECT project_id, snapshot_json FROM proof_cards WHERE proof_id = ? AND is_public = 1 LIMIT 1",
        (proof_id,),
    ).fetchone()
    if not pc:
        raise HTTPException(status_code=404, detail="Proof Card not found.")
    snapshot = json.loads(pc["snapshot_json"])
    out_of_date = _proof_out_of_date_for_row(conn, pc["project_id"], snapshot.get("commit_sha"))
    return render_proof_html(snapshot, out_of_date=out_of_date)
