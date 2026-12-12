"""Least-privilege GitHub OAuth and HMAC-signed session helpers."""

import base64
import hashlib
import hmac
import json
import time

from fastapi import Cookie, Header, HTTPException


def sign_session_token(user_id: int, username: str, secret: str, ttl_seconds: int = 86400 * 7) -> str:
    """Create a compact HMAC-SHA256 signed session token."""
    payload = json.dumps(
        {"uid": user_id, "usr": username, "exp": int(time.time()) + ttl_seconds},
        separators=(",", ":"),
    ).encode("utf-8")
    b64 = base64.urlsafe_b64encode(payload).decode("ascii")
    sig = hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_session_token(token: str, secret: str) -> dict | None:
    """Verify HMAC signature and expiry; return payload dict or None."""
    if "." not in token:
        return None
    b64, sig = token.split(".", 1)
    expected_sig = hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(b64.encode("ascii")).decode("utf-8"))
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        return data
    except Exception:
        return None


def extract_current_user(
    authorization: str | None = Header(default=None),
    codenadi_session: str | None = Cookie(default=None),
    secret: str = "change-me-in-production",
    auth_required: bool = False,
) -> dict | None:
    """Extract authenticated user from Bearer token or session cookie."""
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    elif codenadi_session:
        token = codenadi_session.strip()

    if token:
        user = verify_session_token(token, secret)
        if user is not None:
            return user

    if auth_required:
        raise HTTPException(status_code=401, detail="GitHub sign-in is required.")
    return None
