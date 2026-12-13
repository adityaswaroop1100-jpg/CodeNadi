"""Full-stack browser E2E test: CodeNadi React Dashboard -> FastAPI -> Playwright -> sample_app + Postgres."""

import os
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
from playwright.sync_api import sync_playwright

from tests.unit.test_phase3_live_tester import _create_git_repo_from_dir, _find_pg_bin, _free_port


def test_full_stack_dashboard_e2e_flow(tmp_path: Path):
    """
    Spin up real FastAPI + real CodeNadi Vite Dashboard + real PostgreSQL 17 + PostgREST + sample_app,
    and drive the full user journey in a real Chromium browser via Playwright.
    """
    initdb_bin = _find_pg_bin("initdb")
    pg_ctl_bin = _find_pg_bin("pg_ctl")
    psql_bin = _find_pg_bin("psql")
    postgrest_bin = shutil.which("postgrest") or "/opt/homebrew/bin/postgrest"
    assert initdb_bin and pg_ctl_bin and psql_bin and Path(postgrest_bin).exists()

    pg_data = tmp_path / "pgdata"
    pg_log = tmp_path / "pg.log"
    pg_port = _free_port()
    pgrst_port = _free_port()
    sample_port = _free_port()
    api_port = _free_port()
    dash_port = _free_port()

    subprocess.run([initdb_bin, "-D", str(pg_data), "-U", "postgres", "--auth=trust"], check=True, capture_output=True)
    subprocess.run(
        [pg_ctl_bin, "-D", str(pg_data), "-l", str(pg_log), "-o", f"-p {pg_port} -k /tmp", "start"],
        check=True,
        capture_output=True,
    )

    procs: list[subprocess.Popen] = []
    try:
        migration_sql = Path("sample_app/supabase/migrations/001_init.sql").resolve()
        subprocess.run(
            [psql_bin, "-h", "127.0.0.1", "-p", str(pg_port), "-U", "postgres", "-f", str(migration_sql)],
            check=True,
            capture_output=True,
        )

        pgrst_env = os.environ.copy()
        pgrst_env["PGRST_DB_URI"] = f"postgres://postgres@127.0.0.1:{pg_port}/postgres"
        pgrst_env["PGRST_DB_SCHEMA"] = "public"
        pgrst_env["PGRST_DB_ANON_ROLE"] = "web_anon"
        pgrst_env["PGRST_SERVER_PORT"] = str(pgrst_port)
        procs.append(subprocess.Popen([postgrest_bin], env=pgrst_env, stdout=subprocess.PIPE, stderr=subprocess.PIPE))

        sample_env = os.environ.copy()
        sample_env["VITE_POSTGREST_TARGET"] = f"http://127.0.0.1:{pgrst_port}"
        sample_env["VITE_SUPABASE_URL"] = f"http://127.0.0.1:{sample_port}"
        sample_env["VITE_SUPABASE_ANON_KEY"] = "anon-local-test-key"
        procs.append(
            subprocess.Popen(
                ["npx", "vite", "--host", "127.0.0.1", "--port", str(sample_port), "--strictPort"],
                cwd=str(Path("sample_app").resolve()),
                env=sample_env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
        )

        # Real FastAPI backend
        api_db = tmp_path / "e2e_codenadi.db"
        clone_base = tmp_path / "e2e_clones"
        api_env = os.environ.copy()
        api_env["DATABASE_URL"] = f"sqlite:///{api_db}"
        api_env["CODENADI_ALLOW_LOCAL_TEST_TARGETS"] = "1"
        api_env["CLONE_BASE_DIR"] = str(clone_base)
        api_env["GEMINI_API_KEY"] = ""
        api_env["AUTH_REQUIRED"] = "false"
        api_env["REQUIRE_LIVE_SITE_VERIFICATION"] = "false"
        procs.append(
            subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "backend.api.main:app", "--host", "127.0.0.1", "--port", str(api_port)],
                env=api_env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
        )

        # Real CodeNadi Vite Frontend
        dash_env = os.environ.copy()
        dash_env["VITE_API_TARGET"] = f"http://127.0.0.1:{api_port}"
        procs.append(
            subprocess.Popen(
                ["npx", "vite", "--host", "127.0.0.1", "--port", str(dash_port), "--strictPort"],
                cwd=str(Path("frontend").resolve()),
                env=dash_env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
        )

        sample_url = f"http://127.0.0.1:{sample_port}"
        dash_url = f"http://127.0.0.1:{dash_port}"
        api_health = f"http://127.0.0.1:{api_port}/health"

        for url in (f"http://127.0.0.1:{pgrst_port}/notes", sample_url, api_health, dash_url):
            for _ in range(50):
                try:
                    if httpx.get(url, timeout=1.0).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.2)
            else:
                raise RuntimeError(f"Service did not become ready: {url}")

        sample_repo = _create_git_repo_from_dir(Path("sample_app").resolve(), tmp_path / "sample_repo")

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()
            page.set_default_timeout(20000)
            try:
                page.goto(dash_url, wait_until="networkidle")

                # 1. Submit scan with ownership confirmation
                page.get_by_label("Public GitHub Repository URL").fill(str(sample_repo))
                page.get_by_label("Live Site URL (optional, for Playwright tests)").fill(sample_url)
                page.get_by_label("I confirm I own this project and have permission to scan and test it.").check()
                page.get_by_role("button", name="Scan Project").click()

                # Wait for 3 separate Pulse cards & Overview page
                page.get_by_test_id("pulse-traced").wait_for(state="visible")
                assert "3" in page.get_by_test_id("pulse-traced").inner_text()
                assert "0" in page.get_by_test_id("pulse-verified").inner_text()

                # Switch to Security & Rescan tab
                page.get_by_role("tab", name="Security & Rescan").click()
                assert page.get_by_text("missing_rls").first.is_visible()
                assert page.get_by_text("exposed_secret").first.is_visible()

                # 2. Switch to Live Tests tab and run Playwright tests
                page.get_by_role("tab", name="Live Tests").click()
                page.get_by_role("button", name="Run Live Tests").click()
                page.wait_for_function(
                    "() => document.querySelector('[data-testid=\"pulse-verified\"]')?.textContent?.includes('2')"
                )
                assert "2" in page.get_by_test_id("pulse-verified").inner_text()

                # 3. Switch to Viva Quiz tab and submit
                page.get_by_role("tab", name="Viva Quiz").click()
                page.get_by_role("button", name="Start Viva Quiz").click()
                page.get_by_role("button", name="Submit Viva Answers").wait_for(state="visible")
                page.get_by_role("radio", name="notes").first.check()
                page.get_by_role("button", name="Submit Viva Answers").click()
                page.wait_for_function(
                    "() => document.querySelector('[data-testid=\"pulse-viva\"] .pulse-value')?.textContent?.trim() !== '0'"
                )
            finally:
                browser.close()
    finally:
        for proc in procs:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()
        subprocess.run([pg_ctl_bin, "-D", str(pg_data), "stop", "-m", "immediate"], capture_output=True)
