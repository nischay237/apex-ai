from app.intelligence.repo_graph import RepositoryGraphStore
from app.reliability.delivery_pipeline import (
    analyze_performance_and_db_safety,
    generate_safe_fix_proposal,
    run_automated_verification,
    run_root_cause_analysis,
    simulate_change_impact,
)
from app.security.engine import SecurityScannerRunner


def test_phase2_rca_requests_more_info_when_evidence_insufficient() -> None:
    res = run_root_cause_analysis(
        organization_id="org-1",
        title="Something broke",
        description="",
        affected_service="",
        recent_logs=[],
    )
    assert res["status"] == "INSUFFICIENT_EVIDENCE"
    assert res["needs_more_information"] is True
    assert len(res["missing_evidence"]) >= 2
    assert res["hypotheses"] == []


def test_phase2_rca_separates_confirmed_facts_from_hypotheses() -> None:
    res = run_root_cause_analysis(
        organization_id="org-1",
        title="JWT 401 spike after key rotation",
        description="Users receiving HTTP 401 on /api/v1/employees",
        affected_service="apex-control-plane",
        recent_logs=["WARN JwtAuthenticationProvider - kid=v2 not found in JWK set"],
    )
    assert res["status"] == "SUCCESS"
    assert len(res["confirmed_facts"]) >= 4
    assert len(res["hypotheses"]) >= 1
    assert 0.5 <= res["hypotheses"][0]["confidence"] <= 1.0
    assert res["file_references"]


def test_phase3_impact_simulator_reuses_ast_repo_graph() -> None:
    store = RepositoryGraphStore()
    files = {
        "backend/src/main/java/com/apexai/platform/config/JwtService.java": (
            "package com.apexai.platform.config;\npublic class JwtService { public boolean isActiveKey(String k){return true;} }\n"
        ),
        "backend/src/main/java/com/apexai/platform/web/AuthController.java": (
            "package com.apexai.platform.web;\nimport com.apexai.platform.config.JwtService;\npublic class AuthController {}\n"
        ),
    }
    res = simulate_change_impact(
        organization_id="org-1",
        repository_id="repo-1",
        target_files=["backend/src/main/java/com/apexai/platform/config/JwtService.java"],
        files_content=files,
        graph_store=store,
    )
    assert res["blast_radius"] in ("MEDIUM", "HIGH")
    assert "backend/src/main/java/com/apexai/platform/config/JwtService.java" in res["affected_modules"]
    assert len(res["breaking_changes"]) >= 1
    assert len(res["recommended_tests"]) >= 1


def test_phase4_safe_fix_generator_creates_reviewable_diff_and_blocks_main() -> None:
    res = generate_safe_fix_proposal(
        incident_id="inc-12345678",
        title="JWT 401 spike",
        root_cause="JWT key rotation mismatch",
        target_files=["backend/src/main/java/com/apexai/platform/config/JwtService.java"],
        scanner=SecurityScannerRunner(),
    )
    assert res["protected_main_blocked"] is True
    assert res["requires_human_approval"] is True
    assert res["branch"].startswith("apex/fix-")
    assert res["security_scan_passed"] is True
    assert len(res["patches"]) == 1
    assert "@@" in res["patches"][0]["unified_diff"]


def test_phase5_verification_engine_blocks_test_weakening_and_caps_retries() -> None:
    blocked = run_automated_verification(
        unified_diff="+@Disabled\n-@Test\n+assert True",
        target_tests=["mvn -B test"],
        max_attempts=2,
    )
    assert blocked["status"] == "BLOCKED"
    assert blocked["test_integrity_passed"] is False
    assert len(blocked["integrity_violations"]) >= 2

    healed = run_automated_verification(
        unified_diff="- return false;\n+ return true;",
        target_tests=["mvn -B test -Dtest=SecurityAndCryptoUnitTest"],
        max_attempts=2,
        simulate_first_attempt_failure=True,
    )
    assert healed["status"] == "SUCCESS"
    assert healed["attempts_used"] == 2
    assert healed["attempts"][0]["status"] == "FAILED"
    assert healed["attempts"][1]["status"] == "PASSED"


def test_phase6_performance_regression_and_destructive_sql_detection() -> None:
    res = analyze_performance_and_db_safety(
        before_metrics={"p95_ms": 100.0, "p99_ms": 200.0, "error_rate": 0.001},
        after_metrics={"p95_ms": 180.0, "p99_ms": 340.0, "error_rate": 0.02},
        migration_sql="ALTER TABLE users DROP COLUMN legacy_token;\nALTER TABLE incidents ADD COLUMN region VARCHAR(32) NOT NULL;",
    )
    assert res["status"] == "BLOCKED"
    assert len(res["performance_regressions"]) == 3
    assert res["database_safety"]["has_destructive_changes"] is True
    assert res["database_safety"]["rollback_plan_present"] is False

    unconfigured = analyze_performance_and_db_safety(migration_sql="-- rollback: DROP INDEX idx_x;\nCREATE INDEX idx_x ON t(a);")
    assert unconfigured["benchmark_status"] == "NOT_CONFIGURED"
    assert unconfigured["sample_data"] is False
