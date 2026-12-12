"""Static SQL migration checker for Supabase Row Level Security (RLS)."""

import os
import re
from pathlib import Path

from backend.extras.secrets_scan import SecurityFinding

_SKIP_DIRS = {".git", "node_modules", ".next", "dist", "build", ".venv", "__pycache__"}

_CREATE_TABLE_RE = re.compile(
    r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:(?:\"?[A-Za-z_][A-Za-z0-9_]*\"?)\.)?\"?([A-Za-z_][A-Za-z0-9_]*)\"?",
    re.IGNORECASE,
)
_ENABLE_RLS_RE = re.compile(
    r"ALTER\s+TABLE\s+(?:ONLY\s+)?(?:(?:\"?[A-Za-z_][A-Za-z0-9_]*\"?)\.)?\"?([A-Za-z_][A-Za-z0-9_]*)\"?\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY",
    re.IGNORECASE,
)


def check_sql_migrations_rls(repo_dir: Path) -> list[SecurityFinding]:
    """
    Inspect .sql migration files for tables missing ENABLE ROW LEVEL SECURITY.
    Reports 'Unknown' if no SQL migration files exist.
    """
    sql_files: list[Path] = []
    for root, dirs, files in os.walk(repo_dir):
        dirs[:] = [d for d in dirs if d not in _SKIP_DIRS]
        for fname in sorted(files):
            if fname.lower().endswith(".sql"):
                sql_files.append(Path(root) / fname)

    if not sql_files:
        return [
            SecurityFinding(
                finding_type="rls_unknown",
                severity="info",
                file_path=None,
                line_number=None,
                evidence_label="Unknown",
                masked_preview=None,
                fix_prompt=(
                    "Export or add your Supabase SQL migrations to supabase/migrations/ so CodeNadi "
                    "can verify Row Level Security (RLS) policies on your tables."
                ),
                description="Unknown: No SQL migration files were found in the repository to verify Row Level Security.",
            )
        ]

    created_tables: dict[str, tuple[str, int]] = {}
    rls_enabled_tables: set[str] = set()

    for sql_path in sql_files:
        rel_path = sql_path.relative_to(repo_dir).as_posix()
        content = sql_path.read_text(encoding="utf-8", errors="ignore")
        lines = content.splitlines()

        for idx, line in enumerate(lines, start=1):
            for match in _CREATE_TABLE_RE.finditer(line):
                tbl = match.group(1).lower()
                if tbl not in created_tables:
                    created_tables[tbl] = (rel_path, idx)

        for match in _ENABLE_RLS_RE.finditer(content):
            rls_enabled_tables.add(match.group(1).lower())

    findings: list[SecurityFinding] = []
    for tbl, (rel_path, line_num) in created_tables.items():
        if tbl not in rls_enabled_tables:
            findings.append(
                SecurityFinding(
                    finding_type="missing_rls",
                    severity="high",
                    file_path=rel_path,
                    line_number=line_num,
                    evidence_label="Found in code",
                    masked_preview=tbl,
                    fix_prompt=(
                        f"Enable Row Level Security on table '{tbl}' in {rel_path}:{line_num} by adding:\n"
                        f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY;\n"
                        f"and define least-privilege CREATE POLICY rules for authenticated users."
                    ),
                    description=f"Table '{tbl}' created at {rel_path}:{line_num} does not enable Row Level Security.",
                )
            )

    return findings
