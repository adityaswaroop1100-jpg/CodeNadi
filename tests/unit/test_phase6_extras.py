"""Phase 6 tests: Gitleaks masking, SQL RLS checks, Unknown status, fix prompts, and rescan diff."""

import json
import shutil
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.main import app
from backend.extras.rls_check import check_sql_migrations_rls
from backend.extras.secrets_scan import run_gitleaks_scan


def _git_init(repo_dir: Path) -> None:
    subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "t@t.local"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "T"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=repo_dir, check=True, capture_output=True)


def test_rls_unknown_when_no_sql_migrations(tmp_path: Path):
    (tmp_path / "src").mkdir()
    (tmp_path / "src/App.tsx").write_text("export function App() { return null; }\n", encoding="utf-8")
    findings = check_sql_migrations_rls(tmp_path)
    assert len(findings) == 1
    assert findings[0].finding_type == "rls_unknown"
    assert findings[0].evidence_label == "Unknown"


def test_sample_app_gitleaks_and_rls_findings():
    sample_dir = Path("sample_app").resolve()
    secrets = run_gitleaks_scan(sample_dir)
    assert len(secrets) >= 1
    # Full secret must NEVER appear in masked_preview, description, or fix_prompt
    for sf in secrets:
        assert "ghp_FAKE1234567890abcdefghijklmnopqrstuv" not in (sf.masked_preview or "")
        assert "ghp_FAKE1234567890abcdefghijklmnopqrstuv" not in sf.description
        assert "ghp_FAKE1234567890abcdefghijklmnopqrstuv" not in sf.fix_prompt
        assert sf.evidence_label == "Found in code"

    rls = check_sql_migrations_rls(sample_dir)
    missing_tables = {f.masked_preview for f in rls if f.finding_type == "missing_rls"}
    assert "audit_logs" in missing_tables
    assert "notes" not in missing_tables


def test_rescan_and_compare_shows_resolved_finding(tmp_path: Path):
    db_file = tmp_path / "phase6.db"
    clone_base = tmp_path / "clones"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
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

    repo_dir = tmp_path / "repo"
    shutil.copytree(
        Path("sample_app").resolve(),
        repo_dir,
        ignore=shutil.ignore_patterns("node_modules", ".git", "dist", ".env"),
    )
    _git_init(repo_dir)

    try:
        with TestClient(app) as client:
            scan1 = client.post("/api/scans", json={"repo_url": str(repo_dir), "ownership_confirmed": True}).json()
            f1 = client.get(f"/api/scans/{scan1['scan_id']}/findings").json()["findings"]
            assert any(f["finding_type"] == "exposed_secret" for f in f1)
            assert any(f["finding_type"] == "missing_rls" and f["masked_preview"] == "audit_logs" for f in f1)

            # Fix the missing RLS in the repo and commit
            mig = repo_dir / "supabase/migrations/001_init.sql"
            mig.write_text(mig.read_text(encoding="utf-8") + "\nALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;\n", encoding="utf-8")
            subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
            subprocess.run(["git", "commit", "-m", "enable rls"], cwd=repo_dir, check=True, capture_output=True)

            scan2 = client.post(f"/api/scans/{scan1['scan_id']}/rescan").json()
            diff = client.get(f"/api/scans/{scan1['scan_id']}/compare/{scan2['scan_id']}").json()
            assert any(
                rf["finding_type"] == "missing_rls" and rf["masked_preview"] == "audit_logs"
                for rf in diff["resolved_findings"]
            )
    finally:
        app.dependency_overrides.clear()
