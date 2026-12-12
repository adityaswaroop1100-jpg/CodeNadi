"""Phase 4 API tests: scan listing and safe screenshot serving."""

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.main import app


def test_list_scans_and_screenshot_security(tmp_path: Path):
    db_file = tmp_path / "phase4.db"
    clone_base = tmp_path / "clones"
    shot_dir = clone_base / "screenshots"
    shot_dir.mkdir(parents=True)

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
    repo_dir.mkdir()
    (repo_dir / "package.json").write_text(
        json.dumps({"dependencies": {"react": "18.3.0", "@supabase/supabase-js": "2.45.0"}}),
        encoding="utf-8",
    )
    subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "t@t.local"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "T"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=repo_dir, check=True, capture_output=True)

    try:
        with TestClient(app) as client:
            r = client.post("/api/scans", json={"repo_url": str(repo_dir), "ownership_confirmed": True})
            assert r.status_code == 200
            scan_id = r.json()["scan_id"]

            listed = client.get("/api/scans")
            assert listed.status_code == 200
            assert len(listed.json()) == 1
            assert listed.json()[0]["scan_id"] == scan_id

            # Valid screenshot
            valid_shot = shot_dir / f"scan_{scan_id}_feat_1.png"
            valid_shot.write_bytes(b"\x89PNG\r\n\x1a\n")
            s_ok = client.get(f"/api/scans/{scan_id}/screenshots/scan_{scan_id}_feat_1.png")
            assert s_ok.status_code == 200

            # Invalid / cross-scan screenshot rejected
            s_bad = client.get(f"/api/scans/{scan_id}/screenshots/scan_999_feat_1.png")
            assert s_bad.status_code == 400
    finally:
        app.dependency_overrides.clear()
