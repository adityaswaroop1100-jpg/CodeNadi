"""Tests for Part A: Change Guard (snapshots, stable IDs, diffing, retries, webhook, opt-in creds)."""

import hashlib
import hmac
import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from backend.api.config import get_settings
from backend.api.db import get_connection, init_db
from backend.api.main import _webhook_last_seen, app
from backend.extras.change_guard import (
    decrypt_test_credentials,
    diff_snapshots,
    encrypt_test_credentials,
)
from backend.graph.builder import build_project_graph
from backend.ingest.cloner import compute_repo_file_hashes, get_commit_sha
from backend.parser.ts_parser import parse_repository
from backend.tester.planner import PlannedFlow, PlannedStep
from backend.tester.runner import FlowTestResult, run_test_flows


def test_stable_feature_id_survives_line_shifts(tmp_path: Path) -> None:
    src = tmp_path / "src"
    src.mkdir()
    app_tsx = src / "App.tsx"
    app_tsx.write_text(
        "import { createClient } from '@supabase/supabase-js';\n"
        "const supabase = createClient('https://x.supabase.co', 'anon');\n"
        "export function App() {\n"
        "  async function saveNote() {\n"
        "    await supabase.from('notes').insert({ body: 'hi' });\n"
        "  }\n"
        "  return <button onClick={saveNote}>Save Note</button>;\n"
        "}\n",
        encoding="utf-8",
    )
    g1 = build_project_graph(parse_repository(tmp_path))
    fid1 = g1.features[0].feature_id
    line1 = g1.features[0].line_number

    # Shift lines down by adding comments above
    app_tsx.write_text(
        "// line 1\n// line 2\n// line 3\n// line 4\n" + app_tsx.read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    g2 = build_project_graph(parse_repository(tmp_path))
    fid2 = g2.features[0].feature_id
    line2 = g2.features[0].line_number

    assert line2 > line1
    assert fid1 == fid2


def test_sample_app_regression_and_unrelated_change_and_cause_unknown(tmp_path: Path) -> None:
    # Copy sample_app into a temp git repo and record snapshot 1
    repo = tmp_path / "sample_repo"
    sample_src = Path(__file__).resolve().parent.parent / "sample_app"
    subprocess.run(["cp", "-R", str(sample_src), str(repo)], check=True)
    subprocess.run(["git", "init"], cwd=repo, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "t@example.com"], cwd=repo, check=True)
    subprocess.run(["git", "config", "user.name", "Tester"], cwd=repo, check=True)
    subprocess.run(["git", "add", "."], cwd=repo, check=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=repo, check=True, capture_output=True)

    sha1 = get_commit_sha(repo)
    hashes1 = compute_repo_file_hashes(repo)
    graph1 = build_project_graph(parse_repository(repo))
    feats1 = [f.__dict__ for f in graph1.features]

    # Pick a feature in App.tsx (e.g. first feature touching a table) and an unrelated feature
    save_feat = next(f for f in feats1 if f["tables_touched"])
    other_feat = next(f for f in feats1 if f["feature_id"] != save_feat["feature_id"])

    # Modify the file containing save_feat (e.g. breaking it) without touching other_feat's file
    target_file = repo / save_feat["file_path"]
    target_file.write_text(target_file.read_text(encoding="utf-8") + "\n// broken edit\n", encoding="utf-8")
    subprocess.run(["git", "add", "."], cwd=repo, check=True)
    subprocess.run(["git", "commit", "-m", "break save"], cwd=repo, check=True, capture_output=True)

    sha2 = get_commit_sha(repo)
    hashes2 = compute_repo_file_hashes(repo)
    graph2 = build_project_graph(parse_repository(repo))
    feats2 = [f.__dict__ for f in graph2.features]

    assert sha1 and sha2 and sha1 != sha2

    before_tests = [
        {"feature_id": save_feat["feature_id"], "flow_name": save_feat["ui_label"], "result": "Verified (tested)"},
        {"feature_id": other_feat["feature_id"], "flow_name": other_feat["ui_label"], "result": "Verified (tested)"},
    ]
    after_tests = [
        {"feature_id": save_feat["feature_id"], "flow_name": save_feat["ui_label"], "result": "broken"},
        {"feature_id": other_feat["feature_id"], "flow_name": other_feat["ui_label"], "result": "Verified (tested)"},
    ]

    diff = diff_snapshots(
        before_scan_id=1,
        after_scan_id=2,
        before_commit_sha=sha1,
        after_commit_sha=sha2,
        before_features=feats1,
        after_features=feats2,
        before_tests=before_tests,
        after_tests=after_tests,
        before_file_hashes=hashes1,
        after_file_hashes=hashes2,
    )

    by_id = {i.feature_id: i for i in diff.items}
    assert by_id[save_feat["feature_id"]].status == "regressed"
    assert save_feat["file_path"] in by_id[save_feat["feature_id"]].likely_causes
    assert by_id[save_feat["feature_id"]].cause_label == "Found in code"

    # Unrelated feature is NOT marked regressed
    assert by_id[other_feat["feature_id"]].status == "unchanged"

    # When no changed file intersects the regressed feature's graph path -> "cause unknown"
    diff_unknown = diff_snapshots(
        before_scan_id=1,
        after_scan_id=2,
        before_commit_sha=sha1,
        after_commit_sha=sha2,
        before_features=feats1,
        after_features=feats2,
        before_tests=before_tests,
        after_tests=after_tests,
        before_file_hashes={"unrelated/readme.md": "aaa"},
        after_file_hashes={"unrelated/readme.md": "bbb"},
    )
    unknown_by_id = {i.feature_id: i for i in diff_unknown.items}
    assert unknown_by_id[save_feat["feature_id"]].status == "regressed"
    assert unknown_by_id[save_feat["feature_id"]].likely_causes == []
    assert unknown_by_id[save_feat["feature_id"]].cause_label == "cause unknown"


def test_flaky_failure_retries_twice_and_passes(tmp_path: Path) -> None:
    calls = {"n": 0}

    def fake_exec(page, flow, live_url, screenshot_dir, scan_id, force_reload=False):
        calls["n"] += 1
        if calls["n"] < 3:
            return FlowTestResult(
                feature_id=flow.feature_id,
                flow_name=flow.flow_name,
                result="broken",
                evidence_label="Verified (tested)",
                error_message="transient glitch",
            )
        return FlowTestResult(
            feature_id=flow.feature_id,
            flow_name=flow.flow_name,
            result="Verified (tested)",
            evidence_label="Verified (tested)",
            visible_change=True,
        )

    flow = PlannedFlow(
        feature_id="feat_flaky",
        flow_name="Click 'Save'",
        ui_label="Save",
        event_type="click",
        steps=[PlannedStep(action="click", target="Save")],
        expected_tables=["notes"],
        expected_api_paths=[],
        expected_auth_actions=[],
        is_client_only=False,
    )

    with patch("backend.tester.runner._execute_single_flow", side_effect=fake_exec), patch(
        "backend.tester.runner.sync_playwright"
    ) as mock_pw:
        mock_browser = mock_pw.return_value.__enter__.return_value.chromium.launch.return_value
        mock_browser.new_context.return_value.new_page.return_value = MagicMock()
        results = run_test_flows([flow], "https://example.com", tmp_path, scan_id=99, max_failure_retries=2)

    assert calls["n"] == 3
    assert results[0].result == "Verified (tested)"


def test_encrypted_opt_in_and_github_webhook_debounce(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "cg.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_path}")
    monkeypatch.setenv("GITHUB_WEBHOOK_SECRET", "whsec_test_123")
    monkeypatch.setenv("WEBHOOK_DEBOUNCE_SECONDS", "60")
    monkeypatch.setenv("CODENADI_ALLOW_LOCAL_TEST_TARGETS", "0")
    get_settings.cache_clear()
    init_db()
    _webhook_last_seen.clear()

    # Encryption round-trip & tamper rejection
    tok = encrypt_test_credentials({"test_email": "bot@example.com", "test_password": "secret"}, "k1")
    assert "secret" not in tok
    assert decrypt_test_credentials(tok, "k1") == {"test_email": "bot@example.com", "test_password": "secret"}
    assert decrypt_test_credentials(tok, "wrong_key") is None

    with TestClient(app) as client:
        # Default: not opted in
        r0 = client.get("/api/settings/test-credentials")
        assert r0.status_code == 200
        assert r0.json()["opt_in"] is False

        # Opt in
        r1 = client.put(
            "/api/settings/test-credentials",
            json={
                "opt_in": True,
                "repo_url": "https://github.com/example/demo",
                "test_email": "bot@example.com",
                "test_password": "pw",
            },
        )
        assert r1.status_code == 200
        assert r1.json()["opt_in"] is True
        assert r1.json()["has_credentials"] is True

        # Delete opt-in credentials
        r2 = client.delete("/api/settings/test-credentials")
        assert r2.status_code == 200
        assert r2.json()["opt_in"] is False

        # Webhook rejects bad signature
        body = json.dumps({"repository": {"html_url": "https://github.com/example/demo"}, "after": "abc12345"}).encode()
        bad = client.post("/api/webhooks/github", content=body, headers={"X-Hub-Signature-256": "sha256=bad"})
        assert bad.status_code == 401

        # Valid signature queues code_diff_only when not opted in
        sig = "sha256=" + hmac.new(b"whsec_test_123", body, hashlib.sha256).hexdigest()
        with patch("backend.api.main.job_queue.enqueue", return_value="job_1"):
            ok = client.post("/api/webhooks/github", content=body, headers={"X-Hub-Signature-256": sig})
            assert ok.status_code == 200
            assert ok.json()["status"] == "queued"
            assert ok.json()["mode"] == "code_diff_only"

            # Immediate second push is debounced
            deb = client.post("/api/webhooks/github", content=body, headers={"X-Hub-Signature-256": sig})
            assert deb.status_code == 200
            assert deb.json()["status"] == "debounced"

    get_settings.cache_clear()
