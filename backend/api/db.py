"""Database initialization and connection helpers (SQLite for dev, PostgreSQL for prod)."""

import sqlite3
from pathlib import Path
from typing import Any, Iterator

from backend.api.config import get_settings

SQLITE_SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    github_id TEXT UNIQUE,
    username TEXT NOT NULL,
    settings_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    repo_url TEXT NOT NULL,
    live_url TEXT,
    ownership_confirmed INTEGER NOT NULL DEFAULT 0,
    verification_status TEXT NOT NULL DEFAULT 'unverified',
    verification_token TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS scans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT,
    pulse_verified INTEGER NOT NULL DEFAULT 0,
    pulse_traced INTEGER NOT NULL DEFAULT 0,
    pulse_viva INTEGER NOT NULL DEFAULT 0,
    detected_languages_json TEXT NOT NULL DEFAULT '[]',
    detected_frameworks_json TEXT NOT NULL DEFAULT '[]',
    commit_sha TEXT,
    error_message TEXT
);

CREATE TABLE IF NOT EXISTS graph_nodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    node_key TEXT NOT NULL,
    node_type TEXT NOT NULL,
    label TEXT NOT NULL,
    file_path TEXT,
    line_number INTEGER,
    evidence_label TEXT NOT NULL DEFAULT 'Found in code',
    metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS graph_edges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    source_key TEXT NOT NULL,
    target_key TEXT NOT NULL,
    edge_type TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS findings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    finding_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    file_path TEXT,
    line_number INTEGER,
    evidence_label TEXT NOT NULL DEFAULT 'Found in code',
    masked_preview TEXT,
    fix_prompt TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS test_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    flow_name TEXT NOT NULL,
    result TEXT NOT NULL,
    screenshot_path TEXT,
    error_message TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS viva_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    questions_json TEXT NOT NULL DEFAULT '[]',
    answers_json TEXT NOT NULL DEFAULT '[]',
    feedback_json TEXT NOT NULL DEFAULT '[]',
    score_correct INTEGER NOT NULL DEFAULT 0,
    score_total INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS proof_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proof_id TEXT NOT NULL UNIQUE,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_public INTEGER NOT NULL DEFAULT 1,
    snapshot_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
"""

POSTGRES_SCHEMA_STATEMENTS = [
    """
    CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        github_id TEXT UNIQUE,
        username TEXT NOT NULL,
        settings_json TEXT NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS projects (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        repo_url TEXT NOT NULL,
        live_url TEXT,
        ownership_confirmed INTEGER NOT NULL DEFAULT 0,
        verification_status TEXT NOT NULL DEFAULT 'unverified',
        verification_token TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS scans (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'pending',
        started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        finished_at TIMESTAMPTZ,
        pulse_verified INTEGER NOT NULL DEFAULT 0,
        pulse_traced INTEGER NOT NULL DEFAULT 0,
        pulse_viva INTEGER NOT NULL DEFAULT 0,
        detected_languages_json TEXT NOT NULL DEFAULT '[]',
        detected_frameworks_json TEXT NOT NULL DEFAULT '[]',
        commit_sha TEXT,
        error_message TEXT
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS graph_nodes (
        id SERIAL PRIMARY KEY,
        scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
        node_key TEXT NOT NULL,
        node_type TEXT NOT NULL,
        label TEXT NOT NULL,
        file_path TEXT,
        line_number INTEGER,
        evidence_label TEXT NOT NULL DEFAULT 'Found in code',
        metadata_json TEXT NOT NULL DEFAULT '{}'
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS graph_edges (
        id SERIAL PRIMARY KEY,
        scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
        source_key TEXT NOT NULL,
        target_key TEXT NOT NULL,
        edge_type TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}'
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS findings (
        id SERIAL PRIMARY KEY,
        scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
        finding_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        file_path TEXT,
        line_number INTEGER,
        evidence_label TEXT NOT NULL DEFAULT 'Found in code',
        masked_preview TEXT,
        fix_prompt TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}'
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS test_runs (
        id SERIAL PRIMARY KEY,
        scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
        flow_name TEXT NOT NULL,
        result TEXT NOT NULL,
        screenshot_path TEXT,
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS viva_sessions (
        id SERIAL PRIMARY KEY,
        scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
        questions_json TEXT NOT NULL DEFAULT '[]',
        answers_json TEXT NOT NULL DEFAULT '[]',
        feedback_json TEXT NOT NULL DEFAULT '[]',
        score_correct INTEGER NOT NULL DEFAULT 0,
        score_total INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS proof_cards (
        id SERIAL PRIMARY KEY,
        proof_id TEXT NOT NULL UNIQUE,
        scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        is_public INTEGER NOT NULL DEFAULT 1,
        snapshot_json TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
]


class _PgCursorWrapper:
    """Adapter giving psycopg cursors SQLite-compatible `?` placeholders and `lastrowid`."""

    def __init__(self, cur: Any) -> None:
        self._cur = cur
        self.lastrowid: int | None = None

    def execute(self, sql: str, params: tuple | list = ()) -> "_PgCursorWrapper":
        pg_sql = sql.replace("?", "%s").replace("datetime('now')", "now()")
        is_insert = pg_sql.lstrip().upper().startswith("INSERT ")
        if is_insert and "RETURNING" not in pg_sql.upper():
            pg_sql = pg_sql.rstrip().rstrip(";") + " RETURNING id"
            self._cur.execute(pg_sql, params)
            row = self._cur.fetchone()
            self.lastrowid = row["id"] if row else None
        else:
            self._cur.execute(pg_sql, params)
        return self

    def fetchone(self) -> Any:
        return self._cur.fetchone()

    def fetchall(self) -> list[Any]:
        return self._cur.fetchall()


class _PgConnectionWrapper:
    """Adapter giving psycopg connections SQLite-compatible `.cursor()` and `.execute()`."""

    def __init__(self, conn: Any) -> None:
        self._conn = conn

    def cursor(self) -> _PgCursorWrapper:
        return _PgCursorWrapper(self._conn.cursor())

    def execute(self, sql: str, params: tuple | list = ()) -> _PgCursorWrapper:
        cur = self.cursor()
        cur.execute(sql, params)
        return cur

    def commit(self) -> None:
        self._conn.commit()

    def close(self) -> None:
        self._conn.close()


def _sqlite_path_from_url(database_url: str) -> str:
    if database_url.startswith("sqlite:///"):
        return database_url[len("sqlite:///"):]
    if database_url.startswith("sqlite://"):
        return database_url[len("sqlite://"):]
    raise ValueError(f"Unsupported SQLite URL: {database_url}")


def get_connection(database_url: str | None = None) -> Any:
    """Open a SQLite or PostgreSQL connection based on database_url."""
    url = database_url or get_settings().database_url
    if url.startswith("postgresql://") or url.startswith("postgres://"):
        import psycopg
        from psycopg.rows import dict_row

        conn = psycopg.connect(url, row_factory=dict_row)
        return _PgConnectionWrapper(conn)

    db_path = _sqlite_path_from_url(url)
    if db_path != ":memory:":
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(database_url: str | None = None) -> None:
    """Create all CodeNadi tables in SQLite or PostgreSQL."""
    url = database_url or get_settings().database_url
    conn = get_connection(url)
    try:
        if url.startswith("postgresql://") or url.startswith("postgres://"):
            for stmt in POSTGRES_SCHEMA_STATEMENTS:
                conn.execute(stmt)
            conn.execute("ALTER TABLE scans ADD COLUMN IF NOT EXISTS commit_sha TEXT")
            conn.commit()
        else:
            conn.executescript(SQLITE_SCHEMA_SQL)
            # Migrate older dev SQLite DBs if verification_token or commit_sha columns are missing
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(projects)").fetchall()}
            if "verification_token" not in cols:
                conn.execute("ALTER TABLE projects ADD COLUMN verification_token TEXT")
            scan_cols = {r["name"] for r in conn.execute("PRAGMA table_info(scans)").fetchall()}
            if "commit_sha" not in scan_cols:
                conn.execute("ALTER TABLE scans ADD COLUMN commit_sha TEXT")
            conn.commit()
    finally:
        conn.close()


def db_session() -> Iterator[Any]:
    """FastAPI dependency yielding a DB connection."""
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()
