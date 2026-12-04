from __future__ import annotations

import pytest

from app.core.event_client import ControlPlaneEventClient
from app.core.schemas import (
    ApprovalResumeCommand,
    CodeReviewReport,
    SecurityFindingItem,
    SecurityScanReport,
    WorkflowStartCommand,
)
from app.core.schemas import TestRunReport as SandboxTestReport
from app.graphs.engineering_workflow import ApexEngineeringWorkflowRunner


def _make_cmd(execution_id: str, thread_id: str, **overrides) -> WorkflowStartCommand:
    data = {
        "execution_id": execution_id,
        "organization_id": "org-phase1",
        "project_id": "proj-phase1",
        "repository_full_name": "nischay237/employee-management-demo",
        "thread_id": thread_id,
        "trace_id": f"trace-{execution_id}",
        "user_request": "Build an employee management REST API using Spring Boot, PostgreSQL and JWT authentication.",
        "inject_test_failure_once": True,
    }
    data.update(overrides)
    return WorkflowStartCommand(**data)


@pytest.mark.asyncio
async def test_docker_daemon_live_without_local_sandbox_image_falls_back_safely(monkeypatch, tmp_path):
    """
    Reproduces exact GitHub Actions Ubuntu CI environment where `docker info` succeeds
    (docker_available() == True) but `apex-java-sandbox:latest` has not been built locally.
    Workflow must NOT fail trying to pull from Docker Hub; it must use static verification
    and reach the LangGraph human_approval interrupt() cleanly after self-healing.
    """
    cp_db = tmp_path / "ci_docker_fallback.sqlite3"
    runner = ApexEngineeringWorkflowRunner(
        event_client=ControlPlaneEventClient(control_plane_url=""),
        checkpoint_db_path=cp_db,
    )
    monkeypatch.setattr(runner.sandbox, "docker_available", lambda: True)
    monkeypatch.setattr(runner.sandbox, "image_available", lambda _img: False)

    paused = await runner.start(_make_cmd("exec-ci-repro-1", "thread-ci-repro-1"))
    assert "__interrupt__" in paused
    assert paused["fix_attempts"] == 1
    assert paused["test_report"]["status"] == "PASSED"
    assert paused["test_report"]["sandbox_mode"] == "STATIC_VERIFICATION_IMAGE_NOT_BUILT"

    # Simulate crash-restart recovery on the same SQLite checkpoint DB
    del runner
    runner2 = ApexEngineeringWorkflowRunner(
        event_client=ControlPlaneEventClient(control_plane_url=""),
        checkpoint_db_path=cp_db,
    )
    completed = await runner2.resume(
        ApprovalResumeCommand(
            execution_id="exec-ci-repro-1",
            thread_id="thread-ci-repro-1",
            approval_id="approval-ci-1",
            action_type="CREATE_PR",
            decision="APPROVED",
            decided_by="staff@apex.dev",
        )
    )
    assert completed["final_status"] == "SUCCEEDED"
    assert completed["pr_result"]["pr_number"] >= 100


@pytest.mark.asyncio
async def test_bounded_test_retries_terminate_with_explicit_failed_state(monkeypatch):
    """Persistent test failures must strictly respect max_fix_attempts and end in FAILED."""
    runner = ApexEngineeringWorkflowRunner(event_client=ControlPlaneEventClient(control_plane_url=""))
    runner.settings.agent_max_fix_loops = 2

    def _always_fail(_changeset, simulate_initial_failure=False):
        return SandboxTestReport(
            suite_type="UNIT",
            sandbox_mode="STATIC_VERIFICATION_NO_DOCKER",
            command_executed="mvn -o test",
            status="FAILED",
            total_tests=4,
            passed_tests=3,
            failed_tests=1,
            line_coverage_pct=60.0,
            branch_coverage_pct=50.0,
            duration_ms=25,
            failure_analysis="Persistent compilation failure in EmployeeControllerTest",
        )

    monkeypatch.setattr(runner.qa, "run_verification", _always_fail)
    result = await runner.start(_make_cmd("exec-test-cap-1", "thread-test-cap-1", inject_test_failure_once=False))
    assert "__interrupt__" not in result
    assert result["fix_attempts"] == 2
    assert result["final_status"] == "FAILED"
    assert result["current_stage"] == "FAILED"
    assert "Persistent compilation failure" in (result.get("error_message") or "")


@pytest.mark.asyncio
async def test_persistent_security_failure_is_bounded_and_never_infinite_loops(monkeypatch):
    """Persistent security gate failure must increment fix_attempts and terminate cleanly."""
    runner = ApexEngineeringWorkflowRunner(event_client=ControlPlaneEventClient(control_plane_url=""))
    runner.settings.agent_max_fix_loops = 2

    def _always_fail_sec(_changeset, _user_request):
        return SecurityScanReport(
            scanners_executed=["bandit", "gitleaks"],
            findings=[
                SecurityFindingItem(
                    scanner="gitleaks",
                    rule_id="SEC-HARDCODED-KEY",
                    severity="CRITICAL",
                    category="SECRET",
                    file_path="application.yml",
                    line_number=10,
                    title="Hardcoded API token detected",
                    description="Token literal found in config.",
                    remediation="Load token from environment variable.",
                    blocking=True,
                )
            ],
            critical_count=1,
            high_count=0,
            medium_count=0,
            low_count=0,
            passed_security_gate=False,
        )

    monkeypatch.setattr(runner.security, "run_security_audit", _always_fail_sec)
    result = await runner.start(_make_cmd("exec-sec-cap-1", "thread-sec-cap-1", inject_test_failure_once=False))
    assert "__interrupt__" not in result
    assert result["fix_attempts"] == 2
    assert result["final_status"] == "FAILED"
    assert "SEC-HARDCODED-KEY" in (result.get("error_message") or "")


@pytest.mark.asyncio
async def test_persistent_independent_review_rejection_is_bounded(monkeypatch):
    """Persistent reviewer rejection must increment fix_attempts and terminate cleanly."""
    runner = ApexEngineeringWorkflowRunner(event_client=ControlPlaneEventClient(control_plane_url=""))
    runner.settings.agent_max_fix_loops = 2

    def _always_reject_review(**_kwargs):
        return CodeReviewReport(
            author_agent_code="swe",
            reviewer_agent_code="reviewer",
            independent_review_enforced=True,
            verdict="CHANGES_REQUESTED",
            blocking_comments=["Missing transactional boundary on EmployeeService.update"],
            non_blocking_suggestions=[],
        )

    monkeypatch.setattr(runner.reviewer, "review_changeset", _always_reject_review)
    result = await runner.start(_make_cmd("exec-rev-cap-1", "thread-rev-cap-1", inject_test_failure_once=False))
    assert "__interrupt__" not in result
    assert result["fix_attempts"] == 2
    assert result["final_status"] == "FAILED"
    assert "transactional boundary" in (result.get("error_message") or "")


@pytest.mark.asyncio
async def test_human_rejection_ends_in_rejected_without_pr_or_deploy(tmp_path):
    cp_db = tmp_path / "reject_flow.sqlite3"
    runner = ApexEngineeringWorkflowRunner(
        event_client=ControlPlaneEventClient(control_plane_url=""),
        checkpoint_db_path=cp_db,
    )
    paused = await runner.start(_make_cmd("exec-reject-1", "thread-reject-1", inject_test_failure_once=False))
    assert "__interrupt__" in paused

    rejected = await runner.resume(
        ApprovalResumeCommand(
            execution_id="exec-reject-1",
            thread_id="thread-reject-1",
            approval_id="approval-rej-1",
            action_type="CREATE_PR",
            decision="REJECTED",
            decided_by="security-lead@apex.dev",
            comment="Hold until DB migration index review completes.",
        )
    )
    assert rejected["final_status"] == "REJECTED"
    assert rejected["current_stage"] == "REJECTED"
    assert "pr_result" not in rejected
    assert "deployment_result" not in rejected
    assert "security-lead@apex.dev" in (rejected.get("error_message") or "")


@pytest.mark.asyncio
async def test_duplicate_resume_after_restart_is_strictly_idempotent(tmp_path):
    """Re-delivering resume() across restarts must never re-create PR or re-deploy."""
    cp_db = tmp_path / "idempotent_resume.sqlite3"
    runner1 = ApexEngineeringWorkflowRunner(
        event_client=ControlPlaneEventClient(control_plane_url=""),
        checkpoint_db_path=cp_db,
    )
    paused = await runner1.start(_make_cmd("exec-idem-1", "thread-idem-1", inject_test_failure_once=False))
    assert "__interrupt__" in paused

    resume_cmd = ApprovalResumeCommand(
        execution_id="exec-idem-1",
        thread_id="thread-idem-1",
        approval_id="approval-idem-1",
        action_type="CREATE_PR",
        decision="APPROVED",
        decided_by="staff@apex.dev",
    )
    completed = await runner1.resume(resume_cmd)
    assert completed["final_status"] == "SUCCEEDED"
    original_pr = completed["pr_result"]

    # Brand-new runner instance simulating restart + duplicate webhook delivery
    pr_calls = 0
    events_replay = ControlPlaneEventClient(control_plane_url="")
    runner2 = ApexEngineeringWorkflowRunner(event_client=events_replay, checkpoint_db_path=cp_db)
    orig_create_pr = runner2.swe.create_pull_request

    async def _counting_create_pr(*args, **kwargs):
        nonlocal pr_calls
        pr_calls += 1
        return await orig_create_pr(*args, **kwargs)

    runner2.swe.create_pull_request = _counting_create_pr  # type: ignore[method-assign]
    replayed = await runner2.resume(resume_cmd)

    assert replayed["final_status"] == "SUCCEEDED"
    assert replayed["pr_result"] == original_pr
    assert pr_calls == 0
    assert len(events_replay.recorded_events) == 0

    with pytest.raises(ValueError, match="No persisted checkpoint"):
        await runner2.resume(
            ApprovalResumeCommand(
                execution_id="exec-missing",
                thread_id="thread-does-not-exist",
                approval_id="approval-missing",
                action_type="CREATE_PR",
                decision="APPROVED",
                decided_by="staff@apex.dev",
            )
        )
