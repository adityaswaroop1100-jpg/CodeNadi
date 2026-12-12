"""Safe, non-executing shallow git cloner."""

import hashlib
import os
import shutil
import subprocess
from pathlib import Path


class CloneError(RuntimeError):
    """Raised when cloning fails or exceeds safety limits."""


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
