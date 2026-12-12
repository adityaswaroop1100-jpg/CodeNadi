"""Tests for Part B: Project Proof Card (ownership gate, frozen public view, no secrets/code, out-of-date, delete/404)."""

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.main import app


def _make_git_repo(repo_dir: Path, extra_comment: str = "") -> None:
    repo_dir.mkdir(parents=True, exist_ok=True)
    (repo_dir / "package.json").write_text(
        json.dumps({"dependencies": {"react": "18.3.0", "@supabase/supabase-js": "2.45.0"}}),
        encoding="utf-8",
    )
    (repo_dir / "src").mkdir(exist_ok=True)
    (repo_dir / "src/App.tsx").write_text(
        f"""
{extra_comment}
import {{ supabase }} from './supabase';
const LEAKED_SECRET_TEST = "ghp_1234567890abcdef123456";
export function App() {{
  const saveNote = async () => {{
    await supabase.from('notes').insert({{ body: 'secret_code_marker' }});
  }};
  return <button onClick={{saveNote}}>Save Note</button>;
}}
""".lstrip(),
        encoding="utf-8",
    )
    if not (repo_dir / ".git").exists():
        subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
        subprocess.run(["git", "config", "user.email", "t@t.local"], cwd=repo_dir, check=True, capture_output=True)
        subprocess.run(["git", "config", "user.name", "T"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", f"commit {extra_comment or 'init'}"], cwd=repo_dir, check=True, capture_output=True)


def test_proof_card_lifecycle_security_and_out_of_date(tmp_path: Path) -> None:
    db_file = tmp_path / "proof.db"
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

    repo_dir = tmp_path / "proof_repo"
    _make_git_repo(repo_dir)

    try:
        with TestClient(app) as client:
            scan1 = client.post(
                "/api/scans",
                json={"repo_url": str(repo_dir), "ownership_confirmed": True},
            ).json()
            scan_id = scan1["scan_id"]
            project_id = scan1["project_id"]

            # 1. Cannot create proof without passed live-site ownership check
            denied = client.post(f"/api/scans/{scan_id}/proof")
            assert denied.status_code == 403

            # Simulate passed live-site ownership check + one test run + one viva session
            conn = get_connection(test_settings.database_url)
            conn.execute(
                "UPDATE projects SET verification_status = 'live_verified' WHERE id = ?",
                (project_id,),
            )
            conn.execute(
                "INSERT INTO test_runs (scan_id, flow_name, result) VALUES (?, ?, ?)",
                (scan_id, "Click 'Save Note'", "Verified (tested)"),
            )
            conn.execute(
                "INSERT INTO viva_sessions (scan_id, score_correct, score_total) VALUES (?, ?, ?)",
                (scan_id, 2, 3),
            )
            conn.commit()
            conn.close()

            # 2. Create frozen public Proof Card
            created = client.post(f"/api/scans/{scan_id}/proof")
            assert created.status_code == 200, created.text
            cdata = created.json()
            proof_id = cdata["proof_id"]
            assert cdata["proof_url"] == f"/proof/{proof_id}"
            assert cdata["out_of_date"] is False

            # 3. Public page has tested on <date>, self-taken unsupervised, NO secrets/code/findings, NO certified
            pub_html = client.get(f"/proof/{proof_id}")
            assert pub_html.status_code == 200
            html_text = pub_html.text
            assert "tested on" in html_text
            assert "self-taken, unsupervised" in html_text
            assert "Save Note" in html_text
            assert "working" in html_text
            assert "certified" not in html_text.lower()
            assert "verified skills" not in html_text.lower()
            assert "ghp_1234567890abcdef123456" not in html_text
            assert "secret_code_marker" not in html_text
            assert "LEAKED_SECRET_TEST" not in html_text

            # 4. Make private -> public returns 404; make public -> returns 200
            priv = client.patch(f"/api/scans/{scan_id}/proof", json={"is_public": False})
            assert priv.status_code == 200
            assert client.get(f"/proof/{proof_id}").status_code == 404
            client.patch(f"/api/scans/{scan_id}/proof", json={"is_public": True})
            assert client.get(f"/proof/{proof_id}").status_code == 200

            # 5. New commit scanned -> proof card shows "out of date"
            _make_git_repo(repo_dir, extra_comment="// second commit")
            scan2 = client.post(
                "/api/scans",
                json={"repo_url": str(repo_dir), "ownership_confirmed": True},
            ).json()
            assert scan2["commit_sha"] != scan1["commit_sha"]
            pub_after_commit = client.get(f"/proof/{proof_id}")
            assert pub_after_commit.status_code == 200
            assert "out of date" in pub_after_commit.text.lower()

            # 6. Regenerate ID -> old ID 404, new ID 200
            regen = client.patch(f"/api/scans/{scan_id}/proof", json={"regenerate": True})
            assert regen.status_code == 200
            new_proof_id = regen.json()["proof_id"]
            assert new_proof_id != proof_id
            assert client.get(f"/proof/{proof_id}").status_code == 404
            assert client.get(f"/proof/{new_proof_id}").status_code == 200

            # 7. Delete -> returns 404 immediately
            deleted = client.delete(f"/api/scans/{scan_id}/proof")
            assert deleted.status_code == 200
            assert client.get(f"/proof/{new_proof_id}").status_code == 404
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
