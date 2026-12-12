"""Secret masking and sanitization before any LLM call or storage."""

import re

_SECRET_PATTERNS = [
    (re.compile(r"gh[pousr]_[A-Za-z0-9_]{12,}"), "[REDACTED_GITHUB_TOKEN]"),
    (re.compile(r"sk_(?:live|test)_[A-Za-z0-9]{10,}"), "[REDACTED_STRIPE_KEY]"),
    (re.compile(r"AIza[0-9A-Za-z\-_]{20,}"), "[REDACTED_GOOGLE_KEY]"),
    (re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"), "[REDACTED_JWT]"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]{12,}"), r"\1[REDACTED_TOKEN]"),
    (re.compile(r"(?i)(password|secret|api_key|anon_key|service_role)\s*[:=]\s*['\"]?[^\s'\"]{6,}"), r"\1=[REDACTED]"),
]


def mask_secret_preview(value: str) -> str:
    """Return a safe masked preview (e.g. 'ghp_****uv') — never store full secrets."""
    s = value.strip()
    if len(s) <= 8:
        return "****"
    return f"{s[:4]}****{s[-2:]}"


def sanitize_for_llm(text: str) -> str:
    """Strip any potential secrets/tokens/passwords before sending text to an LLM."""
    cleaned = text
    for pattern, replacement in _SECRET_PATTERNS:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned
