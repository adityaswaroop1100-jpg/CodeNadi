"""Phase 2 tests: tree-sitter parsing, cross-file resolution, NetworkX graph, and Guess labeling."""

import json
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.api.config import Settings, get_settings
from backend.api.db import db_session, get_connection, init_db
from backend.api.main import app
from backend.graph.builder import build_project_graph
from backend.parser.ts_parser import parse_repository


def _create_git_repo(repo_dir: Path, files: dict[str, str]) -> Path:
    repo_dir.mkdir(parents=True, exist_ok=True)
    for rel_path, content in files.items():
        fp = repo_dir / rel_path
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_text(content, encoding="utf-8")

    subprocess.run(["git", "init"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "test@codenadi.local"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "CodeNadi Test"], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "add", "."], cwd=repo_dir, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "initial"], cwd=repo_dir, check=True, capture_output=True)
    return repo_dir


def test_cross_file_react_supabase_tracing(tmp_path: Path):
    """Trace onClick -> local handler -> imported helper -> supabase.from('notes').insert()."""
    (tmp_path / "src/lib").mkdir(parents=True)
    (tmp_path / "src/pages").mkdir(parents=True)

    (tmp_path / "src/lib/notes.ts").write_text(
        """
import { supabase } from './supabaseClient';

export async function saveNote(title: string) {
  return await supabase.from('notes').insert({ title });
}
""".lstrip(),
        encoding="utf-8",
    )
    (tmp_path / "src/pages/NotesPage.tsx").write_text(
        """
import { saveNote } from '../lib/notes';

export function NotesPage() {
  const handleSave = async () => {
    await saveNote('hello');
  };

  return (
    <div>
      <button onClick={handleSave}>Save Note</button>
    </div>
  );
}
""".lstrip(),
        encoding="utf-8",
    )

    parsed = parse_repository(tmp_path)
    result = build_project_graph(parsed)

    assert result.pulse_traced == 1
    assert len(result.features) == 1
    feat = result.features[0]
    assert feat.ui_label == "Save Note"
    assert feat.evidence_label == "Found in code"
    assert feat.file_path == "src/pages/NotesPage.tsx"
    assert feat.line_number == 10
    assert any(t["table"] == "notes" and t["operation"] == "insert" for t in feat.tables_touched)
    assert "notes" in feat.description
    assert len(result.unresolved_guesses) == 0


def test_nextjs_app_router_fetch_to_api_route_to_supabase(tmp_path: Path):
    """Trace Next.js App Router page -> fetch('/api/todos') -> route.ts -> supabase.from('todos')."""
    (tmp_path / "src/app/api/todos").mkdir(parents=True)
    (tmp_path / "src/app/api/todos/route.ts").write_text(
        """
import { supabase } from '@/lib/supabase';

export async function POST(req: Request) {
  const body = await req.json();
  return await supabase.from('todos').insert(body);
}
""".lstrip(),
        encoding="utf-8",
    )
    (tmp_path / "src/app/page.tsx").write_text(
        """
export default function HomePage() {
  async function addTodo() {
    await fetch('/api/todos', { method: 'POST' });
  }
  return <button onClick={() => addTodo()}>Add Todo</button>;
}
""".lstrip(),
        encoding="utf-8",
    )

    parsed = parse_repository(tmp_path)
    result = build_project_graph(parsed)

    assert result.pulse_traced == 1
    feat = result.features[0]
    assert feat.evidence_label == "Found in code"
    assert any(a["path"] == "/api/todos" and a["method"] == "POST" for a in feat.api_routes)
    assert any(t["table"] == "todos" and t["operation"] == "insert" for t in feat.tables_touched)


def test_unresolved_and_dynamic_handlers_marked_guess(tmp_path: Path):
    """Broken/no-op, unresolved, and dynamic-table handlers must be labeled Guess."""
    (tmp_path / "src").mkdir(parents=True)
    (tmp_path / "src/App.tsx").write_text(
        """
import { supabase } from './supabase';

export function App() {
  const brokenClick = () => {
    console.log('nothing');
  };

  const dynamicWrite = async (tbl: string) => {
    await supabase.from(tbl).insert({ ok: true });
  };

  return (
    <div>
      <button onClick={brokenClick}>Broken Button</button>
      <button onClick={() => dynamicWrite('items')}>Dynamic Write</button>
      <button onClick={missingHelper}>Missing Helper</button>
    </div>
  );
}
""".lstrip(),
        encoding="utf-8",
    )

    parsed = parse_repository(tmp_path)
    result = build_project_graph(parsed)

    assert result.pulse_traced == 0
    assert len(result.features) == 3
    assert len(result.unresolved_guesses) == 3
    for feat in result.features:
        assert feat.evidence_label == "Guess"
        assert feat.unresolved_reason is not None


def test_react_router_and_supabase_auth_tracing(tmp_path: Path):
    """Trace React Router <Route> and supabase.auth.signInWithPassword."""
    (tmp_path / "src").mkdir(parents=True)
    (tmp_path / "src/App.tsx").write_text(
        """
import { Route } from 'react-router-dom';
import { supabase } from './supabase';

export function LoginPage() {
  const handleLogin = async () => {
    await supabase.auth.signInWithPassword({ email: 'a@b.com', password: 'pw' });
  };
  return (
    <form onSubmit={handleLogin}>
      <button type="submit">Sign In</button>
    </form>
  );
}

export function Router() {
  return <Route path="/login" element={<LoginPage />} />;
}
""".lstrip(),
        encoding="utf-8",
    )

    parsed = parse_repository(tmp_path)
    result = build_project_graph(parsed)

    assert result.pulse_traced == 1
    feat = result.features[0]
    assert feat.evidence_label == "Found in code"
    assert any(a["action"] == "signInWithPassword" for a in feat.auth_actions)
    assert any(n["node_type"] == "route" and n["label"] == "/login" for n in result.nodes)


def test_api_scan_persists_graph_without_llm_key(tmp_path: Path):
    """End-to-end POST /api/scans -> GET /api/scans/{id}/graph works with no LLM key."""
    db_file = tmp_path / "phase2.db"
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

    repo_dir = _create_git_repo(
        tmp_path / "demo_repo",
        {
            "package.json": json.dumps(
                {"dependencies": {"react": "18.3.0", "@supabase/supabase-js": "2.45.0"}}
            ),
            "src/App.tsx": """
import { supabase } from './supabase';

export function App() {
  const addItem = async () => {
    await supabase.from('items').insert({ name: 'book' });
  };
  const noOp = () => {};
  return (
    <div>
      <button onClick={addItem}>Add Item</button>
      <button onClick={noOp}>Broken</button>
    </div>
  );
}
""".lstrip(),
        },
    )

    try:
        with TestClient(app) as client:
            resp = client.post(
                "/api/scans",
                json={"repo_url": str(repo_dir), "ownership_confirmed": True},
            )
            assert resp.status_code == 200, resp.text
            data = resp.json()
            assert data["status"] == "completed"
            assert data["pulse_traced"] == 1
            assert len(data["features"]) == 2
            assert len(data["unresolved_guesses"]) == 1

            graph_resp = client.get(f"/api/scans/{data['scan_id']}/graph")
            assert graph_resp.status_code == 200
            gdata = graph_resp.json()
            assert gdata["pulse_traced"] == 1
            assert len(gdata["nodes"]) > 0
            assert len(gdata["edges"]) > 0
    finally:
        app.dependency_overrides.clear()
