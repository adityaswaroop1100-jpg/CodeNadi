"""Phase 7 tests: auth, per-user isolation, live-site verification, job queue, rate limits, Docker config, and privacy."""

import json
import logging
import shutil
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from fastapi.testclient import TestClient

from backend.api.auth import sign_session_token
from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.jobs import RateLimiter, RateLimitExceeded
from backend.api.logging_config import JsonSanitizingFormatter
from backend.api.main import app


def _make_git_repo(repo_dir: Path) -> Path:
    repo_dir.mkdir(parents=True, exist_ok=True)
    (repo_dir / "package.json").write_text(
        json.dumps({"dependencies": {"react": "18.3.0", "@supabase/supabase-js": "2.45.0"}}),
        encoding="utf-8",
    )
    (repo_dir / "src").mkdir(exist_ok=True)
    (repo_dir / "src/App.tsx").write_text(
        "import { supabase } from './sb';\nexport function App() {\n  const save = async () => await supabase.from('notes').insert({ a: 1 });\n  return <button onClick={save}>Save</button>;\n}\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "t@t.local"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "T"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=repo_dir, check=True, capture_output=True)
    return repo_dir


def test_production_docker_config_disables_local_test_targets():
    """Prove CODENADI_ALLOW_LOCAL_TEST_TARGETS=1 is NEVER set in production Docker config."""
    compose = Path("docker-compose.yml").read_text(encoding="utf-8")
    dockerfile_backend = Path("Dockerfile.backend").read_text(encoding="utf-8")

    assert "CODENADI_ALLOW_LOCAL_TEST_TARGETS=1" not in compose
    assert 'CODENADI_ALLOW_LOCAL_TEST_TARGETS: "1"' not in compose
    assert "CODENADI_ALLOW_LOCAL_TEST_TARGETS=1" not in dockerfile_backend
    assert 'CODENADI_ALLOW_LOCAL_TEST_TARGETS: "0"' in compose
    assert "CODENADI_ALLOW_LOCAL_TEST_TARGETS=0" in dockerfile_backend
    assert 'AUTH_REQUIRED: "true"' in compose
    assert 'REQUIRE_LIVE_SITE_VERIFICATION: "true"' in compose


def test_privacy_page_and_sanitized_logging():
    with TestClient(app) as client:
        resp = client.get("/privacy")
        assert resp.status_code == 200
        assert "never executes code" in resp.text
        assert "deleted immediately" in resp.text

    formatter = JsonSanitizingFormatter()
    rec = logging.LogRecord("codenadi", logging.INFO, "", 1, "Leaked ghp_FAKE1234567890abcdefghijklmnopqrstuv", (), None)
    out = formatter.format(rec)
    assert "ghp_FAKE" not in out
    assert "[REDACTED_GITHUB_TOKEN]" in out


def test_per_user_isolation_and_auth_required(tmp_path: Path):
    db_file = tmp_path / "phase7_auth.db"
    clone_base = tmp_path / "clones"
    secret = "test-session-secret"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        codenadi_allow_local_test_targets=True,
        clone_base_dir=str(clone_base),
        auth_required=True,
        session_secret=secret,
    )
    init_db(test_settings.database_url)

    conn = get_connection(test_settings.database_url)
    conn.execute("INSERT INTO users (github_id, username) VALUES ('101', 'alice')")
    conn.execute("INSERT INTO users (github_id, username) VALUES ('102', 'bob')")
    conn.commit()
    conn.close()

    tok_alice = sign_session_token(1, "alice", secret)
    tok_bob = sign_session_token(2, "bob", secret)

    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[db_session] = lambda: (yield from _db_iter(test_settings.database_url))

    repo_dir = _make_git_repo(tmp_path / "repo")
    try:
        with TestClient(app) as client:
            # Unauthenticated rejected
            assert client.get("/api/scans").status_code == 401

            # Alice creates a scan
            r = client.post(
                "/api/scans",
                headers={"Authorization": f"Bearer {tok_alice}"},
                json={"repo_url": str(repo_dir), "ownership_confirmed": True},
            )
            assert r.status_code == 200
            scan_id = r.json()["scan_id"]

            # Alice can read it; Bob gets 403
            assert client.get(f"/api/scans/{scan_id}", headers={"Authorization": f"Bearer {tok_alice}"}).status_code == 200
            assert client.get(f"/api/scans/{scan_id}", headers={"Authorization": f"Bearer {tok_bob}"}).status_code == 403
            assert client.get(f"/api/scans/{scan_id}/graph", headers={"Authorization": f"Bearer {tok_bob}"}).status_code == 403
            assert client.get(f"/api/scans/{scan_id}/findings", headers={"Authorization": f"Bearer {tok_bob}"}).status_code == 403

            # Bob's scan list is empty
            bob_list = client.get("/api/scans", headers={"Authorization": f"Bearer {tok_bob}"}).json()
            assert bob_list == []
    finally:
        app.dependency_overrides.clear()


def _db_iter(url: str):
    conn = get_connection(url)
    try:
        yield conn
    finally:
        conn.close()


def test_live_site_verification_file_gate(tmp_path: Path):
    db_file = tmp_path / "phase7_verify.db"
    clone_base = tmp_path / "clones"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        codenadi_allow_local_test_targets=True,
        clone_base_dir=str(clone_base),
        require_live_site_verification=True,
    )
    init_db(test_settings.database_url)
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[db_session] = lambda: (yield from _db_iter(test_settings.database_url))

    served_token: dict[str, str | None] = {"value": None}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/.well-known/codenadi-verify.txt" and served_token["value"]:
                self.send_response(200)
                self.end_headers()
                self.wfile.write(f"codenadi-verify={served_token['value']}".encode("utf-8"))
            else:
                self.send_response(404)
                self.end_headers()

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    repo_dir = _make_git_repo(tmp_path / "repo_verify")
    try:
        with TestClient(app) as client:
            live_url = f"http://127.0.0.1:{port}"
            scan = client.post(
                "/api/scans",
                json={"repo_url": str(repo_dir), "live_url": live_url, "ownership_confirmed": True},
            ).json()
            scan_id = scan["scan_id"]

            tok_info = client.get(f"/api/scans/{scan_id}/verification-token").json()
            token = tok_info["verification_token"]
            assert token

            # Missing verification file -> 403 before Playwright runs
            fail_resp = client.post(f"/api/scans/{scan_id}/test", json={"live_url": live_url})
            assert fail_resp.status_code == 403
            assert "Verification file missing" in fail_resp.json()["detail"]

            # Host verification file -> verification passes and Playwright runs
            served_token["value"] = token
            ok_resp = client.post(f"/api/scans/{scan_id}/test", json={"live_url": live_url})
            assert ok_resp.status_code == 200
    finally:
        server.shutdown()
        app.dependency_overrides.clear()


def test_async_job_queue_and_rate_limiter(tmp_path: Path):
    limiter = RateLimiter(window_seconds=3600)
    limiter.check_and_record("u1", 2)
    limiter.check_and_record("u1", 2)
    try:
        limiter.check_and_record("u1", 2)
        assert False, "Expected RateLimitExceeded"
    except RateLimitExceeded:
        pass

    db_file = tmp_path / "phase7_jobs.db"
    clone_base = tmp_path / "clones"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        codenadi_allow_local_test_targets=True,
        clone_base_dir=str(clone_base),
    )
    init_db(test_settings.database_url)
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[db_session] = lambda: (yield from _db_iter(test_settings.database_url))

    repo_dir = _make_git_repo(tmp_path / "repo_async")
    try:
        with TestClient(app) as client:
            job_resp = client.post(
                "/api/scans/async",
                json={"repo_url": str(repo_dir), "ownership_confirmed": True},
            )
            assert job_resp.status_code == 200
            job_id = job_resp.json()["job_id"]

            for _ in range(30):
                status_resp = client.get(f"/api/jobs/{job_id}").json()
                if status_resp["status"] in {"completed", "failed"}:
                    break
                time.sleep(0.1)

            assert status_resp["status"] == "completed"
            assert status_resp["scan_id"] is not None
            assert not (clone_base / f"scan_{status_resp['scan_id']}").exists()
    finally:
        app.dependency_overrides.clear()


def _find_pg_bin(name: str) -> str | None:
    for candidate in (
        shutil.which(name),
        f"/opt/homebrew/opt/postgresql@17/bin/{name}",
        f"/usr/local/opt/postgresql@17/bin/{name}",
    ):
        if candidate and Path(candidate).exists():
            return candidate
    return None


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_postgresql_backend_end_to_end(tmp_path: Path):
    """Verify full scan, graph, viva, findings, and rescan flow against real PostgreSQL 17."""
    initdb_bin = _find_pg_bin("initdb")
    pg_ctl_bin = _find_pg_bin("pg_ctl")
    assert initdb_bin and pg_ctl_bin, "postgresql@17 is required"

    pg_data = tmp_path / "pg_prod_data"
    pg_log = tmp_path / "pg_prod.log"
    pg_port = _free_port()

    subprocess.run(
        [initdb_bin, "-D", str(pg_data), "-U", "postgres", "--auth=trust"],
        check=True,
        capture_output=True,
    )
    subprocess.run(
        [pg_ctl_bin, "-D", str(pg_data), "-l", str(pg_log), "-o", f"-p {pg_port} -k /tmp", "start"],
        check=True,
        capture_output=True,
    )

    pg_url = f"postgresql://postgres@127.0.0.1:{pg_port}/postgres"
    clone_base = tmp_path / "clones_pg"
    test_settings = Settings(
        database_url=pg_url,
        codenadi_allow_local_test_targets=True,
        clone_base_dir=str(clone_base),
    )

    try:
        init_db(pg_url)
        app.dependency_overrides[get_settings] = lambda: test_settings
        app.dependency_overrides[db_session] = lambda: (yield from _db_iter(pg_url))

        repo_dir = _make_git_repo(tmp_path / "repo_pg")
        with TestClient(app) as client:
            scan1 = client.post("/api/scans", json={"repo_url": str(repo_dir), "ownership_confirmed": True})
            assert scan1.status_code == 200, scan1.text
            s1 = scan1.json()
            assert s1["pulse_traced"] == 1

            g = client.get(f"/api/scans/{s1['scan_id']}/graph")
            assert g.status_code == 200
            assert len(g.json()["nodes"]) > 0

            vstart = client.post(f"/api/scans/{s1['scan_id']}/viva/start", json={"include_free_text": False}).json()
            q0 = vstart["questions"][0]
            vsub = client.post(
                f"/api/scans/{s1['scan_id']}/viva/submit",
                json={"session_id": vstart["session_id"], "answers": {q0["question_id"]: "notes"}},
            )
            assert vsub.status_code == 200
            assert vsub.json()["pulse_viva"] >= 1

            rescan = client.post(f"/api/scans/{s1['scan_id']}/rescan")
            assert rescan.status_code == 200
            s2 = rescan.json()
            diff = client.get(f"/api/scans/{s1['scan_id']}/compare/{s2['scan_id']}")
            assert diff.status_code == 200
            assert diff.json()["before_scan_id"] == s1["scan_id"]
            assert diff.json()["after_scan_id"] == s2["scan_id"]
    finally:
        app.dependency_overrides.clear()
        subprocess.run([pg_ctl_bin, "-D", str(pg_data), "stop", "-m", "immediate"], capture_output=True)


def test_github_oauth_login_redirect_and_explain_cache(tmp_path: Path):
    db_file = tmp_path / "phase7_oauth.db"
    clone_base = tmp_path / "clones_oauth"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        codenadi_allow_local_test_targets=True,
        clone_base_dir=str(clone_base),
        github_client_id="demo_client_id",
        github_client_secret="demo_client_secret",
    )
    init_db(test_settings.database_url)
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[db_session] = lambda: (yield from _db_iter(test_settings.database_url))

    repo_dir = _make_git_repo(tmp_path / "repo_oauth")
    try:
        with TestClient(app) as client:
            login_resp = client.get("/api/auth/github/login", follow_redirects=False)
            assert login_resp.status_code == 307
            loc = login_resp.headers["location"]
            assert "github.com/login/oauth/authorize" in loc
            assert "scope=read%3Auser" in loc

            logout_resp = client.post("/api/auth/logout")
            assert logout_resp.status_code == 200

            scan = client.post("/api/scans", json={"repo_url": str(repo_dir), "ownership_confirmed": True}).json()
            exp1 = client.get(f"/api/scans/{scan['scan_id']}/explain")
            assert exp1.status_code == 200
            assert exp1.json()["llm_used"] is False
            assert len(exp1.json()["explanations"]) == 1

            # Second call hits cached explanation
            exp2 = client.get(f"/api/scans/{scan['scan_id']}/explain")
            assert exp2.status_code == 200
            assert exp2.json()["explanations"] == exp1.json()["explanations"]
    finally:
        app.dependency_overrides.clear()
