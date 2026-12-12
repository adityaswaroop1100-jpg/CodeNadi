"""Conservative delete and payment action guard for Playwright live tests."""

import re

_DESTRUCTIVE_KEYWORDS = re.compile(
    r"\b(delete|remove|destroy|drop|purge|erase|wipe|trash|clear\s+all|cancel\s+account)\b",
    re.IGNORECASE,
)
_PAYMENT_KEYWORDS = re.compile(
    r"\b(pay|payment|checkout|purchase|buy|subscribe|billing|charge|invoice|stripe|razorpay|paypal|refund)\b",
    re.IGNORECASE,
)


def check_not_tested_by_design(feature: dict) -> tuple[bool, str | None]:
    """
    Return (should_skip, reason) if a feature is a delete or payment action,
    or if its side effects are destructive/financial. When unsure, skip conservatively.
    """
    ui_label = feature.get("ui_label") or ""
    description = feature.get("description") or ""
    tables = feature.get("tables_touched") or []
    apis = feature.get("api_routes") or []
    funcs = feature.get("functions_called") or []

    # 1. Explicit Supabase .delete() or HTTP DELETE
    for t in tables:
        if (t.get("operation") or "").lower() == "delete":
            return True, f"Delete operation on table '{t.get('table')}' — not tested by design."

    for a in apis:
        if (a.get("method") or "").upper() == "DELETE":
            return True, f"HTTP DELETE request to '{a.get('path')}' — not tested by design."
        if _PAYMENT_KEYWORDS.search(a.get("path") or "") or _DESTRUCTIVE_KEYWORDS.search(a.get("path") or ""):
            return True, f"Potentially destructive or payment API route '{a.get('path')}' — not tested by design."

    # 2. Label, function name, or description matches delete/payment keywords
    for text in [ui_label, description] + [f.get("name", "") for f in funcs]:
        if _DESTRUCTIVE_KEYWORDS.search(text):
            return True, f"Delete/destructive action ('{ui_label}') — not tested by design."
        if _PAYMENT_KEYWORDS.search(text):
            return True, f"Payment/billing action ('{ui_label}') — not tested by design."

    return False, None
