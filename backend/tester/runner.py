"""Playwright live test runner verifying requests, HTTP status, DOM changes, and console errors."""

from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

try:
    from playwright.sync_api import sync_playwright
except ImportError:  # pragma: no cover - serverless environments without Playwright
    sync_playwright = None  # type: ignore[assignment]

from backend.tester.planner import PlannedFlow


@dataclass
class FlowTestResult:
    """Result of executing one PlannedFlow in Playwright."""

    feature_id: str
    flow_name: str
    result: str  # "Verified (tested)" | "broken" | "untested" | "not tested by design"
    evidence_label: str  # "Verified (tested)" | "Found in code" | "Guess"
    screenshot_path: str | None = None
    error_message: str | None = None
    matched_requests: list[dict] | None = None
    console_errors: list[str] | None = None
    visible_change: bool = False


def _request_matches_flow(url: str, flow: PlannedFlow) -> bool:
    parsed = urlparse(url)
    path = parsed.path.lower()

    for tbl in flow.expected_tables:
        t_low = tbl.lower()
        if f"/rest/v1/{t_low}" in path or path.rstrip("/").endswith(f"/{t_low}"):
            return True

    for api_path in flow.expected_api_paths:
        if api_path.lower() in path:
            return True

    if flow.expected_auth_actions:
        if "/auth/v1/" in path or "/token" in path or "/signup" in path:
            return True

    return False


def _execute_single_flow(
    page,
    flow: PlannedFlow,
    live_url: str,
    screenshot_dir: Path,
    scan_id: int,
    force_reload: bool = False,
) -> FlowTestResult:
    """Execute one PlannedFlow once on the given Playwright page."""
    console_errors: list[str] = []
    recorded_responses: list[dict] = []

    def on_console(msg):
        if msg.type == "error":
            console_errors.append(msg.text)

    def on_pageerror(err):
        console_errors.append(str(err))

    def on_response(resp):
        if _request_matches_flow(resp.url, flow):
            recorded_responses.append(
                {
                    "url": resp.url,
                    "method": resp.request.method,
                    "status": resp.status,
                }
            )

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("response", on_response)

    shot_path = screenshot_dir / f"scan_{scan_id}_{flow.feature_id}.png"
    try:
        if force_reload or not page.url.startswith(live_url.rstrip("/")):
            page.goto(live_url, wait_until="networkidle")
        else:
            page.wait_for_load_state("networkidle")

        for step in flow.steps:
            if step.action == "fill_fields":
                if step.target == "email":
                    email_loc = page.locator(
                        'input[type="email"], input[name*="email" i], input[placeholder*="email" i]'
                    ).first
                    if email_loc.count() > 0:
                        email_loc.fill(step.value or "")
                elif step.target == "password":
                    pw_loc = page.locator('input[type="password"]').first
                    if pw_loc.count() > 0:
                        pw_loc.fill(step.value or "")
                elif step.target == "auto":
                    text_inputs = page.locator(
                        'input[type="text"]:visible, input:not([type]):visible, textarea:visible'
                    )
                    for idx in range(min(text_inputs.count(), 3)):
                        inp = text_inputs.nth(idx)
                        if not inp.input_value():
                            inp.fill(step.value or "CodeNadi test")

        before_url = page.url
        before_text = page.inner_text("body")
        before_count = page.locator("li, tr, p, div, button").count()

        triggered = False
        if flow.event_type == "submit":
            btn = page.locator(
                'form button[type="submit"], form button, input[type="submit"]'
            ).first
            if btn.count() > 0:
                btn.click()
                triggered = True
        else:
            btn = page.get_by_role("button", name=flow.ui_label)
            if btn.count() == 0:
                btn = page.get_by_text(flow.ui_label, exact=False)
            if btn.count() > 0:
                btn.first.click()
                triggered = True

        if not triggered:
            page.screenshot(path=str(shot_path))
            return FlowTestResult(
                feature_id=flow.feature_id,
                flow_name=flow.flow_name,
                result="untested",
                evidence_label="Found in code",
                screenshot_path=str(shot_path),
                error_message=f"Could not find visible UI element for '{flow.ui_label}'.",
                console_errors=list(console_errors),
            )

        page.wait_for_timeout(600)
        try:
            page.wait_for_load_state("networkidle", timeout=2000)
        except Exception:
            pass

        after_url = page.url
        after_text = page.inner_text("body")
        after_count = page.locator("li, tr, p, div, button").count()
        visible_change = (
            (after_text != before_text)
            or (after_count != before_count)
            or (after_url != before_url)
        )

        page.screenshot(path=str(shot_path))

        expects_network = bool(
            flow.expected_tables or flow.expected_api_paths or flow.expected_auth_actions
        )
        request_happened = len(recorded_responses) > 0
        all_succeeded = request_happened and all(
            200 <= r["status"] < 400 for r in recorded_responses
        )
        no_console_errors = len(console_errors) == 0

        if (
            (
                expects_network
                and request_happened
                and all_succeeded
                and visible_change
                and no_console_errors
            )
            or (flow.is_client_only and visible_change and no_console_errors)
        ):
            return FlowTestResult(
                feature_id=flow.feature_id,
                flow_name=flow.flow_name,
                result="Verified (tested)",
                evidence_label="Verified (tested)",
                screenshot_path=str(shot_path),
                matched_requests=list(recorded_responses),
                console_errors=[],
                visible_change=True,
            )

        reasons: list[str] = []
        if not expects_network:
            reasons.append("No traced route or table target to verify")
        elif not request_happened:
            reasons.append("Expected network request to traced route/table did not happen")
        elif not all_succeeded:
            bad = [f"{r['method']} {r['url']} -> {r['status']}" for r in recorded_responses if r["status"] >= 400]
            reasons.append(f"Request failed: {', '.join(bad)}")
        if not visible_change:
            reasons.append("No visible change on page after action")
        if not no_console_errors:
            reasons.append(f"Console errors: {'; '.join(console_errors[:3])}")

        return FlowTestResult(
            feature_id=flow.feature_id,
            flow_name=flow.flow_name,
            result="broken",
            evidence_label="Verified (tested)",
            screenshot_path=str(shot_path),
            error_message=" | ".join(reasons),
            matched_requests=list(recorded_responses),
            console_errors=list(console_errors),
            visible_change=visible_change,
        )
    except Exception as exc:
        return FlowTestResult(
            feature_id=flow.feature_id,
            flow_name=flow.flow_name,
            result="untested",
            evidence_label="Found in code",
            screenshot_path=str(shot_path) if shot_path.exists() else None,
            error_message=f"Test could not run: {exc}",
            console_errors=list(console_errors),
        )
    finally:
        page.remove_listener("console", on_console)
        page.remove_listener("pageerror", on_pageerror)
        page.remove_listener("response", on_response)


def run_test_flows(
    flows: list[PlannedFlow],
    live_url: str,
    screenshot_dir: Path,
    scan_id: int,
    timeout_ms: int = 10000,
    max_failure_retries: int = 2,
) -> list[FlowTestResult]:
    """Execute planned Playwright flows against live_url, retrying failed flows twice."""
    screenshot_dir.mkdir(parents=True, exist_ok=True)
    results: list[FlowTestResult] = []

    if sync_playwright is None:
        return [
            FlowTestResult(
                feature_id=f.feature_id,
                flow_name=f.flow_name,
                result="not tested by design" if f.skip_reason else "untested",
                evidence_label="Found in code",
                error_message=f.skip_reason
                or "Playwright browser runtime is unavailable in serverless hosting. Run locally or via Docker for live browser tests.",
            )
            for f in flows
        ]

    try:
        pw_cm = sync_playwright()
        p = pw_cm.__enter__()
    except Exception as exc:
        return [
            FlowTestResult(
                feature_id=f.feature_id,
                flow_name=f.flow_name,
                result="not tested by design" if f.skip_reason else "untested",
                evidence_label="Found in code",
                error_message=f.skip_reason or f"Playwright browser unavailable: {exc}",
            )
            for f in flows
        ]

    try:
        browser = p.chromium.launch(headless=True)
    except Exception as exc:
        pw_cm.__exit__(None, None, None)
        return [
            FlowTestResult(
                feature_id=f.feature_id,
                flow_name=f.flow_name,
                result="not tested by design" if f.skip_reason else "untested",
                evidence_label="Found in code",
                error_message=f.skip_reason
                or f"Chromium browser binary is not installed on this host ({exc}). Run locally or via Docker for live browser tests.",
            )
            for f in flows
        ]

    try:
        context = browser.new_context()
        page = context.new_page()
        page.set_default_timeout(timeout_ms)

        try:
            for flow in flows:
                if flow.skip_reason is not None:
                    results.append(
                        FlowTestResult(
                            feature_id=flow.feature_id,
                            flow_name=flow.flow_name,
                            result="not tested by design",
                            evidence_label="Found in code",
                            error_message=flow.skip_reason,
                        )
                    )
                    continue

                res = _execute_single_flow(
                    page=page,
                    flow=flow,
                    live_url=live_url,
                    screenshot_dir=screenshot_dir,
                    scan_id=scan_id,
                    force_reload=False,
                )
                # Re-run any failed test twice before reporting a regression/broken state.
                retries_left = max_failure_retries
                while res.result == "broken" and retries_left > 0:
                    retries_left -= 1
                    res = _execute_single_flow(
                        page=page,
                        flow=flow,
                        live_url=live_url,
                        screenshot_dir=screenshot_dir,
                        scan_id=scan_id,
                        force_reload=True,
                    )
                results.append(res)
        finally:
            context.close()
            browser.close()
    finally:
        pw_cm.__exit__(None, None, None)

    return results
