"""Phase 5 tests: Viva question generation, MCQ/free-text scoring, per-feature score, and secret sanitization."""

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.main import app
from backend.explain.rubric_engine import explain_feature_deterministic, grade_with_rubric
from backend.explain.sanitizer import mask_secret_preview, sanitize_for_llm
from backend.viva.generator import generate_viva_questions


def test_secret_sanitization_before_llm():
    raw = "token ghp_FAKE1234567890abcdefghijklmnopqrstuv and password=mysecretpass"
    cleaned = sanitize_for_llm(raw)
    assert "ghp_FAKE" not in cleaned
    assert "mysecretpass" not in cleaned
    assert "[REDACTED_GITHUB_TOKEN]" in cleaned
    assert mask_secret_preview("ghp_FAKE1234567890abcdefghijklmnopqrstuv") == "ghp_****uv"


def test_viva_questions_answerable_from_graph_without_llm():
    features = [
        {
            "feature_id": "feat_1",
            "ui_label": "Save Note",
            "file_path": "src/App.tsx",
            "line_number": 15,
            "evidence_label": "Found in code",
            "description": "Clicking 'Save Note' inserts into 'notes'.",
            "functions_called": [{"name": "saveNote", "file_path": "src/lib/notes.ts", "line_number": 4}],
            "api_routes": [],
            "tables_touched": [{"table": "notes", "operation": "insert", "file_path": "src/lib/notes.ts", "line_number": 5}],
            "auth_actions": [],
        },
        {
            "feature_id": "feat_2",
            "ui_label": "Load Profile",
            "file_path": "src/Profile.tsx",
            "line_number": 10,
            "evidence_label": "Found in code",
            "description": "Clicking 'Load Profile' selects from 'profiles'.",
            "functions_called": [{"name": "loadProfile", "file_path": "src/lib/profile.ts", "line_number": 3}],
            "api_routes": [],
            "tables_touched": [{"table": "profiles", "operation": "select", "file_path": "src/lib/profile.ts", "line_number": 4}],
            "auth_actions": [],
        },
    ]
    qs = generate_viva_questions(features, include_free_text=True)
    assert len(qs) >= 4
    table_q = next(q for q in qs if q.question_id == "q_feat_1_table")
    assert table_q.correct_answer == "notes"
    assert "notes" in table_q.options
    assert "profiles" in table_q.options  # distractor from project's other table


def test_viva_api_flow_updates_pulse_viva_and_per_feature_scores(tmp_path: Path):
    db_file = tmp_path / "phase5.db"
    clone_base = tmp_path / "clones"
    test_settings = Settings(
        database_url=f"sqlite:///{db_file}",
        gemini_api_key="",  # Explicitly empty: must work with no LLM key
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

    repo_dir = tmp_path / "viva_repo"
    repo_dir.mkdir()
    (repo_dir / "package.json").write_text(
        json.dumps({"dependencies": {"react": "18.3.0", "@supabase/supabase-js": "2.45.0"}}),
        encoding="utf-8",
    )
    (repo_dir / "src").mkdir()
    (repo_dir / "src/App.tsx").write_text(
        """
import { supabase } from './supabase';

export function App() {
  const addNote = async () => {
    await supabase.from('notes').insert({ title: 'hi' });
  };
  return <button onClick={addNote}>Save Note</button>;
}
""".lstrip(),
        encoding="utf-8",
    )
    subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "t@t.local"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "T"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=repo_dir, check=True, capture_output=True)

    try:
        with TestClient(app) as client:
            scan = client.post("/api/scans", json={"repo_url": str(repo_dir), "ownership_confirmed": True}).json()
            scan_id = scan["scan_id"]

            start_resp = client.post(
                f"/api/scans/{scan_id}/viva/start",
                json={"include_free_text": True},
            )
            assert start_resp.status_code == 200, start_resp.text
            sdata = start_resp.json()
            fid = scan["features"][0]["feature_id"]
            qs = {q["question_id"]: q for q in sdata["questions"]}
            assert f"q_{fid}_table" in qs
            assert f"q_{fid}_fn" in qs
            assert f"q_{fid}_free" in qs

            # Answer table MCQ right, function MCQ wrong, free-text right
            answers = {
                f"q_{fid}_table": "notes",
                f"q_{fid}_fn": "wrongFunction",
                f"q_{fid}_free": "Save Note calls addNote and inserts into notes",
            }
            sub_resp = client.post(
                f"/api/scans/{scan_id}/viva/submit",
                json={"session_id": sdata["session_id"], "answers": answers},
            )
            assert sub_resp.status_code == 200, sub_resp.text
            sub = sub_resp.json()
            assert sub["score_correct"] == 2
            assert sub["score_total"] == 3
            assert sub["pulse_viva"] == 2
            assert len(sub["per_feature_scores"]) == 1
            pf = sub["per_feature_scores"][0]
            assert pf["correct"] == 2
            assert pf["asked"] == 3
            assert pf["understanding_score"] == round(2 / 3, 4)

            # Scan record reflects updated pulse_viva
            scan_after = client.get(f"/api/scans/{scan_id}").json()
            assert scan_after["pulse_viva"] == 2
    finally:
        app.dependency_overrides.clear()


def test_rubric_engine_synonyms_and_deterministic_explain():
    feat = {
        "ui_label": "Add Note",
        "event_type": "submit",
        "component_name": "App",
        "file_path": "src/App.tsx",
        "line_number": 42,
        "evidence_label": "Found in code",
        "functions_called": [{"name": "App.handleAddNote", "file_path": "src/App.tsx", "line_number": 24}],
        "api_routes": [],
        "tables_touched": [{"table": "notes", "operation": "insert", "file_path": "src/App.tsx", "line_number": 28}],
        "auth_actions": [],
    }
    exp = explain_feature_deterministic("", feature=feat)
    assert "Add Note" in exp
    assert "src/App.tsx:42" in exp
    assert "notes" in exp

    # Synonym match: "saves" matches "insert", "notes" matches table "notes"
    g_ok = grade_with_rubric(
        expected_fact="inserts into notes",
        user_answer="It saves the new item into the notes table using handleAddNote",
        feature=feat,
    )
    assert g_ok.is_correct is True
    assert g_ok.grading_label == "Rubric-graded"
    assert "3/3" in g_ok.feedback

    g_miss = grade_with_rubric(
        expected_fact="inserts into notes",
        user_answer="It changes the background color",
        feature=feat,
    )
    assert g_miss.is_correct is False
    assert "Missed:" in g_miss.feedback
