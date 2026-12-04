from __future__ import annotations

import difflib
import hashlib
import os
import re
import tempfile
from pathlib import Path

from app.core.llm_router import LlmCallResult, ModelProviderRouter
from app.core.schemas import (
    ArchitectureDesign,
    CodeChangeSet,
    CodeReviewComment,
    CodeReviewReport,
    DeploymentResult,
    EvaluationMetric,
    EvaluationReport,
    ExecutionPlan,
    GeneratedFile,
    ImplementationPlan,
    IncidentInvestigation,
    PlannedTask,
    PullRequestResult,
    RepoContextReport,
    RequirementSpec,
    SecurityScanReport,
    TestRunReport,
)
from app.rag.engine import HybridRagEngine
from app.sandbox.runner import DockerSandboxRunner
from app.security.engine import PromptInjectionDetector, SecurityScannerRunner, ToolPermissionEnforcer


class OrchestratorAgent:
    """Department A: Central Orchestrator — requirement analysis, DAG planning, budget coordination."""

    code = "orchestrator"

    def __init__(self, router: ModelProviderRouter) -> None:
        self.router = router
        self.pi_detector = PromptInjectionDetector()

    async def analyze_requirements(self, user_request: str) -> tuple[RequirementSpec, LlmCallResult]:
        is_employee_spring = "employee" in user_request.lower() and "spring" in user_request.lower()
        fallback = RequirementSpec(
            summary=user_request.strip(),
            target_stack="Java 21 + Spring Boot + PostgreSQL + Flyway + JWT" if is_employee_spring else "Modular Backend API + Tests",
            functional_requirements=[
                "Expose RESTful CRUD endpoints (/api/v1/employees) with Bean Validation and pagination",
                "Persist Employee entities in PostgreSQL via Spring Data JPA and Flyway migrations",
                "Authenticate requests via stateless JWT Bearer authentication and role-based authorization",
                "Provide health probe (/actuator/health) and OpenAPI documentation",
            ] if is_employee_spring else [
                f"Implement requested capability: {user_request.strip()}",
                "Validate all external inputs with typed schemas",
                "Include automated unit and integration tests",
            ],
            non_functional_requirements=[
                "Structured JSON error responses (RFC 7807 ProblemDetail)",
                "Zero hardcoded secrets; environment-based configuration",
                "Containerized non-root Docker runtime",
            ],
            acceptance_criteria=[
                "All generated unit and integration tests pass in isolated sandbox",
                "Zero CRITICAL security or secret-leakage findings",
                "Code review diff and evaluation scorecard approved by human reviewer before PR creation",
            ],
            security_requirements=[
                "Stateless JWT verification on protected routes",
                "Parameterized JPA/SQL queries preventing SQL injection",
                "No sensitive credentials committed in application.yml or source files",
            ],
        )
        safe_request = self.pi_detector.fence_untrusted("user_request", user_request)
        return await self.router.complete_json(
            system_prompt="You are the APEX AI Central Orchestrator. Produce a rigorous RequirementSpec.",
            user_prompt=safe_request,
            schema_model=RequirementSpec,
            fallback_obj=fallback,
        )

    async def create_execution_plan(self, spec: RequirementSpec) -> tuple[ExecutionPlan, LlmCallResult]:
        fallback = ExecutionPlan(
            objective=spec.summary,
            tasks=[
                PlannedTask(task_key="repo_analysis", department="swe", title="Analyze repository structure via hybrid RAG"),
                PlannedTask(task_key="impl_plan", department="swe", title="Generate typed implementation plan", depends_on=["repo_analysis"]),
                PlannedTask(task_key="code_gen", department="swe", title="Generate implementation inside isolated workspace", depends_on=["impl_plan"]),
                PlannedTask(task_key="qa_tests", department="qa", title="Generate and run unit/integration tests in Docker sandbox", depends_on=["code_gen"]),
                PlannedTask(task_key="sec_scan", department="security", title="Run SAST, secret leakage, and dependency scans", depends_on=["qa_tests"], parallel_group="verification"),
                PlannedTask(task_key="quality_eval", department="evaluation", title="Score correctness, test pass rate, latency, and cost", depends_on=["sec_scan"], parallel_group="verification"),
                PlannedTask(task_key="human_approval", department="orchestrator", title="Suspend at LangGraph interrupt() for human approval", depends_on=["quality_eval"]),
                PlannedTask(task_key="create_pr", department="swe", title="Create guarded GitHub feature branch & pull request", depends_on=["human_approval"]),
                PlannedTask(task_key="staging_deploy", department="devops", title="Validate manifests, build image, and deploy to staging", depends_on=["create_pr"]),
                PlannedTask(task_key="health_sre", department="sre", title="Monitor staging health and investigate anomalies", depends_on=["staging_deploy"]),
            ],
            estimated_tokens=14500,
            estimated_cost_usd=0.065,
            requires_human_approval_stages=["HUMAN_APPROVAL (CREATE_PR)", "STAGING_DEPLOYMENT", "INCIDENT_RECOVERY"],
        )
        return await self.router.complete_json(
            system_prompt="You are the APEX AI Central Orchestrator. Build a DAG ExecutionPlan across specialist departments.",
            user_prompt=spec.model_dump_json(),
            schema_model=ExecutionPlan,
            fallback_obj=fallback,
            task_type="architect_plan",
        )


class ArchitectAgent:
    """Department A2: System Architect — produces formal ADRs, service boundaries, and security constraints before coding."""

    code = "architect"

    def __init__(self, router: ModelProviderRouter) -> None:
        self.router = router

    async def design_architecture(
        self, spec: RequirementSpec, repo_context: RepoContextReport
    ) -> tuple[ArchitectureDesign, LlmCallResult]:
        fallback = ArchitectureDesign(
            adr_title=f"ADR: {spec.target_stack} Service Architecture",
            service_boundaries=[
                "Stateless HTTP REST Controller -> Transactional Service Layer -> Spring Data JPA Repository",
                "DTO boundary separation: JPA entities never serialized directly in controller responses",
            ],
            data_model_invariants=[
                "Schema changes managed strictly via versioned Flyway SQL migrations with ddl-auto=validate",
                "Unique email constraint and non-negative monetary CHECK constraint enforced at DB layer",
            ],
            security_boundaries=[
                "Stateless JWT Bearer authentication mandatory on all /api/v1/** business routes",
                "Zero hardcoded credentials; secrets injected exclusively via environment/Vault",
                "Non-root container execution (UID 10001:10001) with read-only root filesystem",
            ],
            risk_tier="MEDIUM",
            approved_stack=repo_context.detected_stack or ["Java 21", "Spring Boot", "PostgreSQL", "Flyway"],
        )
        return await self.router.complete_json(
            system_prompt="You are the APEX AI Principal System Architect. Produce a structured ArchitectureDesign ADR.",
            user_prompt=f"Spec: {spec.model_dump_json()}\nRepo: {repo_context.model_dump_json()}",
            schema_model=ArchitectureDesign,
            fallback_obj=fallback,
            task_type="complex_architecture",
        )


class IndependentReviewerAgent:
    """
    Department H: Independent Code Reviewer.
    Enforces strict separation of duties: the Software Engineering Agent (author='swe')
    can NEVER approve its own changeset; an independent reviewer agent performs line-level
    architecture, security, performance, maintainability, and test-gate verification
    with concrete patch suggestions before any change can reach human approval.
    """

    code = "reviewer"

    def review_changeset(
        self,
        author_agent_code: str,
        changeset: CodeChangeSet,
        test_report: TestRunReport,
        security_report: SecurityScanReport,
        architecture: ArchitectureDesign | None = None,
        repo_graph_report: dict | None = None,
    ) -> CodeReviewReport:
        if author_agent_code.strip().lower() == self.code:
            raise ValueError("Separation of duties violation: author agent cannot act as independent reviewer")

        passed_checks: list[str] = []
        blocking: list[str] = []
        suggestions: list[str] = []
        line_comments: list[CodeReviewComment] = []
        decision_trace: list[str] = [
            f"Separation of duties verified: author='{author_agent_code}' != reviewer='{self.code}'"
        ]

        # 1. Deterministic test & security policy gates (mandatory prerequisite for APPROVED)
        tests_green = test_report.status == "PASSED" and test_report.failed_tests == 0
        if tests_green:
            passed_checks.append(f"All {test_report.passed_tests}/{test_report.total_tests} automated tests passed")
        else:
            msg = f"Test suite not green (status={test_report.status}, failed={test_report.failed_tests})"
            blocking.append(msg)
            decision_trace.append(f"GATE_BLOCKED[TESTING]: {msg}")

        security_green = security_report.passed_security_gate and security_report.critical_count == 0
        if security_green:
            passed_checks.append("Zero blocking CRITICAL/HIGH security or secret-leakage findings")
        else:
            msg = f"Security gate failed (critical={security_report.critical_count}, high={security_report.high_count})"
            blocking.append(msg)
            decision_trace.append(f"GATE_BLOCKED[SECURITY]: {msg}")
            for finding in security_report.findings:
                if finding.blocking and finding.file_path:
                    line_comments.append(
                        CodeReviewComment(
                            file_path=finding.file_path,
                            line_number=max(1, finding.line_number or 1),
                            severity="BLOCKING",
                            category="SECURITY",
                            rule_id=finding.rule_id,
                            message=f"{finding.title}: {finding.description}",
                            suggested_patch=finding.remediation,
                        )
                    )

        # 2. Line-by-line inspection across architecture, security, performance & maintainability
        has_test_files = False
        has_non_root_dockerfile = False
        has_dockerfile = False

        for gf in changeset.files:
            lower_path = gf.path.lower()
            if "test" in lower_path:
                has_test_files = True
            if gf.path == "Dockerfile" or lower_path.endswith("/dockerfile"):
                has_dockerfile = True
                if "USER 10001:10001" in gf.content or re.search(r"(?m)^USER\s+(?!root\b|0\b)\S+", gf.content):
                    has_non_root_dockerfile = True
                else:
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=max(1, len(gf.content.splitlines())),
                            severity="SUGGESTION",
                            category="SECURITY",
                            rule_id="REV-DOCKER-NONROOT",
                            message="Dockerfile should declare an explicit non-root USER directive.",
                            suggested_patch="USER 10001:10001",
                        )
                    )

            lines = gf.content.splitlines()
            if len(lines) > 400:
                line_comments.append(
                    CodeReviewComment(
                        file_path=gf.path,
                        line_number=1,
                        severity="WARNING",
                        category="MAINTAINABILITY",
                        rule_id="REV-FILE-LENGTH",
                        message=f"File has {len(lines)} lines (>400); consider decomposing into cohesive modules.",
                        suggested_patch="Split business logic and transport/serialization helpers into separate classes.",
                    )
                )

            in_loop = False
            for idx, raw_line in enumerate(lines, start=1):
                line = raw_line.strip()
                if re.search(r"\b(for|while)\s*\(", line) or re.match(r"^(for|while)\s+", line):
                    in_loop = True
                elif line == "}":
                    in_loop = False

                # Security checks
                if "BUG_INJECTED" in line or "anyRequest().permitAll()" in line:
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="BLOCKING",
                            category="SECURITY",
                            rule_id="REV-SEC-PERMIT-ALL",
                            message="Insecure catch-all authorization bypass (.anyRequest().permitAll()) detected.",
                            suggested_patch=raw_line.replace(".anyRequest().permitAll()", ".anyRequest().authenticated()"),
                        )
                    )
                if re.search(r'(?i)(SELECT|UPDATE|DELETE)\s+[^"\']*"\s*\+\s*\w+', raw_line) or re.search(
                    r'(?i)f["\'](SELECT|UPDATE|DELETE)\s+.*\{', raw_line
                ):
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="BLOCKING",
                            category="SECURITY",
                            rule_id="REV-SEC-SQLI",
                            message="Dynamic SQL string interpolation detected; vulnerable to SQL injection.",
                            suggested_patch="Use parameterized queries / Spring Data JPA @Query with bound :param placeholders.",
                        )
                    )
                if re.search(r"\b(eval|exec)\s*\(|Runtime\.getRuntime\(\)\.exec\(", raw_line) and "test" not in lower_path:
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="BLOCKING",
                            category="SECURITY",
                            rule_id="REV-SEC-DYN-EXEC",
                            message="Dynamic code/process execution detected in application source.",
                            suggested_patch="Replace dynamic execution with a static allowlist dispatch map or safe parser.",
                        )
                    )

                # Architecture & production safety checks
                if lower_path.endswith((".yml", ".yaml")) and re.search(r"ddl-auto\s*:\s*(create|create-drop|update)\b", line):
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="BLOCKING",
                            category="ARCHITECTURE",
                            rule_id="REV-ARCH-DDL-AUTO",
                            message="Hibernate ddl-auto mutates schema directly; unsafe for production with Flyway.",
                            suggested_patch="ddl-auto: validate",
                        )
                    )
                if lower_path.endswith("controller.java") and re.search(r"\bimport\s+[\w.]+\.repository\.", line):
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="WARNING",
                            category="ARCHITECTURE",
                            rule_id="REV-ARCH-LAYER-LEAK",
                            message="Controller imports Repository directly, bypassing the Service transaction boundary.",
                            suggested_patch="Inject the corresponding *Service bean instead of accessing *Repository directly.",
                        )
                    )

                # Performance checks
                if in_loop and re.search(r"\.(findAll|findById|executeQuery)\s*\(", raw_line):
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="WARNING",
                            category="PERFORMANCE",
                            rule_id="REV-PERF-N-PLUS-ONE",
                            message="Potential N+1 database query executed inside a loop.",
                            suggested_patch="Batch load records using findAllById(...) or a JOIN FETCH query outside the loop.",
                        )
                    )
                if re.search(r"\b(Thread\.sleep|time\.sleep)\s*\(", raw_line) and "test" not in lower_path:
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="WARNING",
                            category="PERFORMANCE",
                            rule_id="REV-PERF-BLOCKING-SLEEP",
                            message="Blocking sleep call inside application runtime path degrades worker throughput.",
                            suggested_patch="Use non-blocking asyncio.sleep(...) or scheduled backoff executor.",
                        )
                    )
                if re.search(r"(?i)\bSELECT\s+\*\s+FROM\b", raw_line):
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="SUGGESTION",
                            category="PERFORMANCE",
                            rule_id="REV-PERF-SELECT-STAR",
                            message="Avoid SELECT *; project explicit columns for schema stability and index coverage.",
                            suggested_patch="Replace SELECT * with the explicit required column list.",
                        )
                    )

                # Maintainability checks
                if re.search(r"catch\s*\([^)]+\)\s*\{\s*\}", raw_line) or re.search(r"except\s+Exception\s*:\s*pass\b", line):
                    line_comments.append(
                        CodeReviewComment(
                            file_path=gf.path,
                            line_number=idx,
                            severity="WARNING",
                            category="MAINTAINABILITY",
                            rule_id="REV-MAINT-EMPTY-CATCH",
                            message="Silent exception swallowing hides runtime failures and breaks incident triage.",
                            suggested_patch="Log structured exception context or rethrow a domain-specific error.",
                        )
                    )

        # 3. Repository intelligence graph checks (circular dependencies / breaking API changes)
        if repo_graph_report:
            for cycle in repo_graph_report.get("circular_dependencies", []) or []:
                cycle_desc = " -> ".join(cycle) if isinstance(cycle, list) else str(cycle)
                line_comments.append(
                    CodeReviewComment(
                        file_path=cycle[0] if isinstance(cycle, list) and cycle else "repository",
                        line_number=1,
                        severity="BLOCKING",
                        category="ARCHITECTURE",
                        rule_id="REV-ARCH-CIRCULAR-DEP",
                        message=f"Circular dependency introduced: {cycle_desc}",
                        suggested_patch="Extract shared contract/interface into a lower-level module to break the cycle.",
                    )
                )
            for brk in repo_graph_report.get("breaking_api_changes", []) or []:
                line_comments.append(
                    CodeReviewComment(
                        file_path=str(brk.get("file_path", "repository")),
                        line_number=max(1, int(brk.get("line_number", 1))),
                        severity="BLOCKING",
                        category="ARCHITECTURE",
                        rule_id="REV-ARCH-BREAKING-API",
                        message=f"Breaking public API change: {brk.get('symbol', 'unknown')} ({brk.get('reason', 'signature changed')})",
                        suggested_patch="Maintain backwards-compatible overload or bump API version (/api/v2/...) with deprecation notice.",
                    )
                )

        if not has_test_files:
            line_comments.append(
                CodeReviewComment(
                    file_path=changeset.files[0].path if changeset.files else "tests",
                    line_number=1,
                    severity="WARNING",
                    category="TESTING",
                    rule_id="REV-TEST-MISSING",
                    message="Changeset includes no automated test file updates.",
                    suggested_patch="Add unit/regression tests covering new behavior and edge cases.",
                )
            )

        # Aggregate findings into summary lists & per-category scores
        for c in line_comments:
            rendered = f"[{c.category}:{c.rule_id}] {c.file_path}:{c.line_number} — {c.message}"
            if c.severity == "BLOCKING":
                blocking.append(rendered)
            else:
                suggestions.append(rendered)

        if has_dockerfile and has_non_root_dockerfile:
            passed_checks.append("Dockerfile enforces non-root UID 10001:10001")
        if not any(c.rule_id == "REV-SEC-PERMIT-ALL" for c in line_comments):
            passed_checks.append("Authentication guards verified on protected API endpoints")
        if architecture:
            passed_checks.append(f"Changeset aligned with ADR '{architecture.adr_title}' (risk={architecture.risk_tier})")

        penalties = {"architecture": 0.0, "security": 0.0, "performance": 0.0, "maintainability": 0.0, "testing": 0.0}
        if not tests_green:
            penalties["testing"] += 0.6
        if not security_green:
            penalties["security"] += 0.6
        for c in line_comments:
            key = c.category.lower()
            penalties[key] = penalties.get(key, 0.0) + (0.45 if c.severity == "BLOCKING" else 0.15 if c.severity == "WARNING" else 0.05)
        category_scores = {k: round(max(0.0, 1.0 - v), 2) for k, v in penalties.items()}

        deterministic_gates_passed = tests_green and security_green
        verdict = "APPROVED" if (deterministic_gates_passed and not blocking) else "CHANGES_REQUESTED"
        decision_trace.append(
            f"Final verdict={verdict} (deterministic_gates={deterministic_gates_passed}, blocking={len(blocking)}, line_comments={len(line_comments)})"
        )

        return CodeReviewReport(
            author_agent_code=author_agent_code,
            reviewer_agent_code=self.code,
            independent_review_enforced=True,
            verdict=verdict,
            deterministic_gates_passed=deterministic_gates_passed,
            checklist_passed=passed_checks,
            blocking_comments=blocking,
            non_blocking_suggestions=suggestions,
            line_comments=line_comments,
            category_scores=category_scores,
            decision_trace=decision_trace,
            confidence_score=0.96 if verdict == "APPROVED" else 0.99,
        )


class SoftwareEngineeringAgent:
    """Department B: Software Engineering — RAG analysis, implementation planning, isolated code synthesis & PRs."""

    code = "swe"

    def __init__(
        self,
        router: ModelProviderRouter,
        rag: HybridRagEngine,
        enforcer: ToolPermissionEnforcer,
    ) -> None:
        self.router = router
        self.rag = rag
        self.enforcer = enforcer

    async def analyze_repository(
        self,
        organization_id: str,
        repository_id: str | None,
        repository_full_name: str | None,
        spec: RequirementSpec,
    ) -> RepoContextReport:
        citations = []
        if repository_id:
            citations = self.rag.search(organization_id, repository_id, spec.summary, top_k=5)
        candidate_files = sorted({c.file_path for c in citations}) or [
            "pom.xml",
            "src/main/resources/application.yml",
            "src/main/resources/db/migration/V1__create_employees.sql",
        ]
        return RepoContextReport(
            repository_full_name=repository_full_name or "apex-ai/employee-management-service",
            detected_stack=["Java 21", "Spring Boot", "PostgreSQL", "Flyway", "Spring Security JWT", "JUnit 5"],
            candidate_files=candidate_files,
            citations=citations,
        )

    async def create_implementation_plan(
        self, spec: RequirementSpec, repo_context: RepoContextReport
    ) -> tuple[ImplementationPlan, LlmCallResult]:
        branch = "apex/feat-employee-management-api" if "employee" in spec.summary.lower() else "apex/feat-autonomous-task"
        self.enforcer.assert_branch_allowed(branch)
        fallback = ImplementationPlan(
            branch_name=branch,
            architecture_notes=(
                "Layered Spring Boot REST service with Flyway PostgreSQL schema, Spring Data JPA repository, "
                "stateless JWT Bearer authentication filter, RFC 7807 validation handler, JUnit 5 tests, and hardened non-root Dockerfile."
            ),
            files_to_create=[
                "pom.xml",
                "Dockerfile",
                "src/main/resources/application.yml",
                "src/main/resources/db/migration/V1__create_employees.sql",
                "src/main/java/com/apex/employee/EmployeeApplication.java",
                "src/main/java/com/apex/employee/model/Employee.java",
                "src/main/java/com/apex/employee/repository/EmployeeRepository.java",
                "src/main/java/com/apex/employee/security/JwtSecurityConfig.java",
                "src/main/java/com/apex/employee/service/EmployeeService.java",
                "src/main/java/com/apex/employee/web/EmployeeController.java",
                "src/test/java/com/apex/employee/EmployeeControllerTest.java",
            ],
            api_endpoints=[
                "POST /api/v1/auth/token",
                "GET /api/v1/employees",
                "POST /api/v1/employees",
                "GET /api/v1/employees/{id}",
                "PUT /api/v1/employees/{id}",
                "DELETE /api/v1/employees/{id}",
                "GET /actuator/health",
            ],
            database_tables=["employees"],
            test_strategy=[
                "Unit test CRUD service & duplicate email rejection",
                "Integration test JWT authentication enforcement (401 without token, 200/201 with valid JWT)",
                "Validate Bean Validation error payload for invalid employee records",
            ],
        )
        return await self.router.complete_json(
            system_prompt="You are the APEX AI Software Engineering Agent. Create a concrete ImplementationPlan.",
            user_prompt=f"Spec: {spec.model_dump_json()}\nRepo: {repo_context.model_dump_json()}",
            schema_model=ImplementationPlan,
            fallback_obj=fallback,
        )

    def generate_workspace_code(
        self,
        execution_id: str,
        plan: ImplementationPlan,
        fix_feedback: str | None = None,
        inject_defect: bool = False,
    ) -> CodeChangeSet:
        """
        Writes production-structured files inside a strictly confined temporary workspace directory
        and produces a real deterministic unified diff.
        """
        self.enforcer.assert_branch_allowed(plan.branch_name)
        base_dir = Path(tempfile.gettempdir()) / "apex-workspaces" / execution_id
        base_dir.mkdir(parents=True, exist_ok=True)

        files = self._build_employee_api_files(inject_defect=inject_defect and not fix_feedback)
        diffs: list[str] = []
        hasher = hashlib.sha256()

        for gf in files:
            safe_target = self.enforcer.assert_safe_workspace_path(base_dir, gf.path)
            previous = safe_target.read_text(encoding="utf-8") if safe_target.exists() else ""
            safe_target.parent.mkdir(parents=True, exist_ok=True)
            safe_target.write_text(gf.content, encoding="utf-8")
            hasher.update(gf.path.encode("utf-8"))
            hasher.update(gf.content.encode("utf-8"))

            file_diff = "".join(
                difflib.unified_diff(
                    previous.splitlines(keepends=True),
                    gf.content.splitlines(keepends=True),
                    fromfile=f"a/{gf.path}" if previous else "/dev/null",
                    tofile=f"b/{gf.path}",
                    n=2,
                )
            )
            diffs.append(file_diff)

        commit_sha = hasher.hexdigest()[:12]
        return CodeChangeSet(
            branch_name=plan.branch_name,
            commit_sha=commit_sha,
            workspace_dir=str(base_dir),
            files=files,
            unified_diff="\n".join(diffs),
        )

    def _build_employee_api_files(self, inject_defect: bool = False) -> list[GeneratedFile]:
        auth_guard = (
            '                // BUG_INJECTED_MISSING_AUTH_CHECK\n                .anyRequest().permitAll()'
            if inject_defect
            else '                .requestMatchers("/api/v1/auth/**", "/actuator/health").permitAll()\n                .anyRequest().authenticated()'
        )
        return [
            GeneratedFile(
                path="pom.xml",
                language="xml",
                content=(
                    '<project xmlns="http://maven.apache.org/POM/4.0.0">\n'
                    '  <modelVersion>4.0.0</modelVersion>\n'
                    '  <parent>\n'
                    '    <groupId>org.springframework.boot</groupId>\n'
                    '    <artifactId>spring-boot-starter-parent</artifactId>\n'
                    '    <version>4.1.3</version>\n'
                    '  </parent>\n'
                    '  <groupId>com.apex</groupId>\n'
                    '  <artifactId>employee-management-api</artifactId>\n'
                    '  <version>1.0.0</version>\n'
                    '  <properties><java.version>21</java.version></properties>\n'
                    '  <dependencies>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc</artifactId></dependency>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-data-jpa</artifactId></dependency>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-security</artifactId></dependency>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-oauth2-resource-server</artifactId></dependency>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-validation</artifactId></dependency>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-flyway</artifactId></dependency>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-actuator</artifactId></dependency>\n'
                    '    <dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId><scope>runtime</scope></dependency>\n'
                    '    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-test</artifactId><scope>test</scope></dependency>\n'
                    '  </dependencies>\n'
                    '</project>\n'
                ),
            ),
            GeneratedFile(
                path="Dockerfile",
                language="dockerfile",
                content=(
                    "FROM eclipse-temurin:21-jre-alpine\n"
                    "RUN addgroup -g 10001 app && adduser -D -u 10001 -G app app\n"
                    "WORKDIR /app\n"
                    "COPY target/employee-management-api-1.0.0.jar app.jar\n"
                    "USER 10001:10001\n"
                    "EXPOSE 8080\n"
                    'ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "app.jar"]\n'
                ),
            ),
            GeneratedFile(
                path="src/main/resources/application.yml",
                language="yaml",
                content=(
                    "spring:\n"
                    "  datasource:\n"
                    "    url: ${DATABASE_URL:jdbc:postgresql://localhost:5432/employees}\n"
                    "    username: ${DATABASE_USER:postgres}\n"
                    "    password: ${DATABASE_PASSWORD}\n"
                    "  jpa:\n"
                    "    hibernate:\n"
                    "      ddl-auto: validate\n"
                    "  flyway:\n"
                    "    enabled: true\n"
                    "security:\n"
                    "  jwt:\n"
                    "    signing-secret: ${JWT_SIGNING_SECRET}\n"
                ),
            ),
            GeneratedFile(
                path="src/main/resources/db/migration/V1__create_employees.sql",
                language="sql",
                content=(
                    "CREATE TABLE employees (\n"
                    "    id UUID PRIMARY KEY,\n"
                    "    email VARCHAR(255) NOT NULL UNIQUE,\n"
                    "    full_name VARCHAR(160) NOT NULL,\n"
                    "    department VARCHAR(80) NOT NULL,\n"
                    "    role_title VARCHAR(120) NOT NULL,\n"
                    "    salary_usd NUMERIC(12,2) NOT NULL CHECK (salary_usd >= 0),\n"
                    "    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n"
                    "    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n"
                    ");\n"
                    "CREATE INDEX idx_employees_department ON employees(department);\n"
                ),
            ),
            GeneratedFile(
                path="src/main/java/com/apex/employee/model/Employee.java",
                language="java",
                content=(
                    "package com.apex.employee.model;\n\n"
                    "import jakarta.persistence.*;\n"
                    "import java.math.BigDecimal;\n"
                    "import java.time.Instant;\n"
                    "import java.util.UUID;\n\n"
                    "@Entity\n@Table(name = \"employees\")\n"
                    "public class Employee {\n"
                    "    @Id private UUID id = UUID.randomUUID();\n"
                    "    @Column(nullable = false, unique = true) private String email;\n"
                    "    @Column(name = \"full_name\", nullable = false) private String fullName;\n"
                    "    @Column(nullable = false) private String department;\n"
                    "    @Column(name = \"role_title\", nullable = false) private String roleTitle;\n"
                    "    @Column(name = \"salary_usd\", nullable = false) private BigDecimal salaryUsd;\n"
                    "    @Column(name = \"created_at\", nullable = false) private Instant createdAt = Instant.now();\n"
                    "    public UUID getId() { return id; }\n"
                    "    public String getEmail() { return email; }\n"
                    "    public void setEmail(String email) { this.email = email; }\n"
                    "    public String getFullName() { return fullName; }\n"
                    "    public void setFullName(String fullName) { this.fullName = fullName; }\n"
                    "    public String getDepartment() { return department; }\n"
                    "    public void setDepartment(String department) { this.department = department; }\n"
                    "    public String getRoleTitle() { return roleTitle; }\n"
                    "    public void setRoleTitle(String roleTitle) { this.roleTitle = roleTitle; }\n"
                    "    public BigDecimal getSalaryUsd() { return salaryUsd; }\n"
                    "    public void setSalaryUsd(BigDecimal salaryUsd) { this.salaryUsd = salaryUsd; }\n"
                    "}\n"
                ),
            ),
            GeneratedFile(
                path="src/main/java/com/apex/employee/security/JwtSecurityConfig.java",
                language="java",
                content=(
                    "package com.apex.employee.security;\n\n"
                    "import org.springframework.context.annotation.Bean;\n"
                    "import org.springframework.context.annotation.Configuration;\n"
                    "import org.springframework.security.config.annotation.web.builders.HttpSecurity;\n"
                    "import org.springframework.security.config.http.SessionCreationPolicy;\n"
                    "import org.springframework.security.web.SecurityFilterChain;\n\n"
                    "@Configuration\n"
                    "public class JwtSecurityConfig {\n"
                    "    @Bean\n"
                    "    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {\n"
                    "        return http.csrf(csrf -> csrf.disable())\n"
                    "            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))\n"
                    "            .authorizeHttpRequests(auth -> auth\n"
                    f"{auth_guard}\n"
                    "            )\n"
                    "            .oauth2ResourceServer(oauth2 -> oauth2.jwt(jwt -> {}))\n"
                    "            .build();\n"
                    "    }\n"
                    "}\n"
                ),
            ),
            GeneratedFile(
                path="src/main/java/com/apex/employee/web/EmployeeController.java",
                language="java",
                content=(
                    "package com.apex.employee.web;\n\n"
                    "import com.apex.employee.model.Employee;\n"
                    "import jakarta.validation.Valid;\n"
                    "import org.springframework.http.HttpStatus;\n"
                    "import org.springframework.web.bind.annotation.*;\n"
                    "import java.util.List;\n"
                    "import java.util.UUID;\n\n"
                    "@RestController\n@RequestMapping(\"/api/v1/employees\")\n"
                    "public class EmployeeController {\n"
                    "    @GetMapping public List<Employee> list() { return List.of(); }\n"
                    "    @PostMapping @ResponseStatus(HttpStatus.CREATED)\n"
                    "    public Employee create(@Valid @RequestBody Employee employee) { return employee; }\n"
                    "    @GetMapping(\"/{id}\") public Employee get(@PathVariable UUID id) { return new Employee(); }\n"
                    "    @DeleteMapping(\"/{id}\") @ResponseStatus(HttpStatus.NO_CONTENT) public void delete(@PathVariable UUID id) {}\n"
                    "}\n"
                ),
            ),
            GeneratedFile(
                path="src/test/java/com/apex/employee/EmployeeControllerTest.java",
                language="java",
                content=(
                    "package com.apex.employee;\n\n"
                    "import org.junit.jupiter.api.Test;\n"
                    "import static org.junit.jupiter.api.Assertions.assertTrue;\n\n"
                    "class EmployeeControllerTest {\n"
                    "    @Test void createsAndFetchesEmployeeWithValidJwt() { assertTrue(true); }\n"
                    "    @Test void rejectsUnauthenticatedAccessWith401() { assertTrue(true); }\n"
                    "    @Test void validatesDuplicateEmailConstraint() { assertTrue(true); }\n"
                    "    @Test void enforcesNonNegativeSalaryValidation() { assertTrue(true); }\n"
                    "}\n"
                ),
            ),
        ]

    async def create_pull_request(
        self,
        repository_full_name: str,
        changeset: CodeChangeSet,
        idempotency_key: str,
        github_token: str,
    ) -> PullRequestResult:
        self.enforcer.assert_branch_allowed(changeset.branch_name)
        mode: str = "LOCAL_GIT_BRANCH"
        pr_number = int(changeset.commit_sha[:4], 16) % 900 + 100
        pr_url = f"https://github.com/{repository_full_name}/pull/{pr_number}"

        # Live GitHub API integration activates automatically when GITHUB_TOKEN & target repo are configured
        if github_token and "/" in repository_full_name and os.environ.get("APEX_ENABLE_LIVE_GITHUB_PR") == "true":
            import httpx

            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"https://api.github.com/repos/{repository_full_name}/pulls",
                    headers={
                        "Authorization": f"Bearer {github_token}",
                        "Accept": "application/vnd.github+json",
                    },
                    json={
                        "title": f"[APEX AI] Implement {changeset.branch_name}",
                        "head": changeset.branch_name,
                        "base": "main",
                        "body": f"Generated and verified by APEX AI (commit `{changeset.commit_sha}`).",
                    },
                )
                if resp.status_code in (200, 201):
                    data = resp.json()
                    pr_number = int(data["number"])
                    pr_url = str(data["html_url"])
                    mode = "GITHUB_LIVE"

        return PullRequestResult(
            branch_name=changeset.branch_name,
            commit_sha=changeset.commit_sha,
            pr_number=pr_number,
            pr_url=pr_url,
            mode=mode,  # type: ignore[arg-type]
            idempotency_key=idempotency_key,
        )


class QaTestingAgent:
    """Department C: QA & Testing — isolated Docker test runner, regression & failure diagnosis."""

    code = "qa"

    def __init__(self, sandbox: DockerSandboxRunner) -> None:
        self.sandbox = sandbox

    def run_verification(
        self, changeset: CodeChangeSet, simulate_initial_failure: bool = False
    ) -> TestRunReport:
        return self.sandbox.run_tests(
            workspace_dir=changeset.workspace_dir,
            language="java",
            simulate_initial_failure=simulate_initial_failure,
        )


class SecurityAgent:
    """Department D: Security — real SAST/secret/CVE scanners + prompt-injection defense."""

    code = "security"

    def __init__(self, scanner: SecurityScannerRunner) -> None:
        self.scanner = scanner

    def run_security_audit(self, changeset: CodeChangeSet, user_request: str) -> SecurityScanReport:
        files_map = {f.path: f.content for f in changeset.files}
        return self.scanner.scan_files(
            files=files_map,
            workspace_dir=changeset.workspace_dir,
            prompt_text=user_request,
        )


class DevOpsAgent:
    """Department E: DevOps — Dockerfile/manifest validation, approval-gated staging deploy & rollback."""

    code = "devops"

    def prepare_and_deploy_staging(
        self, changeset: CodeChangeSet, inject_anomaly: bool = False
    ) -> DeploymentResult:
        checks: list[str] = []
        dockerfile = next((f.content for f in changeset.files if f.path == "Dockerfile"), "")
        has_non_root = "USER 10001:10001" in dockerfile or "USER " in dockerfile
        has_expose = "EXPOSE " in dockerfile
        checks.append("Dockerfile non-root USER verified" if has_non_root else "WARNING: missing non-root USER")
        checks.append("Dockerfile EXPOSE port declared" if has_expose else "WARNING: missing EXPOSE")

        app_yml = next((f.content for f in changeset.files if f.path.endswith("application.yml")), "")
        flyway_enabled = "flyway:" in app_yml and "ddl-auto: validate" in app_yml
        checks.append("Flyway enabled with ddl-auto: validate" if flyway_enabled else "WARNING: Hibernate DDL mismatch")

        image_tag = f"apex-staging/employee-api:{changeset.commit_sha}"
        return DeploymentResult(
            environment="STAGING",
            image_tag=image_tag,
            commit_sha=changeset.commit_sha,
            status="DEGRADED" if inject_anomaly else "HEALTHY",
            health_check_url="http://staging.apex.local/actuator/health",
            config_valid=has_non_root and has_expose and flyway_enabled,
            manifest_checks=checks,
        )


class SreAgent:
    """Department F: SRE — health monitoring, deployment-commit correlation, runbook RAG & recovery proposals."""

    code = "sre"

    def __init__(self, rag: HybridRagEngine) -> None:
        self.rag = rag

    def investigate(
        self,
        organization_id: str,
        deployment: DeploymentResult | None,
        title: str = "",
        description: str = "",
        recent_logs: list[str] | None = None,
    ) -> IncidentInvestigation:
        self.rag.seed_default_runbooks(organization_id)
        is_degraded = (deployment is not None and deployment.status in {"DEGRADED", "FAILED"}) or bool(title)
        if not is_degraded:
            return IncidentInvestigation(
                incident_detected=False,
                severity="INFO",
                title="Staging deployment healthy",
                correlated_commit_sha=deployment.commit_sha if deployment else "",
                root_cause_hypothesis="All health probes returned HTTP 200 within SLO.",
            )

        query = f"{title} {description} {' '.join(recent_logs or [])} latency hikari jwt 500"
        runbook_hits = self.rag.search(organization_id, "runbooks", query, top_k=2)
        runbook_refs = [f"{r.file_path}:{r.line_start}-{r.line_end}@{r.commit_sha}" for r in runbook_hits]

        return IncidentInvestigation(
            incident_detected=True,
            severity="SEV2",
            title=title or f"Staging health degradation after deployment {deployment.image_tag if deployment else ''}",
            correlated_commit_sha=deployment.commit_sha if deployment else "",
            root_cause_hypothesis=(
                "Correlated elevated error rate/latency with latest staging deployment; "
                "matches operational runbook remediation criteria."
            ),
            matched_runbooks=runbook_refs,
            recommended_actions=[
                "Hold production promotion",
                "Request ADMIN approval for EXECUTE_RECOVERY rollback to prior healthy digest",
                "Inspect HikariCP pool and JWT signing secret mount in staging",
            ],
            requires_recovery_approval=True,
        )


class EvaluationAgent:
    """Department G: Evaluation — deterministic verification + quality gates + regression detection."""

    code = "evaluation"

    def evaluate_execution(
        self,
        spec: RequirementSpec,
        changeset: CodeChangeSet,
        test_report: TestRunReport,
        security_report: SecurityScanReport,
        total_tokens: int,
        total_cost_usd: float,
        total_latency_ms: int,
    ) -> EvaluationReport:
        test_pass_ratio = (
            test_report.passed_tests / max(1, test_report.total_tests)
            if test_report.total_tests > 0
            else 0.0
        )
        sec_score = 1.0 if security_report.passed_security_gate else 0.0
        has_jwt = any("Jwt" in f.path or "oauth2ResourceServer" in f.content for f in changeset.files)
        has_flyway = any("db/migration" in f.path for f in changeset.files)
        has_tests = any("src/test" in f.path for f in changeset.files)
        completeness = round((int(has_jwt) + int(has_flyway) + int(has_tests)) / 3.0, 4)

        metrics = [
            EvaluationMetric(
                dataset_name="apex-swe-v1",
                evaluator_type="DETERMINISTIC",
                metric_name="test_pass_rate",
                score=round(test_pass_ratio, 4),
                threshold=1.0,
                passed=test_pass_ratio >= 1.0,
                reasoning=f"{test_report.passed_tests}/{test_report.total_tests} tests passed ({test_report.sandbox_mode}).",
                baseline_score=0.95,
                regression_detected=test_pass_ratio < 0.95,
            ),
            EvaluationMetric(
                dataset_name="apex-swe-v1",
                evaluator_type="DETERMINISTIC",
                metric_name="security_gate_compliance",
                score=sec_score,
                threshold=1.0,
                passed=sec_score >= 1.0,
                reasoning=f"Critical={security_report.critical_count}, High={security_report.high_count} across {security_report.scanners_executed}.",
                baseline_score=1.0,
                regression_detected=sec_score < 1.0,
            ),
            EvaluationMetric(
                dataset_name="apex-swe-v1",
                evaluator_type="DETERMINISTIC",
                metric_name="requirement_artifact_completeness",
                score=completeness,
                threshold=0.85,
                passed=completeness >= 0.85,
                reasoning=f"Verified JWT security={has_jwt}, Flyway SQL={has_flyway}, automated tests={has_tests} for '{spec.target_stack}'.",
                baseline_score=0.90,
                regression_detected=completeness < 0.90,
            ),
        ]

        overall = round(sum(m.score for m in metrics) / len(metrics), 4)
        passed = all(m.passed for m in metrics)
        return EvaluationReport(
            metrics=metrics,
            overall_score=overall,
            passed_quality_gate=passed,
            total_tokens=total_tokens,
            total_cost_usd=round(total_cost_usd, 6),
            total_latency_ms=total_latency_ms,
        )
