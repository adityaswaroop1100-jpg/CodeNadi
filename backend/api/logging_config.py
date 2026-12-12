"""Structured JSON logging with automatic secret sanitization."""

import json
import logging
from datetime import datetime, timezone

from backend.explain.sanitizer import sanitize_for_llm


class JsonSanitizingFormatter(logging.Formatter):
    """Format log records as single-line JSON with secret patterns redacted."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": sanitize_for_llm(record.getMessage()),
        }
        if record.exc_info:
            payload["exception"] = sanitize_for_llm(self.formatException(record.exc_info))
        return json.dumps(payload)


def configure_logging(level: int = logging.INFO) -> logging.Logger:
    """Configure structured JSON logging for CodeNadi."""
    logger = logging.getLogger("codenadi")
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonSanitizingFormatter())
        logger.addHandler(handler)
    logger.setLevel(level)
    return logger
