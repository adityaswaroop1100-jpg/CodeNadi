"""Rescan comparison helper (before vs after Pulse numbers and findings)."""


def _finding_sig(f: dict) -> tuple:
    return (
        f.get("finding_type"),
        f.get("file_path"),
        f.get("line_number"),
        f.get("masked_preview"),
    )


def compare_scans(before_scan: dict, after_scan: dict) -> dict:
    """Compare two scans and return Pulse deltas and resolved/new/remaining findings."""
    pulse_diff = {
        "pulse_verified": {
            "before": before_scan["pulse_verified"],
            "after": after_scan["pulse_verified"],
            "delta": after_scan["pulse_verified"] - before_scan["pulse_verified"],
        },
        "pulse_traced": {
            "before": before_scan["pulse_traced"],
            "after": after_scan["pulse_traced"],
            "delta": after_scan["pulse_traced"] - before_scan["pulse_traced"],
        },
        "pulse_viva": {
            "before": before_scan["pulse_viva"],
            "after": after_scan["pulse_viva"],
            "delta": after_scan["pulse_viva"] - before_scan["pulse_viva"],
        },
    }

    before_findings = before_scan.get("findings", [])
    after_findings = after_scan.get("findings", [])

    before_map = {_finding_sig(f): f for f in before_findings}
    after_map = {_finding_sig(f): f for f in after_findings}

    resolved = [f for sig, f in before_map.items() if sig not in after_map]
    new_items = [f for sig, f in after_map.items() if sig not in before_map]
    remaining = [f for sig, f in after_map.items() if sig in before_map]

    return {
        "before_scan_id": before_scan["scan_id"],
        "after_scan_id": after_scan["scan_id"],
        "pulse_diff": pulse_diff,
        "resolved_findings": resolved,
        "new_findings": new_items,
        "remaining_findings": remaining,
    }
