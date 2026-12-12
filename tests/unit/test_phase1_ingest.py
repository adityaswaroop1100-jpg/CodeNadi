"""Phase 1 tests: ownership check, SSRF/URL blocking, safe git clone, and stack detection."""

import json
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import init_db
from backend.api.main import app
from backend.ingest.validator import (
    IngestValidationError,
    validate_live_url,
    validate_ownership,
    validate_repo_url,
)


def _create_git_repo(repo_dir: Path, files: dict[str, str]) -> Path:
    """Create a real local git repository with the given files."""
    repo_dir.mkdir(parents=True, exist_ok=True)
    for rel_path, content in files.items():
        fp = repo_dir / rel_path
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_text(content, encoding="utf-8")

    subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(
        ["git", "config", "user.email", "test@codenadi.local"],
        cwd=repo_dir,
        check=True,
        capture_output=True,
    )
    subprocess.run(
        ["git", "config", "user.name", "CodeNadi Test"],
        cwd=repo_dir,
        check=True,
        capture_output=True,
    )
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(
        ["git", "commit", "-m", "initial"],
        cwd=repo_dir,
        check=True,
        capture_output=True,
    )
    return repo_dir


@pytest.fixture()
def test_client(tmp_path: Path):
    """Provide a TestClient backed by an isolated SQLite DB and local test target flag."""
    db_file = tmp_path / "test_codenadi.db"
    clone_base = tmp_path / "clones"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        codenadi_allow_local_test_targets=True,
        clone_base_dir=str(clone_base),
    )
    init_db(test_settings.database_url)
    app.dependency_overrides[get_settings] = lambda: test_settings

    # Also override db_session to use the test DB
    from backend.api.db import db_session, get_connection

    def _test_db_session():
        conn = get_connection(test_settings.database_url)
        try:
            yield conn
        finally:
            conn.close()

    app.dependency_overrides[db_session] = _test_db_session
    with TestClient(app) as client:
        yield client, clone_base
    app.dependency_overrides.clear()


def test_ownership_required():
    with pytest.raises(IngestValidationError, match="Ownership confirmation"):
        validate_ownership(False)
    validate_ownership(True)


def test_ssrf_and_url_blocking_defaults():
    # Repo URL checks (default: local targets disallowed)
    assert validate_repo_url("https://github.com/vercel/next.js") == "https://github.com/vercel/next.js"
    for bad_repo in [
        "http://github.com/owner/repo",
        "https://gitlab.com/owner/repo",
        "file:///etc/passwd",
        "ssh://git@github.com/owner/repo.git",
        "https://github.com/onlyowner",
        "http://127.0.0.1:8080/repo.git",
        "http://localhost:3000/repo.git",
    ]:
        with pytest.raises(IngestValidationError):
            validate_repo_url(bad_repo, allow_local_test_targets=False)

    # Live URL checks (default: local/private addresses blocked)
    for bad_live in [
        "http://localhost:3000",
        "https://localhost:3000",
        "http://127.0.0.1:5173",
        "https://192.168.1.10",
        "https://10.0.0.5",
        "https://169.254.169.254/latest/meta-data",
        "https://internal.local",
        "http://example.com",  # non-https public URL
    ]:
        with pytest.raises(IngestValidationError):
            validate_live_url(bad_live, allow_local_test_targets=False)


def test_local_test_target_flag_only_allows_loopback():
    assert validate_live_url("http://localhost:5173", allow_local_test_targets=True) == "http://localhost:5173"
    assert validate_live_url("http://127.0.0.1:3000", allow_local_test_targets=True) == "http://127.0.0.1:3000"
    # Private non-loopback IPs remain blocked even in local test mode
    with pytest.raises(IngestValidationError):
        validate_live_url("https://192.168.1.50", allow_local_test_targets=True)
    with pytest.raises(IngestValidationError):
        validate_live_url("https://169.254.169.254", allow_local_test_targets=True)


def test_env_example_disables_local_test_targets():
    env_example = Path(".env.example").read_text(encoding="utf-8")
    assert "CODENADI_ALLOW_LOCAL_TEST_TARGETS=0" in env_example


def test_api_rejects_missing_ownership(test_client):
    client, _ = test_client
    resp = client.post(
        "/api/scans",
        json={
            "repo_url": "https://github.com/example/app",
            "ownership_confirmed": False,
        },
    )
    assert resp.status_code == 400
    assert "Ownership" in resp.json()["detail"]


def test_scan_nextjs_supabase_repo_and_cleanup(test_client, tmp_path: Path):
    client, clone_base = test_client
    repo_dir = _create_git_repo(
        tmp_path / "nextjs_supabase",
        {
            "package.json": json.dumps(
                {
                    "name": "student-app",
                    "dependencies": {
                        "next": "15.0.0",
                        "react": "19.0.0",
                        "@supabase/supabase-js": "^2.45.0",
                    },
                },
                indent=2,
            ),
            "src/app/page.tsx": "export default function Home() { return <main>Hi</main>; }\n",
            "supabase/migrations/001_init.sql": "CREATE TABLE notes (id int primary key, body text);\n",
        },
    )

    resp = client.post(
        "/api/scans",
        json={
            "repo_url": str(repo_dir),
            "live_url": "http://127.0.0.1:3000",
            "ownership_confirmed": True,
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["status"] in {"detected", "completed"}
    assert data["is_supported"] is True
    assert "TypeScript" in data["languages"]
    assert "SQL" in data["languages"]
    assert "Next.js" in data["frameworks"]
    assert "Next.js App Router" in data["frameworks"]
    assert "Supabase" in data["frameworks"]
    assert data["has_sql_migrations"] is True
    assert any(
        ev["name"] == "Supabase" and ev["file_path"] == "package.json" and ev["line_number"] > 0
        for ev in data["evidence"]
    )
    assert all(ev["evidence_label"] == "Found in code" for ev in data["evidence"])

    # Cloned code must be cleaned up after scan
    assert not (clone_base / f"scan_{data['scan_id']}").exists()

    # Persisted scan can be fetched via GET
    get_resp = client.get(f"/api/scans/{data['scan_id']}")
    assert get_resp.status_code == 200
    assert get_resp.json()["frameworks"] == data["frameworks"]


def test_scan_react_vite_supabase_repo(test_client, tmp_path: Path):
    client, _ = test_client
    repo_dir = _create_git_repo(
        tmp_path / "react_vite",
        {
            "package.json": json.dumps(
                {
                    "name": "vite-app",
                    "dependencies": {
                        "react": "^18.3.0",
                        "@supabase/supabase-js": "^2.45.0",
                    },
                    "devDependencies": {"vite": "^5.4.0"},
                },
                indent=2,
            ),
            "src/App.jsx": "export function App() { return <div>Hello</div>; }\n",
        },
    )

    resp = client.post(
        "/api/scans",
        json={"repo_url": str(repo_dir), "ownership_confirmed": True},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] in {"detected", "completed"}
    assert data["is_supported"] is True
    assert "JavaScript" in data["languages"]
    assert "React" in data["frameworks"]
    assert "Vite" in data["frameworks"]
    assert "Supabase" in data["frameworks"]


def test_scan_unsupported_repo_returns_clear_message(test_client, tmp_path: Path):
    client, _ = test_client
    repo_dir = _create_git_repo(
        tmp_path / "flask_only",
        {
            "app.py": "from flask import Flask\napp = Flask(__name__)\n",
        },
    )

    resp = client.post(
        "/api/scans",
        json={"repo_url": str(repo_dir), "ownership_confirmed": True},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "unsupported"
    assert data["is_supported"] is False
    assert "CodeNadi supports React, Next.js, or JS/TS/HTML web projects" in data["unsupported_reason"]


def test_cloned_repo_hooks_are_never_executed(test_client, tmp_path: Path):
    client, _ = test_client
    pwn_marker = tmp_path / "hook_executed.txt"
    repo_dir = _create_git_repo(
        tmp_path / "hooked_repo",
        {
            "package.json": json.dumps({"dependencies": {"react": "18.0.0", "@supabase/supabase-js": "2.0.0"}}),
        },
    )
    hook_file = repo_dir / ".git" / "hooks" / "post-checkout"
    hook_file.write_text(f"#!/bin/sh\ntouch {pwn_marker}\n", encoding="utf-8")
    hook_file.chmod(0o755)

    resp = client.post(
        "/api/scans",
        json={"repo_url": str(repo_dir), "ownership_confirmed": True},
    )
    assert resp.status_code == 200
    assert not pwn_marker.exists()
