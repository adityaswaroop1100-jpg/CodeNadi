"""Safe, non-executing shallow git cloner."""

import hashlib
import io
import os
import re
import shutil
import subprocess
import zipfile
from pathlib import Path

import httpx


class CloneError(RuntimeError):
    """Raised when cloning fails or exceeds safety limits."""


def _parse_github_owner_repo(repo_url: str) -> tuple[str, str] | None:
    m = re.match(
        r"^https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$",
        repo_url.strip(),
    )
    if not m:
        return None
    return m.group(1), m.group(2)


def _download_github_zipball(
    repo_url: str,
    dest_dir: Path,
    timeout_seconds: int = 120,
    max_repo_mb: int = 500,
) -> Path:
    """Fallback for serverless environments without git: fetch public GitHub zipball via HTTPS."""
    parsed = _parse_github_owner_repo(repo_url)
    if not parsed:
        raise CloneError(
            "git binary is unavailable and repository URL is not a standard public GitHub URL."
        )
    owner, repo = parsed
    zip_urls = [
        f"https://api.github.com/repos/{owner}/{repo}/zipball",
        f"https://github.com/{owner}/{repo}/archive/refs/heads/main.zip",
        f"https://github.com/{owner}/{repo}/archive/refs/heads/master.zip",
    ]
    headers = {
        "User-Agent": "CodeNadi/1.0",
        "Accept": "application/vnd.github+json",
    }
    resp: httpx.Response | None = None
    last_err: str | None = None
    try:
        with httpx.Client(follow_redirects=True, timeout=min(timeout_seconds, 50)) as client:
            for url in zip_urls:
                r = client.get(url, headers=headers)
                if r.status_code == 200:
                    resp = r
                    break
                last_err = f"HTTP {r.status_code}"
    except httpx.HTTPError as exc:
        raise CloneError(f"Failed to download GitHub archive: {exc}") from exc

    if resp is None or resp.status_code != 200:
        raise CloneError(
            f"Failed to download GitHub repository archive ({last_err or 'unknown error'}). "
            "Make sure the repository is public and the URL is correct."
        )

    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_resolved = dest_dir.resolve()
    total_bytes = 0
    max_bytes = max_repo_mb * 1024 * 1024
    commit_sha: str | None = None

    try:
        with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
            names = zf.namelist()
            if names:
                top = names[0].split("/", 1)[0]
                sha_match = re.search(r"-([0-9a-f]{7,40})$", top)
                if sha_match:
                    commit_sha = sha_match.group(1)

            _skip_dirs = {"node_modules", ".git", ".next", "dist", "build", "__pycache__", ".venv"}
            _skip_exts = {
                ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff", ".psd",
                ".mp3", ".wav", ".ogg", ".m4a", ".flac", ".mp4", ".mov", ".webm", ".avi",
                ".woff", ".woff2", ".ttf", ".eot", ".otf", ".zip", ".tar", ".gz", ".rar",
                ".pdf", ".dmg", ".exe", ".dll", ".so", ".dylib", ".bin", ".glb", ".gltf",
            }
            for info in zf.infolist():
                if info.is_dir():
                    continue
                parts = info.filename.split("/", 1)
                rel = parts[1] if len(parts) > 1 else parts[0]
                if not rel:
                    continue
                rel_path = Path(rel)
                if any(part in _skip_dirs for part in rel_path.parts):
                    continue
                if rel_path.suffix.lower() in _skip_exts or info.file_size > 2 * 1024 * 1024:
                    continue
                target = (dest_dir / rel).resolve()
                if not str(target).startswith(str(dest_resolved) + os.sep):
                    continue
                total_bytes += info.file_size
                if total_bytes > max_bytes:
                    shutil.rmtree(dest_dir, ignore_errors=True)
                    raise CloneError(
                        f"Repository archive size exceeds the {max_repo_mb} MB limit."
                    )
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(info, "r") as src, open(target, "wb") as dst:
                    shutil.copyfileobj(src, dst)
    except zipfile.BadZipFile as exc:
        shutil.rmtree(dest_dir, ignore_errors=True)
        raise CloneError("Downloaded GitHub archive is invalid.") from exc

    if commit_sha:
        try:
            (dest_dir / ".codenadi_commit_sha").write_text(commit_sha, encoding="utf-8")
        except OSError:
            pass

    return dest_dir


def _dir_size_bytes(path: Path) -> int:
    total = 0
    for root, _, files in os.walk(path):
        for name in files:
            fp = Path(root) / name
            try:
                total += fp.stat().st_size
            except OSError:
                pass
    return total


def clone_repository(
    repo_url: str,
    dest_dir: Path,
    timeout_seconds: int = 120,
    max_repo_mb: int = 500,
) -> Path:
    """
    Shallow-clone a repository into dest_dir without executing any hooks or repo code.
    """
    if dest_dir.exists():
        shutil.rmtree(dest_dir, ignore_errors=True)
    dest_dir.parent.mkdir(parents=True, exist_ok=True)

    if shutil.which("git") is None:
        return _download_github_zipball(
            repo_url=repo_url,
            dest_dir=dest_dir,
            timeout_seconds=timeout_seconds,
            max_repo_mb=max_repo_mb,
        )

    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"

    cmd = [
        "git",
        "-c",
        "core.hooksPath=/dev/null",
        "clone",
        "--depth",
        "1",
        "--single-branch",
        repo_url,
        str(dest_dir),
    ]

    try:
        proc = subprocess.run(
            cmd,
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        shutil.rmtree(dest_dir, ignore_errors=True)
        raise CloneError(
            f"Cloning repository timed out after {timeout_seconds} seconds."
        ) from exc

    if proc.returncode != 0:
        shutil.rmtree(dest_dir, ignore_errors=True)
        stderr = (proc.stderr or "").strip()
        raise CloneError(
            f"Failed to clone repository (exit {proc.returncode}): {stderr or 'unknown error'}"
        )

    size_mb = _dir_size_bytes(dest_dir) / (1024 * 1024)
    if size_mb > max_repo_mb:
        shutil.rmtree(dest_dir, ignore_errors=True)
        raise CloneError(
            f"Cloned repository size ({size_mb:.1f} MB) exceeds the {max_repo_mb} MB limit."
        )

    return dest_dir


def get_commit_sha(repo_dir: Path) -> str | None:
    """Return the checked-out HEAD commit SHA for repo_dir, or None if not a git repo."""
    marker = repo_dir / ".codenadi_commit_sha"
    if marker.exists():
        try:
            val = marker.read_text(encoding="utf-8").strip()
            if val:
                return val
        except OSError:
            pass
    try:
        proc = subprocess.run(
            ["git", "-c", "core.hooksPath=/dev/null", "-C", str(repo_dir), "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if proc.returncode == 0:
            sha = (proc.stdout or "").strip()
            return sha or None
    except (OSError, subprocess.TimeoutExpired):
        return None
    return None


def compute_repo_file_hashes(repo_dir: Path) -> dict[str, str]:
    """Compute SHA-256 hashes of source files (path -> hex digest) without executing code."""
    skip_dirs = {".git", "node_modules", "dist", "build", ".next", "__pycache__", ".venv"}
    exts = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".sql", ".json", ".html", ".css"}
    hashes: dict[str, str] = {}
    if not repo_dir.exists():
        return hashes
    for p in repo_dir.rglob("*"):
        if not p.is_file():
            continue
        rel_parts = p.relative_to(repo_dir).parts
        if any(part in skip_dirs for part in rel_parts):
            continue
        if p.suffix.lower() not in exts:
            continue
        try:
            data = p.read_bytes()
            hashes[p.relative_to(repo_dir).as_posix()] = hashlib.sha256(data).hexdigest()
        except OSError:
            continue
    return hashes
