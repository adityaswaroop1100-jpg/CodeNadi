"""Tests for CodeNadi's static project_brief analyzer."""

from pathlib import Path
from types import SimpleNamespace

from backend.explain.project_brief import build_project_brief


def test_build_project_brief_reads_readme_package_and_modules(tmp_path: Path) -> None:
    (tmp_path / "README.md").write_text(
        "# StudyBuddy AI\n\n"
        "StudyBuddy AI helps college students turn lecture notes into interactive flashcards and practice quizzes.\n\n"
        "- Upload markdown notes and auto-generate quizzes\n"
        "- Track mastery streaks per subject\n",
        encoding="utf-8",
    )
    (tmp_path / "package.json").write_text(
        '{"name": "study-buddy", "description": "Interactive flashcard and quiz workspace for students.", '
        '"dependencies": {"react": "^18.0.0", "react-router-dom": "^6.0.0", "@supabase/supabase-js": "^2.0.0"}}',
        encoding="utf-8",
    )

    graph = SimpleNamespace(
        nodes=[
            {"node_type": "route", "label": "/dashboard", "file_path": "src/App.tsx"},
            {"node_type": "component", "label": "FlashcardDeckPage", "file_path": "src/pages/FlashcardDeckPage.tsx"},
            {"node_type": "table", "label": "decks", "file_path": "src/pages/FlashcardDeckPage.tsx"},
        ],
        features=[
            SimpleNamespace(
                ui_label="✕",
                component_name="FlashcardDeckPage",
                evidence_label="Found in code",
                functions_called=[{"name": "setOpen"}],
                tables_touched=[],
            ),
            SimpleNamespace(
                ui_label="Save Deck",
                component_name="FlashcardDeckPage",
                evidence_label="Found in code",
                functions_called=[{"name": "saveDeck"}],
                tables_touched=[{"table": "decks", "operation": "insert"}],
            ),
        ],
    )

    brief = build_project_brief(
        repo_dir=tmp_path,
        repo_url="https://github.com/example/study-buddy",
        languages=["TypeScript"],
        frameworks=["React", "Supabase"],
        graph_result=graph,
        findings=[],
        pulse_verified=1,
        pulse_traced=2,
    )

    assert brief.project_name == "StudyBuddy AI"
    assert "flashcard" in brief.tagline.lower()
    assert "college students" in brief.what_it_does
    assert "decks" in brief.what_it_does
    assert len(brief.pages_and_modules) == 1
    assert brief.pages_and_modules[0].name == "Flashcard Deck"
    assert "Save Deck" in brief.pages_and_modules[0].sample_actions
    assert "✕" not in brief.pages_and_modules[0].sample_actions
    assert brief.pitch_sections.hook
    assert brief.pitch_sections.solution
    assert brief.pitch_sections.architecture
    assert brief.pitch_sections.proof


def test_build_project_brief_sanitizes_secrets_in_readme(tmp_path: Path) -> None:
    (tmp_path / "README.md").write_text(
        "# SecretApp\n\n"
        "A sample app with leaked token ghp_1234567890abcdef123456 inside documentation.\n",
        encoding="utf-8",
    )
    graph = SimpleNamespace(nodes=[], features=[])

    brief = build_project_brief(
        repo_dir=tmp_path,
        repo_url="https://github.com/example/secret-app",
        languages=["TypeScript"],
        frameworks=["React"],
        graph_result=graph,
    )

    assert "ghp_1234567890abcdef123456" not in brief.what_it_does
    assert "ghp_1234567890abcdef123456" not in brief.tagline
    assert "[REDACTED_GITHUB_TOKEN]" in brief.tagline



def test_build_project_brief_language_breakdown(tmp_path: Path) -> None:
    (tmp_path / "src" / "components").mkdir(parents=True)
    (tmp_path / "backend" / "api").mkdir(parents=True)
    (tmp_path / "supabase" / "migrations").mkdir(parents=True)

    (tmp_path / "src" / "components" / "Board.tsx").write_text("export function Board() {}", encoding="utf-8")
    (tmp_path / "src" / "components" / "Card.tsx").write_text("export function Card() {}", encoding="utf-8")
    (tmp_path / "src" / "styles.css").write_text("body { color: #fff; }", encoding="utf-8")
    (tmp_path / "backend" / "api" / "main.py").write_text("def health(): return {'ok': True}", encoding="utf-8")
    (tmp_path / "supabase" / "migrations" / "001_init.sql").write_text("CREATE TABLE items (id int);", encoding="utf-8")

    graph = SimpleNamespace(nodes=[], features=[])
    brief = build_project_brief(
        repo_dir=tmp_path,
        repo_url="https://github.com/example/multi-lang",
        languages=["TypeScript", "Python", "CSS", "SQL"],
        frameworks=["React", "Supabase"],
        graph_result=graph,
    )

    by_lang = {item.language: item for item in brief.language_breakdown}
    assert set(by_lang.keys()) == {"TypeScript", "Python", "CSS", "SQL"}
    assert by_lang["TypeScript"].file_count == 2
    assert by_lang["TypeScript"].percentage == 40
    assert "src/components/Board.tsx" in by_lang["TypeScript"].sample_files
    assert by_lang["Python"].file_count == 1
    assert "backend" in by_lang["Python"].role.lower() or "api" in by_lang["Python"].role.lower()
    assert by_lang["SQL"].file_count == 1
    assert "database" in by_lang["SQL"].role.lower() or "migration" in by_lang["SQL"].role.lower()
