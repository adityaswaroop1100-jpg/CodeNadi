"""Tests for per-browser/device workspace isolation in guest mode."""

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.main import app


def test_guest_browsers_are_isolated_across_devices(tmp_path: Path) -> None:
    db_file = tmp_path / "iso.db"
    clone_base = tmp_path / "clones"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        gemini_api_key="",
        auth_required=False,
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

    repo_dir = tmp_path / "app_repo"
    repo_dir.mkdir()
    (repo_dir / "package.json").write_text(
        json.dumps({"dependencies": {"react": "18.3.0", "@supabase/supabase-js": "2.45.0"}}),
        encoding="utf-8",
    )
    (repo_dir / "src").mkdir()
    (repo_dir / "src/App.tsx").write_text(
        "export function App() { return <button onClick={() => {}}>Go</button>; }\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "t@t.local"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "T"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=repo_dir, check=True, capture_output=True)

    try:
        with TestClient(app) as client_a, TestClient(app) as client_b:
            scan = client_a.post(
                "/api/scans",
                json={"repo_url": str(repo_dir), "ownership_confirmed": True},
            )
            assert scan.status_code == 200
            scan_id = scan.json()["scan_id"]

            # Device A sees its own scan
            list_a = client_a.get("/api/scans")
            assert list_a.status_code == 200
            assert [s["scan_id"] for s in list_a.json()] == [scan_id]
            assert client_a.get(f"/api/scans/{scan_id}").status_code == 200

            # Device B cannot see Device A's scan in list or by ID
            list_b = client_b.get("/api/scans")
            assert list_b.status_code == 200
            assert list_b.json() == []
            assert client_b.get(f"/api/scans/{scan_id}").status_code == 403
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
