"""Phase 3 tests: safety guard, test planner, and end-to-end Playwright testing on sample_app."""

import os
import shutil
import socket
import subprocess
import time
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.main import app
from backend.tester.planner import build_test_plan
from backend.tester.safety import check_not_tested_by_design


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _find_pg_bin(name: str) -> str | None:
    for candidate in (
        shutil.which(name),
        f"/opt/homebrew/opt/postgresql@17/bin/{name}",
        f"/usr/local/opt/postgresql@17/bin/{name}",
    ):
        if candidate and Path(candidate).exists():
            return candidate
    return None


def _create_git_repo_from_dir(src_dir: Path, dest_dir: Path) -> Path:
    shutil.copytree(
        src_dir,
        dest_dir,
        ignore=shutil.ignore_patterns("node_modules", ".git", "dist", ".env"),
    )
    subprocess.run(["git", "init"], cwd=dest_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "test@codenadi.local"], cwd=dest_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "CodeNadi Test"], cwd=dest_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=dest_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "snapshot"], cwd=dest_dir, check=True, capture_output=True)
    return dest_dir


def test_safety_guard_skips_delete_and_payment():
    skip_del, reason_del = check_not_tested_by_design(
        {"ui_label": "Delete Note", "tables_touched": [{"table": "notes", "operation": "delete"}]}
    )
    assert skip_del is True
    assert "not tested by design" in reason_del

    skip_http_del, _ = check_not_tested_by_design(
        {"ui_label": "Remove Item", "api_routes": [{"path": "/api/items", "method": "DELETE"}]}
    )
    assert skip_http_del is True

    skip_pay, reason_pay = check_not_tested_by_design(
        {"ui_label": "Checkout with Stripe", "functions_called": [{"name": "createCheckout"}]}
    )
    assert skip_pay is True
    assert "not tested by design" in reason_pay

    skip_ok, _ = check_not_tested_by_design(
        {"ui_label": "Add Note", "tables_touched": [{"table": "notes", "operation": "insert"}]}
    )
    assert skip_ok is False


def test_planner_orders_login_first_and_respects_selection():
    features = [
        {"feature_id": "feat_1", "ui_label": "Add Note", "event_type": "submit", "line_number": 20, "tables_touched": [{"table": "notes", "operation": "insert"}]},
        {"feature_id": "feat_2", "ui_label": "Delete Note", "event_type": "click", "line_number": 30, "tables_touched": [{"table": "notes", "operation": "delete"}]},
        {"feature_id": "feat_3", "ui_label": "Sign In", "event_type": "submit", "line_number": 10, "auth_actions": [{"action": "signInWithPassword"}]},
    ]
    all_plans = build_test_plan(features, "http://127.0.0.1:5174", test_email="a@b.com", test_password="pw")
    assert [p.feature_id for p in all_plans] == ["feat_3", "feat_1", "feat_2"]
    assert all_plans[2].skip_reason is not None

    subset = build_test_plan(features, "http://127.0.0.1:5174", selected_feature_ids=["feat_1"])
    assert [p.feature_id for p in subset] == ["feat_1"]


@pytest.fixture()
def live_sample_app(tmp_path: Path):
    """Start a real PostgreSQL + PostgREST + sample_app Vite server for Phase 3 testing."""
    initdb_bin = _find_pg_bin("initdb")
    pg_ctl_bin = _find_pg_bin("pg_ctl")
    psql_bin = _find_pg_bin("psql")
    postgrest_bin = shutil.which("postgrest") or "/opt/homebrew/bin/postgrest"

    if not (initdb_bin and pg_ctl_bin and psql_bin and Path(postgrest_bin).exists()):
        pytest.fail("postgresql@17 and postgrest are required for Phase 3 real DB integration tests.")

    pg_data = tmp_path / "pgdata"
    pg_log = tmp_path / "pg.log"
    pg_port = _free_port()
    pgrst_port = _free_port()
    vite_port = _free_port()

    # Create superuser 'postgres' in local cluster
    subprocess.run(
        [initdb_bin, "-D", str(pg_data), "-U", "postgres", "--auth=trust"],
        check=True,
        capture_output=True,
    )
    subprocess.run(
        [
            pg_ctl_bin,
            "-D",
            str(pg_data),
            "-l",
            str(pg_log),
            "-o",
            f"-p {pg_port} -k /tmp",
            "start",
        ],
        check=True,
        capture_output=True,
    )

    pgrst_proc = None
    vite_proc = None
    try:
        # Load sample_app migration SQL into real Postgres
        migration_sql = Path("sample_app/supabase/migrations/001_init.sql").resolve()
        subprocess.run(
            [psql_bin, "-h", "127.0.0.1", "-p", str(pg_port), "-U", "postgres", "-f", str(migration_sql)],
            check=True,
            capture_output=True,
        )

        # Start PostgREST pointing at the real Postgres instance
        pgrst_env = os.environ.copy()
        pgrst_env["PGRST_DB_URI"] = f"postgres://postgres@127.0.0.1:{pg_port}/postgres"
        pgrst_env["PGRST_DB_SCHEMA"] = "public"
        pgrst_env["PGRST_DB_ANON_ROLE"] = "web_anon"
        pgrst_env["PGRST_SERVER_PORT"] = str(pgrst_port)
        pgrst_proc = subprocess.Popen(
            [postgrest_bin],
            env=pgrst_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

        # Wait for PostgREST
        for _ in range(60):
            try:
                r = httpx.get(f"http://127.0.0.1:{pgrst_port}/notes", timeout=1.0)
                if r.status_code == 200:
                    break
            except Exception:
                pass
            time.sleep(0.25)
        else:
            raise RuntimeError("PostgREST did not become ready in time.")

        # Start sample_app Vite dev server
        vite_env = os.environ.copy()
        vite_env["VITE_POSTGREST_TARGET"] = f"http://127.0.0.1:{pgrst_port}"
        vite_env["VITE_SUPABASE_URL"] = f"http://127.0.0.1:{vite_port}"
        vite_env["VITE_SUPABASE_ANON_KEY"] = "anon-local-test-key"
        vite_proc = subprocess.Popen(
            ["npx", "vite", "--host", "127.0.0.1", "--port", str(vite_port), "--strictPort"],
            cwd=str(Path("sample_app").resolve()),
            env=vite_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

        live_url = f"http://127.0.0.1:{vite_port}"
        for _ in range(40):
            try:
                r = httpx.get(live_url, timeout=1.0)
                if r.status_code == 200:
                    break
            except Exception:
                time.sleep(0.2)
        else:
            raise RuntimeError("sample_app Vite server did not become ready in time.")

        yield live_url
    finally:
        if vite_proc is not None:
            vite_proc.terminate()
            vite_proc.wait(timeout=5)
        if pgrst_proc is not None:
            pgrst_proc.terminate()
            pgrst_proc.wait(timeout=5)
        subprocess.run([pg_ctl_bin, "-D", str(pg_data), "stop", "-m", "immediate"], capture_output=True)


def test_playwright_live_tests_on_sample_app(tmp_path: Path, live_sample_app: str):
    """Scan sample_app, run Playwright live tests, and verify working vs broken vs skipped."""
    db_file = tmp_path / "phase3.db"
    clone_base = tmp_path / "clones"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        gemini_api_key="",
        codenadi_allow_local_test_targets=True,
        clone_base_dir=str(clone_base),
    )
    init_db(test_settings.database_url)
    app.dependency_overrides[get_settings] = lambda: test_settings

    def _test_db():
        conn = get_connection(test_settings.database_url)
        try:
            yield conn
        finally:
            conn.close()

    app.dependency_overrides[db_session] = _test_db

    sample_repo = _create_git_repo_from_dir(Path("sample_app").resolve(), tmp_path / "sample_repo")

    try:
        with TestClient(app) as client:
            scan_resp = client.post(
                "/api/scans",
                json={
                    "repo_url": str(sample_repo),
                    "live_url": live_sample_app,
                    "ownership_confirmed": True,
                },
            )
            assert scan_resp.status_code == 200, scan_resp.text
            scan_id = scan_resp.json()["scan_id"]

            test_resp = client.post(
                f"/api/scans/{scan_id}/test",
                json={"live_url": live_sample_app},
            )
            assert test_resp.status_code == 200, test_resp.text
            tdata = test_resp.json()

            by_name = {r["flow_name"]: r for r in tdata["test_runs"]}
            assert by_name["Add Note"]["result"] == "Verified (tested)", by_name["Add Note"]
            assert by_name["Refresh Notes"]["result"] == "Verified (tested)"
            assert by_name["Sync Backup"]["result"] == "broken"
            assert by_name["Delete Note"]["result"] == "not tested by design"
            assert tdata["pulse_verified"] == 2

            # Verify screenshots were saved for executed flows
            assert Path(by_name["Add Note"]["screenshot_path"]).exists()
            assert Path(by_name["Sync Backup"]["screenshot_path"]).exists()

            # Verify GET /api/scans/{id}/tests returns persisted results
            get_tests = client.get(f"/api/scans/{scan_id}/tests")
            assert get_tests.status_code == 200
            assert get_tests.json()["pulse_verified"] == 2
    finally:
        app.dependency_overrides.clear()
