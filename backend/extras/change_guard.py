"""Change Guard: immutable snapshot diffing, causal file intersection, and encrypted opt-in test credentials."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class ChangeGuardItem:
    """Comparison status for one stable feature across two scan snapshots."""

    feature_id: str
    ui_label: str
    file_path: str
    line_number: int
    status: str  # "regressed" | "fixed" | "new" | "removed" | "unchanged"
    before_test_result: str | None
    after_test_result: str | None
    likely_causes: list[str] = field(default_factory=list)
    cause_label: str = "cause unknown"  # "Found in code" | "cause unknown"
    evidence_label: str = "Found in code"


@dataclass
class ChangeGuardDiff:
    """Snapshot-to-snapshot Change Guard report."""

    before_scan_id: int
    after_scan_id: int
    before_commit_sha: str | None
    after_commit_sha: str | None
    changed_files: list[str] = field(default_factory=list)
    summary: dict[str, int] = field(default_factory=dict)
    items: list[ChangeGuardItem] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "before_scan_id": self.before_scan_id,
            "after_scan_id": self.after_scan_id,
            "before_commit_sha": self.before_commit_sha,
            "after_commit_sha": self.after_commit_sha,
            "changed_files": self.changed_files,
            "summary": self.summary,
            "items": [asdict(i) for i in self.items],
        }


def _normalize_test_outcome(result: str | None) -> str | None:
    if not result:
        return None
    low = result.lower()
    if low == "verified (tested)" or low == "working":
        return "working"
    if low == "broken":
        return "broken"
    return result


def _feature_graph_files(feat: dict[str, Any]) -> set[str]:
    files: set[str] = set()
    if feat.get("file_path"):
        files.add(str(feat["file_path"]))
    for key in ("functions_called", "api_routes", "tables_touched", "auth_actions"):
        for item in feat.get(key) or []:
            if isinstance(item, dict) and item.get("file_path"):
                files.add(str(item["file_path"]))
    return files


def _map_test_results(features: list[dict[str, Any]], test_runs: list[dict[str, Any]]) -> dict[str, str]:
    """Map feature_id -> test result string, matching by feature_id or flow_name."""
    out: dict[str, str] = {}
    by_label = {
        f"{'Submit' if f.get('event_type') == 'submit' else 'Click'} '{f.get('ui_label', '')}'": f["feature_id"]
        for f in features
        if f.get("feature_id")
    }
    for tr in test_runs:
        fid = tr.get("feature_id")
        if not fid:
            fid = by_label.get(tr.get("flow_name", ""))
        if fid and tr.get("result"):
            out[fid] = str(tr["result"])
    return out


def diff_snapshots(
    before_scan_id: int,
    after_scan_id: int,
    before_commit_sha: str | None,
    after_commit_sha: str | None,
    before_features: list[dict[str, Any]],
    after_features: list[dict[str, Any]],
    before_tests: list[dict[str, Any]],
    after_tests: list[dict[str, Any]],
    before_file_hashes: dict[str, str],
    after_file_hashes: dict[str, str],
) -> ChangeGuardDiff:
    """Compare two immutable scan snapshots and attribute likely causes without guessing."""
    changed_files = sorted(
        p
        for p in (set(before_file_hashes) | set(after_file_hashes))
        if before_file_hashes.get(p) != after_file_hashes.get(p)
    )
    changed_set = set(changed_files)

    before_map = {f["feature_id"]: f for f in before_features if f.get("feature_id")}
    after_map = {f["feature_id"]: f for f in after_features if f.get("feature_id")}
    before_res = _map_test_results(before_features, before_tests)
    after_res = _map_test_results(after_features, after_tests)

    items: list[ChangeGuardItem] = []
    counts = {"regressed": 0, "fixed": 0, "new": 0, "removed": 0, "unchanged": 0}

    all_ids = list(after_map.keys()) + [fid for fid in before_map if fid not in after_map]
    for fid in all_ids:
        bf = before_map.get(fid)
        af = after_map.get(fid)
        b_raw = before_res.get(fid)
        a_raw = after_res.get(fid)
        b_norm = _normalize_test_outcome(b_raw)
        a_norm = _normalize_test_outcome(a_raw)

        if af is not None and bf is None:
            status = "new"
        elif bf is not None and af is None:
            status = "removed"
        elif b_norm == "working" and a_norm == "broken":
            status = "regressed"
        elif b_norm == "broken" and a_norm == "working":
            status = "fixed"
        else:
            status = "unchanged"

        counts[status] += 1

        ref_feat = af or bf or {}
        graph_files = _feature_graph_files(bf or {}) | _feature_graph_files(af or {})
        causes = sorted(changed_set & graph_files)
        cause_label = "Found in code" if causes else "cause unknown"

        items.append(
            ChangeGuardItem(
                feature_id=fid,
                ui_label=str(ref_feat.get("ui_label", fid)),
                file_path=str(ref_feat.get("file_path", "")),
                line_number=int(ref_feat.get("line_number") or 1),
                status=status,
                before_test_result=b_raw,
                after_test_result=a_raw,
                likely_causes=causes,
                cause_label=cause_label,
                evidence_label="Verified (tested)" if (a_raw or b_raw) else "Found in code",
            )
        )

    order = {"regressed": 0, "fixed": 1, "new": 2, "removed": 3, "unchanged": 4}
    items.sort(key=lambda x: (order.get(x.status, 9), x.file_path, x.line_number))

    return ChangeGuardDiff(
        before_scan_id=before_scan_id,
        after_scan_id=after_scan_id,
        before_commit_sha=before_commit_sha,
        after_commit_sha=after_commit_sha,
        changed_files=changed_files,
        summary=counts,
        items=items,
    )


def _derive_keys(secret: str) -> tuple[bytes, bytes]:
    enc_key = hashlib.sha256(f"enc:{secret}".encode("utf-8")).digest()
    mac_key = hashlib.sha256(f"mac:{secret}".encode("utf-8")).digest()
    return enc_key, mac_key


def _keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    blocks: list[bytes] = []
    counter = 0
    while sum(len(b) for b in blocks) < length:
        blocks.append(hmac.new(enc_key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest())
        counter += 1
    return b"".join(blocks)[:length]


def encrypt_test_credentials(payload: dict[str, str], secret: str) -> str:
    """Encrypt opt-in test account credentials with authenticated SHA-256 stream cipher."""
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    enc_key, mac_key = _derive_keys(secret)
    nonce = os.urandom(16)
    stream = _keystream(enc_key, nonce, len(raw))
    ciphertext = bytes(a ^ b for a, b in zip(raw, stream))
    tag = hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(nonce + tag + ciphertext).decode("ascii")


def decrypt_test_credentials(token: str, secret: str) -> dict[str, str] | None:
    """Decrypt opt-in test account credentials, returning None if invalid or tampered."""
    try:
        blob = base64.urlsafe_b64decode(token.encode("ascii"))
        if len(blob) < 48:
            return None
        nonce, tag, ciphertext = blob[:16], blob[16:48], blob[48:]
        enc_key, mac_key = _derive_keys(secret)
        expected_tag = hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()
        if not hmac.compare_digest(tag, expected_tag):
            return None
        stream = _keystream(enc_key, nonce, len(ciphertext))
        plain = bytes(a ^ b for a, b in zip(ciphertext, stream))
        data = json.loads(plain.decode("utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None
