"""Input, ownership, and SSRF URL validation for CodeNadi ingest."""

import ipaddress
import re
import socket
from pathlib import Path
from urllib.parse import urlparse


class IngestValidationError(ValueError):
    """Raised when ownership, repo URL, or live URL fails safety checks."""


_GITHUB_PATH_RE = re.compile(r"^/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(?:\.git)?/?$")
_LOCALHOST_NAMES = {"localhost", "127.0.0.1", "::1"}


def validate_ownership(ownership_confirmed: bool) -> None:
    """Ensure the user explicitly confirmed they own the target project."""
    if not ownership_confirmed:
        raise IngestValidationError(
            "Ownership confirmation is required before scanning any repository."
        )


def _is_forbidden_ip(ip_str: str, allow_localhost: bool = False) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True

    if allow_localhost and ip.is_loopback:
        return False

    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def _check_hostname_public(hostname: str, allow_localhost: bool = False) -> None:
    host = hostname.strip().lower().rstrip(".")
    if not host:
        raise IngestValidationError("URL hostname cannot be empty.")

    if host in _LOCALHOST_NAMES:
        if allow_localhost:
            return
        raise IngestValidationError(
            f"Localhost URLs are blocked for security: {hostname}"
        )

    if host.endswith(".local") or host.endswith(".internal"):
        raise IngestValidationError(
            f"Private network hostname is blocked: {hostname}"
        )

    # Check literal IP first
    try:
        ipaddress.ip_address(host)
        if _is_forbidden_ip(host, allow_localhost=allow_localhost):
            raise IngestValidationError(f"Private or local IP is blocked: {hostname}")
        return
    except ValueError:
        pass

    # Resolve DNS to prevent DNS-rebinding / private IP aliases
    try:
        addr_infos = socket.getaddrinfo(host, None)
    except socket.gaierror as exc:
        raise IngestValidationError(f"Could not resolve hostname '{hostname}': {exc}") from exc

    for info in addr_infos:
        resolved_ip = info[4][0]
        if _is_forbidden_ip(resolved_ip, allow_localhost=allow_localhost):
            raise IngestValidationError(
                f"Hostname '{hostname}' resolves to a blocked private/local address."
            )


def validate_repo_url(repo_url: str, allow_local_test_targets: bool = False) -> str:
    """Validate that repo_url is a safe public GitHub URL (or local test fixture when allowed)."""
    cleaned = repo_url.strip()
    if not cleaned:
        raise IngestValidationError("Repository URL is required.")

    # Local test fixture support (ONLY when CODENADI_ALLOW_LOCAL_TEST_TARGETS=1)
    if allow_local_test_targets:
        if cleaned.startswith("file://"):
            local_path = Path(cleaned[len("file://"):])
            if local_path.exists():
                return cleaned
            raise IngestValidationError(f"Local test repo path does not exist: {cleaned}")
        if Path(cleaned).exists():
            return str(Path(cleaned).resolve())

    parsed = urlparse(cleaned)
    if parsed.scheme not in {"https", "http"}:
        raise IngestValidationError(
            f"Unsupported repository URL scheme '{parsed.scheme}'. Use https://github.com/<owner>/<repo>."
        )

    if parsed.username or parsed.password:
        raise IngestValidationError("Repository URL must not contain embedded credentials.")

    host = (parsed.hostname or "").lower()
    if allow_local_test_targets and host in _LOCALHOST_NAMES:
        return cleaned

    if parsed.scheme != "https" or host != "github.com":
        raise IngestValidationError(
            "Only public https://github.com/<owner>/<repo> URLs are supported."
        )

    if not _GITHUB_PATH_RE.match(parsed.path):
        raise IngestValidationError(
            "Invalid GitHub repository URL. Expected https://github.com/<owner>/<repo>."
        )

    return cleaned


def validate_live_url(live_url: str | None, allow_local_test_targets: bool = False) -> str | None:
    """Validate optional live site URL and block local/private network targets."""
    if live_url is None or not live_url.strip():
        return None

    cleaned = live_url.strip()
    parsed = urlparse(cleaned)
    host = (parsed.hostname or "").lower()

    if parsed.scheme not in {"https", "http"}:
        raise IngestValidationError("Live URL must use https:// (or http:// for local test targets).")

    if parsed.scheme == "http" and not (allow_local_test_targets and host in _LOCALHOST_NAMES):
        raise IngestValidationError("Live URL must use https://.")

    if parsed.username or parsed.password:
        raise IngestValidationError("Live URL must not contain embedded credentials.")

    _check_hostname_public(host, allow_localhost=allow_local_test_targets)
    return cleaned
