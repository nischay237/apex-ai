from __future__ import annotations

import pytest

from app.agents.departments import IndependentReviewerAgent
from app.core.schemas import (
    ArchitectureDesign,
    CodeChangeSet,
    GeneratedFile,
    SecurityScanReport,
)
from app.core.schemas import TestRunReport as SandboxTestReport
from app.reliability.engine import (
    BudgetExceededError,
    ExecutionBudget,
    ReliabilityEngine,
    classify_failure,
)


def _passing_tests() -> SandboxTestReport:
    return SandboxTestReport(
        suite_type="UNIT",
        sandbox_mode="STATIC_VERIFICATION_NO_DOCKER",
        command_executed="mvn -o test",
        status="PASSED",
        total_tests=4,
        passed_tests=4,
        failed_tests=0,
        line_coverage_pct=90.0,
        branch_coverage_pct=84.0,
        duration_ms=50,
    )


def _clean_security() -> SecurityScanReport:
    return SecurityScanReport(
        scanners_executed=["semgrep", "gitleaks"],
        findings=[],
        critical_count=0,
        high_count=0,
        medium_count=0,
        low_count=0,
        passed_security_gate=True,
    )


def test_independent_reviewer_emits_line_level_comments_and_patch_suggestions():
    reviewer = IndependentReviewerAgent()
    changeset = CodeChangeSet(
        branch_name="apex/feat-review-test",
        commit_sha="abc123def456",
        workspace_dir="/tmp/ws",
        unified_diff="diff",
        files=[
            GeneratedFile(
                path="src/main/java/com/apex/web/EmployeeController.java",
                language="java",
                content=(
                    "package com.apex.web;\n"
                    "import com.apex.repository.EmployeeRepository;\n"
                    "public class EmployeeController {\n"
                    "  void sync(java.util.List<Long> ids) {\n"
                    "    for (Long id : ids) {\n"
                    "      repo.findById(id);\n"
                    "    }\n"
                    "    try { Thread.sleep(100); } catch (Exception e) {}\n"
                    "  }\n"
                    "}\n"
                ),
            ),
            GeneratedFile(
                path="src/main/java/com/apex/security/SecurityConfig.java",
                language="java",
                content=(
                    "public class SecurityConfig {\n"
                    "  void configure() {\n"
                    "    http.authorizeHttpRequests(a -> a.anyRequest().permitAll());\n"
                    "  }\n"
                    "}\n"
                ),
            ),
            GeneratedFile(
                path="src/main/resources/application.yml",
                language="yaml",
                content="spring:\n  jpa:\n    hibernate:\n      ddl-auto: update\n",
            ),
            GeneratedFile(
                path="src/main/java/com/apex/repo/QueryHelper.java",
                language="java",
                content='String q = "SELECT * FROM employees WHERE email = " + userEmail;\n',
            ),
            GeneratedFile(
                path="src/test/java/com/apex/EmployeeControllerTest.java",
                language="java",
                content="class EmployeeControllerTest {}\n",
            ),
        ],
    )
    arch = ArchitectureDesign(
        adr_title="ADR-001 Employee API",
        service_boundaries=["Controller -> Service -> Repository"],
        data_model_invariants=["Flyway manages schema"],
        security_boundaries=["JWT Bearer required"],
        risk_tier="MEDIUM",
    )
    report = reviewer.review_changeset(
        author_agent_code="swe",
        changeset=changeset,
        test_report=_passing_tests(),
        security_report=_clean_security(),
        architecture=arch,
        repo_graph_report={
            "circular_dependencies": [["a.py", "b.py", "a.py"]],
            "breaking_api_changes": [{"file_path": "api.py", "line_number": 12, "symbol": "get_employee", "reason": "Removed required parameter"}],
        },
    )

    assert report.verdict == "CHANGES_REQUESTED"
    assert report.independent_review_enforced is True
    rules = {c.rule_id: c for c in report.line_comments}
    assert "REV-SEC-PERMIT-ALL" in rules
    assert rules["REV-SEC-PERMIT-ALL"].line_number == 3
    assert ".authenticated()" in (rules["REV-SEC-PERMIT-ALL"].suggested_patch or "")
    assert "REV-SEC-SQLI" in rules
    assert "REV-ARCH-DDL-AUTO" in rules
    assert rules["REV-ARCH-DDL-AUTO"].suggested_patch == "ddl-auto: validate"
    assert "REV-ARCH-LAYER-LEAK" in rules
    assert "REV-PERF-N-PLUS-ONE" in rules
    assert "REV-PERF-BLOCKING-SLEEP" in rules
    assert "REV-MAINT-EMPTY-CATCH" in rules
    assert "REV-ARCH-CIRCULAR-DEP" in rules
    assert "REV-ARCH-BREAKING-API" in rules
    assert set(report.category_scores.keys()) == {"architecture", "security", "performance", "maintainability", "testing"}
    assert report.category_scores["security"] < 0.6
    assert len(report.decision_trace) >= 2


def test_independent_reviewer_enforces_deterministic_test_gate_before_approval():
    reviewer = IndependentReviewerAgent()
    clean_cs = CodeChangeSet(
        branch_name="apex/feat-clean",
        commit_sha="111222333",
        workspace_dir="/tmp/ws",
        unified_diff="diff",
        files=[
            GeneratedFile(path="Dockerfile", language="dockerfile", content="FROM eclipse-temurin:21-jre\nUSER 10001:10001\n"),
            GeneratedFile(path="src/test/AppTest.java", language="java", content="@Test void ok() {}\n"),
        ],
    )
    failing_tests = _passing_tests().model_copy(update={"status": "FAILED", "failed_tests": 1, "passed_tests": 3})
    report = reviewer.review_changeset(
        author_agent_code="swe",
        changeset=clean_cs,
        test_report=failing_tests,
        security_report=_clean_security(),
    )
    assert report.deterministic_gates_passed is False
    assert report.verdict == "CHANGES_REQUESTED"


@pytest.mark.asyncio
async def test_reliability_failure_classification_fails_fast_on_deterministic_errors_and_retries_transient():
    rel = ReliabilityEngine()
    rel.get_or_create("exec-rel-1", ExecutionBudget(max_iterations=5, timeout_seconds=30))

    assert classify_failure(TimeoutError("upstream timed out")) == "TRANSIENT_TIMEOUT"
    assert classify_failure(RuntimeError("HTTP 429 rate limit exceeded")) == "TRANSIENT_RATE_LIMIT"
    assert classify_failure(ValueError("invalid schema field")) == "DETERMINISTIC_LOGIC"
    assert classify_failure(PermissionError("path denied")) == "POLICY_DENIED"
    assert classify_failure(BudgetExceededError("over budget")) == "BUDGET_EXCEEDED"

    # Deterministic ValueError MUST fail fast on attempt 1 (zero wasted retries)
    logic_calls = 0

    async def _bad_logic():
        nonlocal logic_calls
        logic_calls += 1
        raise ValueError("bad JSON payload")

    with pytest.raises(ValueError, match="bad JSON"):
        await rel.execute_with_backoff("exec-rel-1", _bad_logic, is_idempotent=True, max_attempts=3, base_delay_seconds=0.01)
    assert logic_calls == 1

    # Transient rate limit MUST retry and succeed
    flaky_calls = 0

    async def _flaky_llm():
        nonlocal flaky_calls
        flaky_calls += 1
        if flaky_calls < 2:
            raise RuntimeError("HTTP 429 rate limit exceeded")
        return {"ok": True}

    res = await rel.execute_with_backoff("exec-rel-1", _flaky_llm, is_idempotent=True, max_attempts=3, base_delay_seconds=0.01)
    assert res == {"ok": True}
    assert flaky_calls == 2

    rel.record_decision("exec-rel-1", "INDEPENDENT_CODE_REVIEW", "reviewer", "APPROVED", "All gates passed")
    summary = rel.get_execution_summary("exec-rel-1")
    assert summary["retry_count"] == 1
    assert "DETERMINISTIC_LOGIC" in summary["failure_categories"]
    assert "TRANSIENT_RATE_LIMIT" in summary["failure_categories"]
    assert len(summary["decision_trace"]) == 1
