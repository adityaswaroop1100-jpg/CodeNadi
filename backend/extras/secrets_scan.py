"""Gitleaks wrapper with strict secret masking (never stores or returns full secrets)."""

import json
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

from backend.explain.sanitizer import mask_secret_preview


@dataclass
class SecurityFinding:
    """A supporting security or quality finding with masked preview and fix prompt."""

    finding_type: str  # exposed_secret | missing_rls | rls_unknown | scanner_unavailable | broken_feature
    severity: str  # high | medium | info
    file_path: str | None
    line_number: int | None
    evidence_label: str  # Found in code | Verified (tested) | Unknown
    masked_preview: str | None
    fix_prompt: str
    description: str


def run_gitleaks_scan(repo_dir: Path, timeout_seconds: int = 60) -> list[SecurityFinding]:
    """Run Gitleaks statically on repo_dir and return findings with masked secret previews."""
    gitleaks_bin = shutil.which("gitleaks")
    if not gitleaks_bin:
        return [
            SecurityFinding(
                finding_type="scanner_unavailable",
                severity="info",
                file_path=None,
                line_number=None,
                evidence_label="Unknown",
                masked_preview=None,
                fix_prompt="Install gitleaks to enable secret detection.",
                description="Gitleaks binary was not found; secret scan status is Unknown.",
            )
        ]

    with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tf:
        report_path = Path(tf.name)

    try:
        subprocess.run(
            [
                gitleaks_bin,
                "detect",
                "--no-git",
                "--source",
                str(repo_dir),
                "--report-format",
                "json",
                "--report-path",
                str(report_path),
                "--exit-code",
                "0",
            ],
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
        if not report_path.exists() or report_path.stat().st_size == 0:
            return []

        raw = json.loads(report_path.read_text(encoding="utf-8", errors="ignore") or "[]")
        findings: list[SecurityFinding] = []
        for item in raw:
            rel_file = str(item.get("File") or "")
            try:
                rel_file = Path(rel_file).relative_to(repo_dir).as_posix()
            except ValueError:
                pass
            line_num = int(item.get("StartLine") or 1)
            secret_val = str(item.get("Secret") or item.get("Match") or "")
            masked = mask_secret_preview(secret_val)
            rule_id = str(item.get("RuleID") or "secret")

            findings.append(
                SecurityFinding(
                    finding_type="exposed_secret",
                    severity="high",
                    file_path=rel_file,
                    line_number=line_num,
                    evidence_label="Found in code",
                    masked_preview=masked,
                    fix_prompt=(
                        f"Remove the hardcoded {rule_id} secret ({masked}) from {rel_file}:{line_num}. "
                        f"Move it to an environment variable (e.g. .env / import.meta.env or process.env), "
                        f"add .env to .gitignore, and rotate the exposed key."
                    ),
                    description=f"Potential exposed secret ({rule_id}: {masked}) at {rel_file}:{line_num}.",
                )
            )
        return findings
    finally:
        report_path.unlink(missing_ok=True)
