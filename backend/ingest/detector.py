"""Static language and framework detector (never executes cloned code)."""

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

_SKIP_DIRS = {".git", "node_modules", ".next", "dist", "build", ".venv", "__pycache__"}

_EXT_LANGUAGE_MAP = {
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".sql": "SQL",
    ".py": "Python",
    ".css": "CSS",
    ".scss": "CSS",
    ".html": "HTML",
    ".htm": "HTML",
}


@dataclass
class DetectionEvidence:
    """A single detected language/framework with file and line reference."""

    name: str
    file_path: str
    line_number: int
    evidence_label: str = "Found in code"


@dataclass
class StackDetectionResult:
    """Result of static language and framework detection."""

    languages: list[str] = field(default_factory=list)
    frameworks: list[str] = field(default_factory=list)
    evidence: list[DetectionEvidence] = field(default_factory=list)
    is_supported: bool = False
    unsupported_reason: str | None = None
    has_sql_migrations: bool = False


def _find_line_number(file_path: Path, needle: str) -> int:
    try:
        lines = file_path.read_text(encoding="utf-8", errors="ignore").splitlines()
        for idx, line in enumerate(lines, start=1):
            if needle in line:
                return idx
    except OSError:
        pass
    return 1


def detect_stack(repo_dir: Path) -> StackDetectionResult:
    """Inspect files in repo_dir statically to detect languages, React/Next.js, and Supabase."""
    languages_found: set[str] = set()
    frameworks_found: list[str] = []
    evidence: list[DetectionEvidence] = []
    has_sql_migrations = False

    def add_framework(name: str, rel_path: str, line_num: int) -> None:
        if name not in frameworks_found:
            frameworks_found.append(name)
        evidence.append(DetectionEvidence(name=name, file_path=rel_path, line_number=line_num))

    # 1. Walk source files for languages & router/SQL structure
    has_next_app_dir = False
    has_next_pages_dir = False
    pkg_files: list[Path] = []

    for root, dirs, files in os.walk(repo_dir):
        dirs[:] = [d for d in dirs if d not in _SKIP_DIRS]
        rel_root = Path(root).relative_to(repo_dir)
        parts = set(rel_root.parts)

        for fname in files:
            fpath = Path(root) / fname
            rel_file = str(fpath.relative_to(repo_dir))
            ext = fpath.suffix.lower()

            if fname == "package.json":
                pkg_files.append(fpath)

            if ext in _EXT_LANGUAGE_MAP:
                languages_found.add(_EXT_LANGUAGE_MAP[ext])

            if ext == ".sql" and ("migrations" in parts or "supabase" in parts):
                has_sql_migrations = True

            if fname in {"page.tsx", "page.jsx", "page.js", "page.ts"} and "app" in parts:
                has_next_app_dir = True
            if "pages" in parts and ext in {".tsx", ".jsx", ".js", ".ts"}:
                has_next_pages_dir = True

    # 2. Inspect all discovered package.json files (supports nested monorepos)
    for pkg_path in pkg_files:
        if not pkg_path.exists():
            continue
        rel_pkg = str(pkg_path.relative_to(repo_dir))
        try:
            pkg_data = json.loads(pkg_path.read_text(encoding="utf-8", errors="ignore"))
        except (json.JSONDecodeError, OSError):
            continue

        deps: dict[str, str] = {}
        for section in ("dependencies", "devDependencies", "peerDependencies"):
            sec_val = pkg_data.get(section)
            if isinstance(sec_val, dict):
                deps.update({str(k): str(v) for k, v in sec_val.items()})

        if "next" in deps:
            add_framework("Next.js", rel_pkg, _find_line_number(pkg_path, '"next"'))
            if has_next_app_dir:
                add_framework("Next.js App Router", rel_pkg, _find_line_number(pkg_path, '"next"'))
            elif has_next_pages_dir:
                add_framework("Next.js Pages Router", rel_pkg, _find_line_number(pkg_path, '"next"'))

        if "react" in deps:
            add_framework("React", rel_pkg, _find_line_number(pkg_path, '"react"'))

        if "vite" in deps:
            add_framework("Vite", rel_pkg, _find_line_number(pkg_path, '"vite"'))

        supabase_pkgs = [
            "@supabase/supabase-js",
            "@supabase/ssr",
            "@supabase/auth-helpers-nextjs",
            "@supabase/auth-helpers-react",
        ]
        for sb_pkg in supabase_pkgs:
            if sb_pkg in deps:
                add_framework("Supabase", rel_pkg, _find_line_number(pkg_path, f'"{sb_pkg}"'))
                break

        if "tailwindcss" in deps:
            add_framework("Tailwind CSS", rel_pkg, _find_line_number(pkg_path, '"tailwindcss"'))

    has_react_or_next = "React" in frameworks_found or "Next.js" in frameworks_found
    has_web_lang = bool({"JavaScript", "TypeScript", "HTML"} & languages_found)

    if not has_react_or_next and has_web_lang:
        frameworks_found.append("Web (JS/HTML)")

    is_supported = has_react_or_next or has_web_lang
    unsupported_reason = None
    if not is_supported:
        detected_str = ", ".join(sorted(languages_found)) if languages_found else "none"
        unsupported_reason = (
            f"Unsupported project: CodeNadi supports React, Next.js, or JS/TS/HTML web projects "
            f"(detected languages: {detected_str})."
        )

    return StackDetectionResult(
        languages=sorted(languages_found),
        frameworks=frameworks_found,
        evidence=evidence,
        is_supported=is_supported,
        unsupported_reason=unsupported_reason,
        has_sql_migrations=has_sql_migrations,
    )
