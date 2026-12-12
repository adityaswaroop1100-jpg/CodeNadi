"""Deterministic test planner converting traced graph features into Playwright steps."""

from dataclasses import dataclass, field

from backend.tester.safety import check_not_tested_by_design


@dataclass
class PlannedStep:
    """Single browser step in a planned flow."""

    action: str  # open_page | fill_fields | click | submit
    target: str
    value: str | None = None


@dataclass
class PlannedFlow:
    """A planned Playwright test flow for one traced feature."""

    feature_id: str
    flow_name: str
    ui_label: str
    event_type: str
    skip_reason: str | None = None
    expected_tables: list[str] = field(default_factory=list)
    expected_api_paths: list[str] = field(default_factory=list)
    expected_auth_actions: list[str] = field(default_factory=list)
    is_client_only: bool = False
    steps: list[PlannedStep] = field(default_factory=list)


def _is_login_feature(feature: dict) -> bool:
    label = (feature.get("ui_label") or "").lower()
    auths = feature.get("auth_actions") or []
    if any(a.get("action") in {"signInWithPassword", "signInWithOtp"} for a in auths):
        return True
    return any(tok in label for tok in ("sign in", "log in", "login"))


def build_test_plan(
    features: list[dict],
    live_url: str,
    selected_feature_ids: list[str] | None = None,
    test_email: str | None = None,
    test_password: str | None = None,
) -> list[PlannedFlow]:
    """
    Build Playwright test flows from traced features.
    - Respects selected_feature_ids when provided; otherwise defaults to login + all non-destructive traced flows.
    - Skips delete and payment actions as 'not tested by design'.
    """
    selected_set = set(selected_feature_ids) if selected_feature_ids else None
    ordered = sorted(features, key=lambda f: (0 if _is_login_feature(f) else 1, f.get("line_number", 0)))

    plans: list[PlannedFlow] = []
    for feat in ordered:
        fid = feat.get("feature_id", "")
        if selected_set is not None and fid not in selected_set:
            continue

        skip, skip_reason = check_not_tested_by_design(feat)
        ui_label = feat.get("ui_label") or fid
        event_type = feat.get("event_type") or "click"

        if skip:
            plans.append(
                PlannedFlow(
                    feature_id=fid,
                    flow_name=ui_label,
                    ui_label=ui_label,
                    event_type=event_type,
                    skip_reason=skip_reason,
                )
            )
            continue

        steps: list[PlannedStep] = [PlannedStep(action="open_page", target=live_url)]

        if _is_login_feature(feat) and test_email and test_password:
            steps.append(PlannedStep(action="fill_fields", target="email", value=test_email))
            steps.append(PlannedStep(action="fill_fields", target="password", value=test_password))
        else:
            steps.append(PlannedStep(action="fill_fields", target="auto", value=f"CodeNadi test {fid}"))

        steps.append(
            PlannedStep(
                action="submit" if event_type == "submit" else "click",
                target=ui_label,
            )
        )

        exp_tables = [
            t["table"] for t in (feat.get("tables_touched") or []) if not str(t["table"]).startswith("<")
        ]
        exp_apis = [a["path"].split("?")[0] for a in (feat.get("api_routes") or [])]
        exp_auths = [a["action"] for a in (feat.get("auth_actions") or [])]
        is_client_only = (
            feat.get("evidence_label") == "Found in code"
            and not exp_tables
            and not exp_apis
            and not exp_auths
        )

        plans.append(
            PlannedFlow(
                feature_id=fid,
                flow_name=ui_label,
                ui_label=ui_label,
                event_type=event_type,
                expected_tables=exp_tables,
                expected_api_paths=exp_apis,
                expected_auth_actions=exp_auths,
                is_client_only=is_client_only,
                steps=steps,
            )
        )

    return plans
