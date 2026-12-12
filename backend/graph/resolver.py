"""Cross-file import/export symbol resolver for JS/TS/TSX repositories."""

from pathlib import PurePosixPath

from backend.parser.models import ParsedFile

_FILE_CANDIDATES = (
    "",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    "/index.ts",
    "/index.tsx",
    "/index.js",
    "/index.jsx",
)


def resolve_module_path(
    from_file: str,
    import_source: str,
    parsed_files: dict[str, ParsedFile],
) -> str | None:
    """Resolve a relative or @/ alias import path to a parsed file path."""
    if import_source.startswith("."):
        base_dir = PurePosixPath(from_file).parent
        raw_target = base_dir.joinpath(import_source)
        # Normalize .. and . segments
        parts: list[str] = []
        for part in raw_target.parts:
            if part in {"", "."}:
                continue
            if part == "..":
                if parts:
                    parts.pop()
            else:
                parts.append(part)
        normalized = "/".join(parts)
    elif import_source.startswith("@/"):
        sub = import_source[2:]
        # Try both repo root and src/
        for prefix in ("src/", ""):
            candidate = _match_file(prefix + sub, parsed_files)
            if candidate is not None:
                return candidate
        return None
    else:
        # External package (e.g. 'react', '@supabase/supabase-js')
        return None

    return _match_file(normalized, parsed_files)


def _match_file(base_path: str, parsed_files: dict[str, ParsedFile]) -> str | None:
    for suffix in _FILE_CANDIDATES:
        candidate = f"{base_path}{suffix}"
        if candidate in parsed_files:
            return candidate
    return None


def resolve_symbol(
    from_file: str,
    symbol_expr: str,
    parsed_files: dict[str, ParsedFile],
    _visited: set[tuple[str, str]] | None = None,
) -> tuple[str, str] | None:
    """
    Resolve a called symbol (e.g. 'saveNote' or 'notesApi.create') from from_file
    to (target_file_path, target_function_name). Returns None if unresolvable.
    """
    if _visited is None:
        _visited = set()
    if (from_file, symbol_expr) in _visited:
        return None
    _visited.add((from_file, symbol_expr))

    pf = parsed_files.get(from_file)
    if pf is None:
        return None

    # 1. Local function in the same file
    if symbol_expr in pf.functions:
        return (from_file, symbol_expr)

    # 2. Direct imported symbol or namespace.member
    head, _, member = symbol_expr.partition(".")
    for imp in pf.imports:
        if imp.local_name != head:
            continue
        target_file = resolve_module_path(from_file, imp.source, parsed_files)
        if target_file is None:
            return None

        desired_export = member if (imp.is_namespace and member) else imp.imported_name
        return _resolve_export(target_file, desired_export, parsed_files, _visited)

    return None


def _resolve_export(
    file_path: str,
    exported_name: str,
    parsed_files: dict[str, ParsedFile],
    visited: set[tuple[str, str]],
) -> tuple[str, str] | None:
    pf = parsed_files.get(file_path)
    if pf is None:
        return None

    for exp in pf.exports:
        if exp.exported_name == exported_name or (exported_name == "default" and exp.is_default):
            if exp.source_reexport:
                re_file = resolve_module_path(file_path, exp.source_reexport, parsed_files)
                if re_file is None:
                    return None
                return _resolve_export(re_file, exp.local_name, parsed_files, visited)
            if exp.local_name in pf.functions:
                return (file_path, exp.local_name)
            # Follow if local_name was itself imported
            return resolve_symbol(file_path, exp.local_name, parsed_files, visited)

    # Fallback: if exported_name matches a function directly in target file
    if exported_name in pf.functions:
        return (file_path, exported_name)

    return None
