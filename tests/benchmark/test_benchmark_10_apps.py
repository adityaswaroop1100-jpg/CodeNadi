"""10-app benchmark measuring handler trace accuracy, broken-feature detection, and false reports."""

import json
from pathlib import Path

from backend.extras.rls_check import check_sql_migrations_rls
from backend.extras.secrets_scan import run_gitleaks_scan
from backend.graph.builder import build_project_graph
from backend.ingest.detector import detect_stack
from backend.parser.ts_parser import parse_repository
from backend.viva.generator import generate_viva_questions


def _build_benchmark_apps(base_dir: Path) -> list[dict]:
    """Create 10 varied small React/Next.js + Supabase apps with known features and planted issues."""
    apps_spec = [
        ("01_todo_app", "todos", "Add Todo", "addTodo", True, False),
        ("02_notes_app", "notes", "Save Note", "saveNote", True, True),
        ("03_expense_tracker", "expenses", "Log Expense", "logExpense", True, False),
        ("04_habit_tracker", "habits", "Check Habit", "checkHabit", True, True),
        ("05_bookmarks", "bookmarks", "Save Link", "saveLink", False, False),
        ("06_recipe_book", "recipes", "Create Recipe", "createRecipe", True, True),
        ("07_flashcards", "cards", "Add Card", "addCard", False, False),
        ("08_event_rsvp", "rsvps", "Confirm RSVP", "confirmRsvp", True, False),
        ("09_bug_tracker", "bugs", "Report Bug", "reportBug", True, True),
        ("10_workout_log", "workouts", "Log Set", "logSet", False, False),
    ]

    built: list[dict] = []
    for name, table, btn_label, fn_name, use_cross_file, is_nextjs in apps_spec:
        app_dir = base_dir / name
        (app_dir / "src/lib").mkdir(parents=True)
        (app_dir / "supabase/migrations").mkdir(parents=True)

        deps = {"react": "^18.3.0", "@supabase/supabase-js": "^2.45.0"}
        if is_nextjs:
            deps["next"] = "15.0.0"

        (app_dir / "package.json").write_text(json.dumps({"name": name, "dependencies": deps}), encoding="utf-8")

        if use_cross_file:
            (app_dir / "src/lib/db.ts").write_text(
                f"import {{ supabase }} from './supabase';\nexport async function {fn_name}(v: string) {{\n  return await supabase.from('{table}').insert({{ value: v }});\n}}\n",
                encoding="utf-8",
            )
            page_path = app_dir / ("src/app/page.tsx" if is_nextjs else "src/App.tsx")
            page_path.parent.mkdir(parents=True, exist_ok=True)
            page_path.write_text(
                f"""
import {{ {fn_name} }} from '@/lib/db';

export default function Page() {{
  const onSave = async () => {{
    await {fn_name}('item');
  }};
  const onBroken = () => {{
    console.error('broken');
  }};
  return (
    <div>
      <button onClick={{onSave}}>{btn_label}</button>
      <button onClick={{onBroken}}>Broken Action</button>
    </div>
  );
}}
""".lstrip(),
                encoding="utf-8",
            )
        else:
            page_path = app_dir / ("src/app/page.tsx" if is_nextjs else "src/App.tsx")
            page_path.parent.mkdir(parents=True, exist_ok=True)
            page_path.write_text(
                f"""
import {{ supabase }} from './lib/supabase';

export default function Page() {{
  const {fn_name} = async () => {{
    await supabase.from('{table}').insert({{ value: 'item' }});
  }};
  const onBroken = () => {{}};
  return (
    <div>
      <button onClick={{{fn_name}}}>{btn_label}</button>
      <button onClick={{onBroken}}>Broken Action</button>
    </div>
  );
}}
""".lstrip(),
                encoding="utf-8",
            )

        # SQL migration: primary table has RLS, planted 'temp_logs' table lacks RLS
        (app_dir / "supabase/migrations/001_init.sql").write_text(
            f"CREATE TABLE {table} (id serial primary key, value text);\n"
            f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;\n"
            f"CREATE TABLE temp_logs (id serial primary key, msg text);\n",
            encoding="utf-8",
        )
        # Planted fake key
        (app_dir / "src/lib/secret.ts").write_text(
            f"export const FAKE_TOKEN = 'ghp_BENCHMARK1234567890abcdefghijklmnopq';\n",
            encoding="utf-8",
        )

        built.append(
            {
                "name": name,
                "dir": app_dir,
                "expected_working_label": btn_label,
                "expected_table": table,
                "planted_broken_label": "Broken Action",
                "planted_missing_rls": "temp_logs",
            }
        )

    return built


def test_10_app_benchmark_targets(tmp_path: Path):
    apps = _build_benchmark_apps(tmp_path)
    total_expected_handlers = 0
    traced_correctly = 0
    broken_found_as_guess = 0
    planted_broken_marked_found = 0
    false_reports = 0
    viva_unanswerable = 0

    for spec in apps:
        app_dir = spec["dir"]
        det = detect_stack(app_dir)
        assert det.is_supported, f"{spec['name']} should be supported"

        parsed = parse_repository(app_dir)
        graph_res = build_project_graph(parsed)

        total_expected_handlers += 1
        by_label = {f.ui_label: f for f in graph_res.features}

        working = by_label.get(spec["expected_working_label"])
        if (
            working
            and working.evidence_label == "Found in code"
            and any(t["table"] == spec["expected_table"] for t in working.tables_touched)
        ):
            traced_correctly += 1

        broken = by_label.get(spec["planted_broken_label"])
        if broken and broken.evidence_label == "Guess":
            broken_found_as_guess += 1
        else:
            planted_broken_marked_found += 1

        # RLS & secret checks
        rls_findings = check_sql_migrations_rls(app_dir)
        missing_rls_tables = {f.masked_preview for f in rls_findings if f.finding_type == "missing_rls"}
        if spec["expected_table"] in missing_rls_tables:
            false_reports += 1
        if spec["planted_missing_rls"] not in missing_rls_tables:
            false_reports += 1

        secret_findings = run_gitleaks_scan(app_dir)
        assert len(secret_findings) >= 1

        # Every Viva question must be answerable from the project map
        qs = generate_viva_questions([f.__dict__ for f in graph_res.features], graph_res.nodes)
        for q in qs:
            if q.question_type == "mcq" and q.correct_answer not in q.options:
                viva_unanswerable += 1

    trace_rate = traced_correctly / total_expected_handlers
    print(
        f"\n[BENCHMARK 10 APPS] trace_rate={trace_rate:.0%} ({traced_correctly}/{total_expected_handlers}), "
        f"broken_flagged={broken_found_as_guess}/10, broken_marked_working={planted_broken_marked_found}, "
        f"false_reports={false_reports}, viva_unanswerable={viva_unanswerable}"
    )

    assert trace_rate >= 0.80
    assert planted_broken_marked_found == 0
    assert broken_found_as_guess == 10
    assert false_reports == 0
    assert viva_unanswerable == 0
