"""Vercel Python Serverless entrypoint for the CodeNadi FastAPI backend."""

from backend.api.db import init_db
from backend.api.main import app

# Ensure SQLite/Postgres schema is initialized on serverless cold start
init_db()

__all__ = ["app"]
