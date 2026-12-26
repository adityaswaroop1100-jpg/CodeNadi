"""Static project understanding & pitch brief generator (zero code execution)."""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from backend.explain.sanitizer import sanitize_for_llm

_PACKAGE_ROLES: dict[str, str] = {
    "@supabase/supabase-js": "Stores application data and handles user authentication in Supabase.",
    "@supabase/ssr": "Manages server-side Supabase sessions in Next.js.",
    "react-router-dom": "Handles multi-page navigation and URL routing.",
    "react-router": "Handles multi-page navigation and URL routing.",
    "tailwindcss": "Styles the responsive interface and layout.",
    "lucide-react": "Provides UI icons across buttons and navigation.",
    "framer-motion": "Adds smooth UI transitions and animations.",
    "recharts": "Renders interactive charts and data visualizations.",
    "katex": "Formats mathematical equations and formulas.",
    "zustand": "Manages shared client-side application state.",
    "@reduxjs/toolkit": "Manages global application state.",
    "@tanstack/react-query": "Fetches, caches, and syncs server data.",
    "zod": "Validates form inputs and API payloads.",
    "react-hook-form": "Manages form state, validation, and submissions.",
    "vitest": "Runs automated unit and component tests.",
    "@playwright/test": "Runs end-to-end browser verification tests.",
}

_ICON_ONLY_RE = re.compile(r"^[\s✕✖×✓✔→←↑↓☰•·+=\-*/|<>()\[\]{}…!?.,:;]+$")
_GENERIC_CONTROL_RE = re.compile(r"^(?:button|form|div|span|a|input|select)(?:\s*\([^)]*\))?$", re.I)
_BOILERPLATE_README_RE = re.compile(
    r"(?:minimal setup to get react working in vite|create-react-app|create next app|getting started|npm run dev|yarn dev|pnpm dev|expanding the eslint)",
    re.I,
)
_NOISY_MOD_NAMES = {"build", "dist", "index", "main", "app", "root", "layout", "wrapper"}
_EMOJI_STRIP_RE = re.compile(r"[\U00010000-\U0010ffff\u2460-\u27bf\u2300-\u23ff\ufe0f]+")


def _strip_emojis_and_urls(text: str) -> str:
    text = re.sub(r"https?://\S+", "", text)
    text = _EMOJI_STRIP_RE.sub("", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _format_action_label(label: str) -> str:
    cleaned = _strip_emojis_and_urls(_clean_ui_label(label))
    if cleaned.isupper() and len(cleaned) > 2:
        cleaned = cleaned.title()
    return cleaned.strip(" -–—:•")


@dataclass
class ModuleSummary:
    """Plain-English summary of a page or major UI module."""

    name: str
    file_path: str
    role: str
    sample_actions: list[str] = field(default_factory=list)


@dataclass
class TechHighlight:
    """What a detected framework, library, or table is used for."""

    name: str
    purpose: str


@dataclass
class LanguageRole:
    """Which programming language is used to build what part of the project."""

    language: str
    file_count: int
    percentage: int
    role: str
    sample_files: list[str] = field(default_factory=list)


@dataclass
class PitchSections:
    """Structured multi-part hackathon pitch tailored to the repository."""

    hook: str
    solution: str
    architecture: str
    proof: str


@dataclass
class ProjectBrief:
    """Comprehensive, plain-English project understanding and pitch."""

    project_name: str
    tagline: str
    what_it_does: str
    how_it_works: str
    pages_and_modules: list[ModuleSummary] = field(default_factory=list)
    tech_highlights: list[TechHighlight] = field(default_factory=list)
    language_breakdown: list[LanguageRole] = field(default_factory=list)
    key_capabilities: list[str] = field(default_factory=list)
    pitch_sections: PitchSections = field(
        default_factory=lambda: PitchSections(hook="", solution="", architecture="", proof="")
    )
    full_pitch: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _humanize_identifier(name: str) -> str:
    base = re.sub(r"\.(tsx|ts|jsx|js)$", "", name.strip())
    base = re.sub(r"(Page|View|Screen|Component|Modal|Panel)$", "", base)
    spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", base)
    spaced = re.sub(r"[-_]+", " ", spaced).strip()
    return spaced or name


_METADATA_BULLET_RE = re.compile(
    r"^(?:developer|author|creator|maintained by|built by|created by|made by|license|contact|email|github|demo|live url|repo|repository|credits?|tech stack|technologies|stack|requirements|prerequisites|installation)\s*:",
    re.I,
)
_RAW_DOM_LABEL_RE = re.compile(
    r"(?:^document\.|^window\.|^console\.|^localStorage\.|^sessionStorage\.|querySelector|getElementById|^[a-z][a-zA-Z0-9]*[A-Z][a-zA-Z0-9]*$)",
)


def _is_meaningful_label(label: str) -> bool:
    cleaned = _clean_ui_label(label)
    if len(cleaned) < 3 or len(cleaned) > 48:
        return False
    if _ICON_ONLY_RE.match(cleaned):
        return False
    if _GENERIC_CONTROL_RE.match(cleaned):
        return False
    if _RAW_DOM_LABEL_RE.search(cleaned):
        return False
    if re.match(r"^(?:interactive\s+)?\w*button$", cleaned, re.I):
        return False
    return bool(re.search(r"[A-Za-z0-9]{2,}", cleaned))


def _clean_ui_label(label: str) -> str:
    cleaned = re.sub(
        r"\s*\((?:onClick|onSubmit|click|submit|change|input|keydown|keyup|action)\)",
        "",
        label or "",
        flags=re.I,
    )
    cleaned = _strip_emojis_and_urls(cleaned)
    return cleaned.strip(" -–—:•")


def _find_best_file(repo_dir: Path, names: tuple[str, ...]) -> Path | None:
    candidates: list[tuple[int, Path]] = []
    for p in repo_dir.rglob("*"):
        if not p.is_file():
            continue
        parts = p.relative_to(repo_dir).parts
        if any(seg in {"node_modules", ".git", "dist", "build", ".next"} for seg in parts):
            continue
        if p.name.lower() in names:
            candidates.append((len(parts), p))
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item[0], str(item[1])))
    return candidates[0][1]


def _extract_html_meta(repo_dir: Path) -> tuple[str, str]:
    """Extract <title> and meta description from index.html if meaningful."""
    idx = _find_best_file(repo_dir, ("index.html",))
    if not idx:
        return "", ""
    try:
        raw = sanitize_for_llm(idx.read_text(encoding="utf-8", errors="ignore")[:32768])
    except OSError:
        return "", ""
    title_m = re.search(r"<title>([^<]{2,120})</title>", raw, re.I)
    desc_m = re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']{8,240})["\']', raw, re.I)
    title = title_m.group(1).strip() if title_m else ""
    if title.lower() in {"vite + react + ts", "vite + react", "react app", "create next app", "document"}:
        title = ""
    desc = desc_m.group(1).strip() if desc_m else ""
    return title, desc


def _extract_readme_info(repo_dir: Path) -> tuple[str, list[str], list[str]]:
    """Extract sanitized title, prose paragraphs, and feature bullets from README.md."""
    readme_path = _find_best_file(repo_dir, ("readme.md", "readme.txt", "readme"))
    if not readme_path:
        return "", [], []

    try:
        raw = readme_path.read_text(encoding="utf-8", errors="ignore")[:65536]
    except OSError:
        return "", [], []

    cleaned = sanitize_for_llm(raw)
    title = ""
    paragraphs: list[str] = []
    bullets: list[str] = []
    buf: list[str] = []
    in_code_block = False

    def flush_buf() -> None:
        if buf:
            para = " ".join(buf).strip()
            para = re.sub(r"^>+\s*", "", para)
            para = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", para)
            para = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", para)
            para = re.sub(r"\*\*|__|[*`]+", "", para)
            para = re.sub(r"Live Demo[^:]*:\s*", "", para, flags=re.I)
            para = _strip_emojis_and_urls(para)
            para = para.strip(" >-|:")
            if len(para) >= 30 and not para.startswith("<") and not _BOILERPLATE_README_RE.search(para):
                paragraphs.append(para)
            buf.clear()

    for line in cleaned.splitlines():
        stripped = line.strip()
        if stripped.startswith("```"):
            in_code_block = not in_code_block
            flush_buf()
            continue
        if in_code_block:
            continue
        if stripped.startswith("# "):
            flush_buf()
            if not title:
                t = re.sub(r"[#*_`]+", "", stripped[2:]).strip()
                if not _BOILERPLATE_README_RE.search(t):
                    title = t
            continue
        if stripped.startswith("#"):
            flush_buf()
            continue
        if not stripped:
            flush_buf()
            continue
        if stripped.startswith(">"):
            stripped = stripped.lstrip("> ").strip()
            if not stripped:
                flush_buf()
                continue
        if stripped.startswith(("- ", "* ")) and len(stripped) > 6:
            flush_buf()
            b = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", stripped[2:])
            b = re.sub(r"\*\*|__|[*`]+", "", b)
            b = _strip_emojis_and_urls(b)
            if (
                len(b) >= 12
                and not b.lower().startswith(("npm ", "git ", "cd ", "http", "live demo"))
                and not _METADATA_BULLET_RE.search(b)
                and not _BOILERPLATE_README_RE.search(b)
            ):
                bullets.append(b)
            continue
        if stripped.startswith(("![", "[![", "<img", "<div", "<p", "<a ")) or stripped.lower().startswith("live demo"):
            continue
        buf.append(stripped)

    flush_buf()
    return title, paragraphs[:3], bullets[:6]


def _extract_package_info(repo_dir: Path) -> tuple[str, str, dict[str, str]]:
    pkg_path = _find_best_file(repo_dir, ("package.json",))
    if not pkg_path:
        return "", "", {}
    try:
        data = json.loads(pkg_path.read_text(encoding="utf-8", errors="ignore"))
    except (OSError, json.JSONDecodeError):
        return "", "", {}

    name = str(data.get("name") or "").strip()
    desc = sanitize_for_llm(str(data.get("description") or "").strip())
    deps: dict[str, str] = {}
    for key in ("dependencies", "devDependencies"):
        section = data.get(key)
        if isinstance(section, dict):
            for k, v in section.items():
                deps[str(k)] = str(v)
    return name, desc, deps


def _build_language_breakdown(
    repo_dir: Path | None,
    languages: list[str],
    frameworks: list[str],
) -> list[LanguageRole]:
    """Compute real per-language file counts, percentages, sample files, and project-specific roles."""
    ext_map = {
        ".ts": "TypeScript",
        ".tsx": "TypeScript",
        ".js": "JavaScript",
        ".jsx": "JavaScript",
        ".mjs": "JavaScript",
        ".cjs": "JavaScript",
        ".html": "HTML",
        ".htm": "HTML",
        ".css": "CSS",
        ".scss": "CSS",
        ".py": "Python",
        ".sql": "SQL",
    }
    skip_dirs = {".git", "node_modules", ".next", "dist", "build", ".venv", "__pycache__"}
    files_by_lang: dict[str, list[str]] = {}

    if repo_dir and repo_dir.exists():
        for p in repo_dir.rglob("*"):
            if not p.is_file():
                continue
            rel_parts = p.relative_to(repo_dir).parts
            if any(seg in skip_dirs for seg in rel_parts):
                continue
            lang = ext_map.get(p.suffix.lower())
            if not lang:
                continue
            files_by_lang.setdefault(lang, []).append(p.relative_to(repo_dir).as_posix())

    if not files_by_lang:
        for lang in languages:
            files_by_lang[lang] = []

    total_files = sum(len(v) for v in files_by_lang.values()) or 1
    is_react = any(fw in {"React", "Next.js"} for fw in frameworks)
    breakdown: list[LanguageRole] = []

    for lang, file_list in sorted(files_by_lang.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        file_list_sorted = sorted(file_list, key=lambda s: (s.count("/"), s))
        count = len(file_list_sorted)
        pct = max(1, round((count / total_files) * 100)) if count > 0 else 0

        # Infer project-specific role from actual folder names & file types
        folders = sorted(
            {
                Path(f).parts[0] if len(Path(f).parts) > 1 else ""
                for f in file_list_sorted
            }
            - {""}
        )
        subfolders = sorted(
            {
                Path(f).parts[1] if len(Path(f).parts) > 2 else Path(f).parts[0]
                for f in file_list_sorted
                if len(Path(f).parts) > 1
            }
        )
        area_hint = ", ".join(subfolders[:3] or folders[:3])

        if lang == "TypeScript":
            if is_react:
                role = (
                    f"Builds type-safe React components, pages, and client logic"
                    + (f" ({area_hint})." if area_hint else ".")
                )
            else:
                role = f"Implements type-safe application logic and modules" + (f" ({area_hint})." if area_hint else ".")
        elif lang == "JavaScript":
            if is_react:
                role = f"Powers interactive UI components, event handlers, and frontend helpers" + (f" ({area_hint})." if area_hint else ".")
            else:
                role = f"Drives core client-side logic, interactive controls, and browser rendering" + (f" ({area_hint})." if area_hint else ".")
        elif lang == "HTML":
            role = f"Defines the main screen structure, entry pages, and interactive DOM elements."
        elif lang == "CSS":
            role = f"Controls the visual theme, responsive layout, colors, and animations."
        elif lang == "Python":
            if any("api" in f or "backend" in f or "server" in f for f in file_list_sorted):
                role = f"Powers the backend API, data processing, and server-side logic" + (f" ({area_hint})." if area_hint else ".")
            else:
                role = f"Provides backend scripts, automation, or tooling" + (f" ({area_hint})." if area_hint else ".")
        elif lang == "SQL":
            if any("migration" in f or "supabase" in f for f in file_list_sorted):
                role = "Defines database tables, Supabase schema migrations, and Row Level Security policies."
            else:
                role = "Defines relational database schema, tables, and SQL queries."
        else:
            role = f"Supports {lang} source files in the project."

        breakdown.append(
            LanguageRole(
                language=lang,
                file_count=count,
                percentage=pct,
                role=role,
                sample_files=file_list_sorted[:3],
            )
        )

    return breakdown


def _summarize_function_action(fn_name: str) -> str:
    if fn_name.startswith("set") and len(fn_name) > 3 and fn_name[3].isupper():
        target = _humanize_identifier(fn_name[3:]).lower()
        return f"updates {target}"
    short = fn_name.split(".")[-1]
    return f"runs {_humanize_identifier(short).lower()}"


def _infer_project_purpose(
    project_name: str,
    modules: list[ModuleSummary],
    actions: list[str],
    tables: list[str],
    routes: list[str],
) -> str:
    """Synthesize a plain-English explanation of what the app does from code signals."""
    corpus = " ".join(
        [project_name, *(m.name for m in modules), *actions, *tables, *routes]
    ).lower()

    themes: list[str] = []
    if any(k in corpus for k in ("lesson", "course", "quiz", "problem", "study", "learn", "flashcard", "diagnosis", "practice", "student")):
        themes.append("an interactive learning and practice platform")
    elif any(k in corpus for k in ("note", "todo", "task", "board", "kanban", "journal")):
        themes.append("a personal productivity and note-taking workspace")
    elif any(k in corpus for k in ("cart", "product", "checkout", "order", "shop", "store")):
        themes.append("an online storefront and order management app")
    elif any(k in corpus for k in ("game", "play", "score", "leaderboard", "clash", "visual", "algorithm", "sort", "graph")):
        themes.append("an interactive visualization and challenge app")
    elif any(k in corpus for k in ("dashboard", "analytics", "report", "chart", "admin")):
        themes.append("an interactive web dashboard and management tool")
    else:
        themes.append("an interactive web application")

    role = themes[0]
    mod_names = [m.name for m in modules[:4] if m.name.lower() not in _NOISY_MOD_NAMES]
    clean_actions = [_format_action_label(a) for a in actions if _format_action_label(a)]
    action_str = ", ".join(clean_actions[:4])

    sentence1 = f"{project_name} is {role}."
    if mod_names and action_str:
        sentence2 = (
            f"It brings together {', '.join(mod_names)} and includes interactive controls for {action_str}."
        )
    elif mod_names:
        sentence2 = f"It organizes the user experience around {', '.join(mod_names)}."
    elif action_str:
        sentence2 = f"Its interface provides interactive controls including {action_str}."
    else:
        sentence2 = "Its interface provides interactive controls directly in the browser."

    if tables:
        sentence3 = f"User data is persisted and queried in database table(s): {', '.join(tables)}."
    else:
        sentence3 = "All interactions run live in browser state without requiring an external database."

    return f"{sentence1} {sentence2} {sentence3}"


def build_project_brief(
    repo_dir: Path | None,
    repo_url: str,
    languages: list[str],
    frameworks: list[str],
    graph_result: Any | None,
    findings: list[Any] | None = None,
    pulse_verified: int = 0,
    pulse_traced: int = 0,
) -> ProjectBrief:
    """Analyze repository docs, metadata, and parsed graph to explain the project clearly."""
    repo_slug = repo_url.rstrip("/").split("/")[-1].removesuffix(".git") or "This Project"
    readme_title, readme_paras, readme_bullets = (
        _extract_readme_info(repo_dir) if repo_dir and repo_dir.exists() else ("", [], [])
    )
    html_title, html_desc = (
        _extract_html_meta(repo_dir) if repo_dir and repo_dir.exists() else ("", "")
    )
    pkg_name, pkg_desc, deps = (
        _extract_package_info(repo_dir) if repo_dir and repo_dir.exists() else ("", "", {})
    )

    project_name = _strip_emojis_and_urls(
        readme_title
        or html_title
        or (
            _humanize_identifier(pkg_name)
            if pkg_name and pkg_name.lower() not in {"frontend", "web", "app", "client", "vite-react-typescript-starter"}
            else repo_slug
        )
    ) or repo_slug

    nodes = list(getattr(graph_result, "nodes", []) or [])
    features = list(getattr(graph_result, "features", []) or [])

    route_nodes = [n for n in nodes if n.get("node_type") in {"route", "api_route"}]
    route_labels = [str(n.get("label", "")) for n in route_nodes if n.get("label")]
    component_nodes = [n for n in nodes if n.get("node_type") == "component"]
    table_nodes = [n for n in nodes if n.get("node_type") == "table"]
    table_names = sorted({str(t.get("label", "")) for t in table_nodes if t.get("label")})

    by_component: dict[str, list[Any]] = {}
    for feat in features:
        comp = getattr(feat, "component_name", "") or "App"
        by_component.setdefault(comp, []).append(feat)

    page_components = [
        n
        for n in component_nodes
        if re.search(r"(Page|View|Screen|Dashboard|Home|Login|Admin|Lesson|Course|Editor|Quiz|Arena)$", str(n.get("label", "")))
    ]
    if not page_components:
        page_components = component_nodes[:6]

    pages_and_modules: list[ModuleSummary] = []
    seen_mods: set[str] = set()
    for comp_node in page_components:
        comp_name = str(comp_node.get("label", ""))
        if not comp_name or comp_name in seen_mods or comp_name.lower() in _NOISY_MOD_NAMES:
            continue
        seen_mods.add(comp_name)
        comp_feats = by_component.get(comp_name, [])
        traced_feats = [f for f in comp_feats if getattr(f, "evidence_label", "") != "Guess"]
        sample_pool = traced_feats or comp_feats

        actions: list[str] = []
        for f in sample_pool:
            lbl = _format_action_label(getattr(f, "ui_label", ""))
            if _is_meaningful_label(lbl) and lbl not in actions:
                actions.append(lbl)
            if len(actions) >= 4:
                break

        tables_in_mod = sorted(
            {t.get("table", "") for f in comp_feats for t in (getattr(f, "tables_touched", []) or []) if t.get("table")}
        )
        fn_names = [
            fn.get("name", "")
            for f in traced_feats
            for fn in (getattr(f, "functions_called", []) or [])
            if fn.get("name")
        ]
        human_name = _humanize_identifier(comp_name)
        if tables_in_mod:
            role = (
                f"Manages {human_name} workflows with {len(comp_feats)} interactive control(s) "
                f"connected to {', '.join(tables_in_mod)}."
            )
        elif fn_names:
            top_effects = []
            for fn in fn_names[:3]:
                eff = _summarize_function_action(fn)
                if eff not in top_effects:
                    top_effects.append(eff)
            role = f"Powers the {human_name} view ({', '.join(top_effects)})."
        elif comp_feats:
            role = f"Provides the {human_name} interface with {len(comp_feats)} interactive control(s)."
        else:
            role = f"Renders the {human_name} view."

        pages_and_modules.append(
            ModuleSummary(
                name=human_name,
                file_path=str(comp_node.get("file_path", "")),
                role=role,
                sample_actions=actions,
            )
        )
        if len(pages_and_modules) >= 6:
            break

    # Fallback for Vanilla JS/HTML or multi-file repos where React component nodes are sparse:
    # discover key source modules directly from traced files and directory structure.
    if len(pages_and_modules) < 3 and repo_dir and repo_dir.exists():
        by_file: dict[str, list[Any]] = {}
        for feat in features:
            fp = str(getattr(feat, "file_path", "") or "")
            if fp:
                by_file.setdefault(fp, []).append(feat)

        candidate_files: list[tuple[int, str]] = []
        for p in repo_dir.rglob("*"):
            if not p.is_file():
                continue
            rel_parts = p.relative_to(repo_dir).parts
            if any(seg in {"node_modules", ".git", "dist", "build", ".next", "__pycache__", ".venv", "tests", "test"} for seg in rel_parts):
                continue
            if p.suffix.lower() not in {".ts", ".tsx", ".js", ".jsx", ".html"}:
                continue
            rel_str = p.relative_to(repo_dir).as_posix()
            stem = p.stem.lower()
            if stem in {"vite.config", "tailwind.config", "postcss.config", "eslint.config", "jest.config"}:
                continue
            score = len(by_file.get(rel_str, [])) * 10 + (5 if p.suffix.lower() == ".html" else 0) + (3 if len(rel_parts) <= 3 else 0)
            candidate_files.append((score, rel_str))

        candidate_files.sort(key=lambda item: (-item[0], item[1]))
        seen_paths = {m.file_path for m in pages_and_modules}
        for _, rel_str in candidate_files:
            if rel_str in seen_paths:
                continue
            p_obj = Path(rel_str)
            human_name = _humanize_identifier(p_obj.stem if p_obj.stem.lower() != "index" else (p_obj.parent.name or "Main Screen")).title()
            if human_name.lower() in seen_mods:
                continue
            seen_mods.add(human_name.lower())
            seen_paths.add(rel_str)
            file_feats = by_file.get(rel_str, [])
            actions = []
            for f in file_feats:
                lbl = _format_action_label(getattr(f, "ui_label", ""))
                if _is_meaningful_label(lbl) and lbl not in actions:
                    actions.append(lbl)
                if len(actions) >= 4:
                    break
            if p_obj.suffix.lower() == ".html":
                role = f"Defines the main {human_name} screen markup and {len(file_feats)} interactive UI element(s)."
            elif file_feats:
                role = f"Implements {human_name} logic with {len(file_feats)} event handler(s)."
            else:
                role = f"Core {human_name} source module."
            pages_and_modules.append(
                ModuleSummary(
                    name=human_name,
                    file_path=rel_str,
                    role=role,
                    sample_actions=actions,
                )
            )
            if len(pages_and_modules) >= 6:
                break

    meaningful_actions: list[str] = []
    for f in sorted(features, key=lambda x: 0 if getattr(x, "evidence_label", "") != "Guess" else 1):
        lbl = _clean_ui_label(getattr(f, "ui_label", ""))
        if _is_meaningful_label(lbl) and lbl not in meaningful_actions:
            meaningful_actions.append(lbl)
        if len(meaningful_actions) >= 8:
            break

    key_capabilities: list[str] = list(readme_bullets[:5])
    if len(key_capabilities) < 5:
        seen_cap: set[str] = set()
        for f in sorted(features, key=lambda x: 0 if getattr(x, "evidence_label", "") != "Guess" else 1):
            lbl = _clean_ui_label(getattr(f, "ui_label", ""))
            if not _is_meaningful_label(lbl) or lbl in seen_cap:
                continue
            seen_cap.add(lbl)
            comp_human = _humanize_identifier(getattr(f, "component_name", "") or "App")
            tables_f = getattr(f, "tables_touched", []) or []
            fns_f = getattr(f, "functions_called", []) or []
            if tables_f:
                cap = f'{lbl} ({comp_human}): {tables_f[0].get("operation", "access")}s the "{tables_f[0].get("table", "")}" table.'
            elif fns_f:
                cap = f'{lbl} ({comp_human}): {_summarize_function_action(fns_f[0].get("name", ""))}.'
            else:
                cap = f'{lbl} interaction in {comp_human}.'
            key_capabilities.append(cap)
            if len(key_capabilities) >= 6:
                break

    tech_highlights: list[TechHighlight] = []
    seen_tech: set[str] = set()
    for fw in frameworks:
        if fw in seen_tech:
            continue
        seen_tech.add(fw)
        if fw == "React":
            purpose = "Builds the interactive component UI and client state."
        elif fw == "Next.js":
            purpose = "Powers React pages, routing, and API endpoints."
        elif fw == "Vite":
            purpose = "Bundles and serves the frontend."
        elif fw == "Supabase":
            purpose = (
                f"Stores and queries data across {', '.join(table_names)}."
                if table_names
                else "Provides backend database and authentication."
            )
        elif fw == "Tailwind CSS":
            purpose = "Styles the responsive layout and UI components."
        else:
            purpose = f"Core {fw} layer detected in the project."
        tech_highlights.append(TechHighlight(name=fw, purpose=purpose))

    for pkg, role in _PACKAGE_ROLES.items():
        if pkg in deps and pkg not in seen_tech:
            if (pkg == "tailwindcss" and "Tailwind CSS" in seen_tech) or (
                pkg.startswith("@supabase") and "Supabase" in seen_tech
            ):
                continue
            seen_tech.add(pkg)
            tech_highlights.append(TechHighlight(name=pkg, purpose=role))
        if len(tech_highlights) >= 7:
            break

    # Detect native browser/platform APIs & languages when package.json deps are minimal
    if len(tech_highlights) < 5 and repo_dir and repo_dir.exists():
        sample_code = ""
        scanned = 0
        for p in repo_dir.rglob("*"):
            if scanned >= 25:
                break
            if not p.is_file() or p.suffix.lower() not in {".js", ".ts", ".jsx", ".tsx", ".html"}:
                continue
            if any(seg in {"node_modules", ".git", "dist", "build", ".next"} for seg in p.relative_to(repo_dir).parts):
                continue
            try:
                sample_code += "\n" + p.read_text(encoding="utf-8", errors="ignore")[:8192]
                scanned += 1
            except OSError:
                pass

        browser_signals = [
            ("HTML5 Canvas 2D", r"getContext\s*\(\s*['\"]2d['\"]\s*\)|<canvas", "Renders real-time 2D graphics, animations, and interactive visuals in the browser."),
            ("Web Audio API", r"AudioContext|webkitAudioContext", "Synthesizes and plays real-time sound effects and audio feedback."),
            ("LocalStorage Persistence", r"localStorage\.(?:getItem|setItem)", "Saves user preferences, progress, or scores locally in the browser."),
            ("REST / Fetch API", r"\bfetch\s*\(", "Communicates asynchronously with backend or external HTTP APIs."),
        ]
        for label, pattern, purpose in browser_signals:
            if label not in seen_tech and re.search(pattern, sample_code):
                seen_tech.add(label)
                tech_highlights.append(TechHighlight(name=label, purpose=purpose))
            if len(tech_highlights) >= 6:
                break

        lang_roles = {
            "TypeScript": "Adds static typing across UI components and business logic.",
            "JavaScript": "Drives interactive client-side logic, event handlers, and game/app state.",
            "HTML": "Structures the application screens, layout, and interactive controls.",
            "CSS": "Styles the visual theme, layout, and responsive animations.",
            "Python": "Provides backend scripts, tooling, or server-side API logic.",
            "SQL": "Defines relational database schema, tables, and migrations.",
        }
        for lang in languages:
            if lang in lang_roles and lang not in seen_tech and len(tech_highlights) < 6:
                seen_tech.add(lang)
                tech_highlights.append(TechHighlight(name=lang, purpose=lang_roles[lang]))

    # Tagline (short 1-line) vs What It Does (rich non-repetitive explanation)
    inferred_overview = _infer_project_purpose(
        project_name=project_name,
        modules=pages_and_modules,
        actions=meaningful_actions,
        tables=table_names,
        routes=route_labels,
    )

    if pkg_desc:
        tagline = pkg_desc
    elif html_desc:
        tagline = html_desc
    elif readme_paras:
        first_sent = readme_paras[0].split(".")[0].strip()
        tagline = (first_sent[:157] + "...") if len(first_sent) > 160 else f"{first_sent}."
    else:
        tagline = inferred_overview.split(".")[0].strip() + "."

    what_parts: list[str] = []
    if readme_paras:
        # Avoid repeating tagline verbatim if tagline came from first sentence of readme_paras[0]
        rest_readme = " ".join(readme_paras[:2])
        if rest_readme.startswith(tagline.rstrip(".")):
            remainder = rest_readme[len(tagline.rstrip(".")) :].lstrip(" .")
            if remainder:
                what_parts.append(remainder)
        else:
            what_parts.append(rest_readme)
    elif html_desc and html_desc != tagline:
        what_parts.append(html_desc)

    what_parts.append(inferred_overview)
    if key_capabilities and not readme_paras:
        what_parts.append("Key user actions include: " + "; ".join(key_capabilities[:3]) + ".")

    what_it_does = "\n\n".join(p.strip() for p in what_parts if p.strip())

    # Natural, readable architecture walkthrough
    is_react_app = any(fw in {"React", "Next.js"} for fw in frameworks)
    ui_unit = "components" if is_react_app and component_nodes else "modules"
    ui_count = len(component_nodes) if (is_react_app and component_nodes) else max(len(pages_and_modules), 1)
    how_parts = [
        f"User Interface: {ui_count} {ui_unit} across {len(route_nodes) or 1} route(s) handle screen rendering and user input.",
        f"Action & Logic Flow: CodeNadi traced {pulse_traced} of {len(features)} UI handlers directly to functions, navigation, or state updates in source files.",
    ]
    if table_names:
        how_parts.append(
            f"Data Persistence: Traced actions read and write live records in Supabase table(s): {', '.join(table_names)}."
        )
    elif is_react_app:
        how_parts.append(
            "State & Execution: User actions run client-side in React state with immediate feedback in the browser."
        )
    else:
        how_parts.append(
            "State & Execution: User actions run client-side in JavaScript browser state with immediate visual feedback."
        )
    how_it_works = "\n".join(how_parts)

    # Conversational, persuasive Hackathon Pitch (NOT a tech stack list)
    module_names = [m.name for m in pages_and_modules[:4]]
    clean_tagline = tagline.strip()
    if clean_tagline.lower().startswith(project_name.lower()):
        clean_tagline = clean_tagline[len(project_name) :].lstrip(" -–—:")
    if clean_tagline:
        if not clean_tagline.endswith((".", "!", "?")):
            clean_tagline += "."
        hook_line = f"Hi everyone, we built {project_name}: {clean_tagline}"
    else:
        hook_line = f"Hi everyone! We built {project_name}."

    if readme_paras:
        solution_line = readme_paras[0]
    elif module_names and meaningful_actions:
        solution_line = (
            f"Instead of juggling disconnected tools, {project_name} brings {', '.join(module_names[:3])} together so users can "
            f"{', '.join(a.lower() for a in meaningful_actions[:3])} in one smooth flow."
        )
    else:
        solution_line = inferred_overview

    clean_pitch_actions = [_format_action_label(a) for a in meaningful_actions if _format_action_label(a)]
    if table_names:
        arch_line = (
            f"Every interaction is wired end-to-end from the UI to {', '.join(table_names)} in Supabase"
            + (f" across {len(pages_and_modules)} core screens." if pages_and_modules else ".")
        )
    else:
        screen_count = len(pages_and_modules) or len(component_nodes) or 1
        screen_word = "module" if not is_react_app else "screen"
        arch_line = (
            f"Everything runs responsively in the browser across {screen_count} core {screen_word}{'s' if screen_count != 1 else ''}"
            + (f", featuring {clean_pitch_actions[0]} and {clean_pitch_actions[1]}." if len(clean_pitch_actions) >= 2 else ".")
        )

    findings_count = len(findings or [])
    if pulse_verified > 0:
        proof_line = (
            f"We verified {pulse_verified} live flow(s) in Playwright and traced {pulse_traced} code paths"
            + (f" ({findings_count} security note(s) reviewed)." if findings_count else " with zero security flags.")
        )
    else:
        proof_line = (
            f"We mapped {pulse_traced} interactive code paths across the codebase so every core workflow is traceable and ready to demo."
        )

    pitch_sections = PitchSections(
        hook=hook_line,
        solution=solution_line,
        architecture=arch_line,
        proof=proof_line,
    )
    full_pitch = f"{hook_line}\n\n{solution_line}\n\n{arch_line}\n\n{proof_line}"

    language_breakdown = _build_language_breakdown(repo_dir, languages, frameworks)

    return ProjectBrief(
        project_name=project_name,
        tagline=tagline,
        what_it_does=what_it_does,
        how_it_works=how_it_works,
        pages_and_modules=pages_and_modules,
        tech_highlights=tech_highlights,
        language_breakdown=language_breakdown,
        key_capabilities=key_capabilities,
        pitch_sections=pitch_sections,
        full_pitch=full_pitch,
    )
