"""Live-site ownership verification via /.well-known/codenadi-verify.txt."""

import httpx

from backend.ingest.validator import validate_live_url


class LiveVerificationError(PermissionError):
    """Raised when the live site does not host the expected verification token."""


def verify_live_site_ownership(
    live_url: str,
    expected_token: str,
    allow_local_test_targets: bool = False,
    timeout_seconds: float = 5.0,
) -> bool:
    """
    Fetch {live_url}/.well-known/codenadi-verify.txt and require 'codenadi-verify=<token>'.
    """
    validated = validate_live_url(live_url, allow_local_test_targets=allow_local_test_targets)
    assert validated is not None
    verify_url = f"{validated.rstrip('/')}/.well-known/codenadi-verify.txt"

    try:
        resp = httpx.get(verify_url, timeout=timeout_seconds, follow_redirects=False)
    except Exception as exc:
        raise LiveVerificationError(
            f"Could not fetch verification file at {verify_url}: {exc}"
        ) from exc

    if resp.status_code != 200:
        raise LiveVerificationError(
            f"Verification file missing at {verify_url} (HTTP {resp.status_code}). "
            f"Add 'codenadi-verify={expected_token}' to public/.well-known/codenadi-verify.txt before running browser tests."
        )

    expected_line = f"codenadi-verify={expected_token}"
    if expected_line not in resp.text:
        raise LiveVerificationError(
            f"Verification token mismatch at {verify_url}. Expected '{expected_line}'."
        )
    return True
