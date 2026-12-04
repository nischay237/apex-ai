from __future__ import annotations

import time
from pathlib import Path
from typing import Any, TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from app.agents.departments import (
    ArchitectAgent,
    DevOpsAgent,
    EvaluationAgent,
    IndependentReviewerAgent,
    OrchestratorAgent,
    QaTestingAgent,
    SecurityAgent,
    SoftwareEngineeringAgent,
    SreAgent,
)
from app.core.config import get_settings
from app.core.event_client import ControlPlaneEventClient
from app.core.llm_router import ModelProviderRouter
from app.core.schemas import (
    ApprovalResumeCommand,
    ArchitectureDesign,
    CodeChangeSet,
    CodeReviewReport,
    DeploymentResult,
    ImplementationPlan,
    RepoContextReport,
    RequirementSpec,
    SecurityScanReport,
    TestRunReport,
    WorkflowStartCommand,
)
from app.graphs.checkpointer import DurableSqliteCheckpointer
from app.intelligence.repo_graph import RepositoryGraphAnalyzer
from app.mcp.gateway import ApexMcpGateway, McpToolSpec
from app.observability.telemetry import (
    build_langgraph_callbacks,
    observe_stage_latency,
    record_llm_metrics,
    record_workflow_terminal,
)
from app.rag.engine import HybridRagEngine
from app.reliability.engine import ExecutionBudget, ReliabilityEngine
from app.sandbox.runner import DockerSandboxRunner
from app.security.engine import SecretRedactor, SecurityScannerRunner, ToolPermissionEnforcer


class EngineeringWorkflowState(TypedDict, total=False):
    execution_id: str
    organization_id: str
    project_id: str
    repository_id: str | None
    repository_full_name: str
    thread_id: str
    trace_id: str
    user_request: str
    inject_test_failure_once: bool
    inject_staging_anomaly: bool

    current_stage: str
    fix_attempts: int
    max_fix_attempts: int
    pending_repair: bool
    repair_feedback: str | None
    total_tokens: int
    total_cost_usd: float
    started_monotonic: float

    requirement_spec: dict[str, Any]
    execution_plan: dict[str, Any]
    repo_context: dict[str, Any]
    architecture_design: dict[str, Any]
    implementation_plan: dict[str, Any]
    changeset: dict[str, Any]
    test_report: dict[str, Any]
    security_report: dict[str, Any]
    code_review_report: dict[str, Any]
    evaluation_report: dict[str, Any]
    pr_approval_decision: dict[str, Any]
    pr_result: dict[str, Any]
    deployment_result: dict[str, Any]
    incident_report: dict[str, Any]
    final_status: str
    error_message: str | None


class ApexEngineeringWorkflowRunner:
    """
    Real stateful 14-stage LangGraph orchestration engine with:
      - Checkpointer persistence (resumable workflows)
      - Conditional self-healing test/security repair loops (bounded by max_fix_attempts)
      - Native LangGraph `interrupt()` human-in-the-loop approval gate
      - Full Control Plane telemetry emission (tasks, messages, tool calls, tests, security, eval, costs)
    """

    def __init__(
        self,
        event_client: ControlPlaneEventClient | None = None,
        rag: HybridRagEngine | None = None,
        reliability: ReliabilityEngine | None = None,
        checkpoint_db_path: str | Path | None = None,
    ) -> None:
        self.settings = get_settings()
        self.event_client = event_client or ControlPlaneEventClient()
        self.rag = rag or HybridRagEngine()
        self.reliability = reliability or ReliabilityEngine()
        self.enforcer = ToolPermissionEnforcer()
        self.redactor = SecretRedactor()
        self.router = ModelProviderRouter()
        self.sandbox = DockerSandboxRunner()
        self.scanner = SecurityScannerRunner()
        self.repo_graph = RepositoryGraphAnalyzer()
        self.mcp = ApexMcpGateway(self.reliability, self.enforcer, self.redactor, self.event_client)

        self.orchestrator = OrchestratorAgent(self.router)
        self.architect = ArchitectAgent(self.router)
        self.swe = SoftwareEngineeringAgent(self.router, self.rag, self.enforcer)
        self.qa = QaTestingAgent(self.sandbox)
        self.security = SecurityAgent(self.scanner)
        self.reviewer = IndependentReviewerAgent()
        self.devops = DevOpsAgent()
        self.sre = SreAgent(self.rag)
        self.evaluator = EvaluationAgent()

        self._register_mcp_tools()
        self.checkpointer = (
            DurableSqliteCheckpointer(checkpoint_db_path)
            if checkpoint_db_path is not None
            else MemorySaver()
        )
        self.graph = self._compile_graph()

    def _register_mcp_tools(self) -> None:
        async def _rag_search(args: dict[str, Any]) -> dict[str, Any]:
            hits = self.rag.search(args["organization_id"], args["repository_id"], args["query"], args.get("top_k", 5))
            return {"citations": [h.model_dump() for h in hits]}

        async def _create_pr(args: dict[str, Any]) -> dict[str, Any]:
            cs = CodeChangeSet.model_validate(args["changeset"])
            res = await self.swe.create_pull_request(
                args["repository_full_name"], cs, args["idempotency_key"], self.settings.github_token
            )
            return res.model_dump()

        async def _deploy_staging(args: dict[str, Any]) -> dict[str, Any]:
            cs = CodeChangeSet.model_validate(args["changeset"])
            res = self.devops.prepare_and_deploy_staging(cs, inject_anomaly=bool(args.get("inject_anomaly", False)))
            return res.model_dump()

        self.mcp.register(McpToolSpec("rag.search", "apex-rag-mcp", "Hybrid pgvector+tsvector repository search", True, False, _rag_search))
        self.mcp.register(McpToolSpec("github.create_pr", "apex-github-mcp", "Open approval-gated GitHub Pull Request", False, True, _create_pr))
        self.mcp.register(McpToolSpec("deploy.staging", "apex-devops-mcp", "Validate and deploy staging container", False, True, _deploy_staging))

    def _compile_graph(self):
        builder = StateGraph(EngineeringWorkflowState)

        builder.add_node("requirement_analysis", self._node_requirement_analysis)
        builder.add_node("orchestrator_planning", self._node_orchestrator_planning)
        builder.add_node("repository_analysis", self._node_repository_analysis)
        builder.add_node("architecture_design", self._node_architecture_design)
        builder.add_node("implementation_plan", self._node_implementation_plan)
        builder.add_node("code_generation", self._node_code_generation)
        builder.add_node("unit_and_integration_tests", self._node_tests)
        builder.add_node("security_scanning", self._node_security_scan)
        builder.add_node("independent_code_review", self._node_independent_review)
        builder.add_node("quality_evaluation", self._node_quality_evaluation)
        builder.add_node("human_approval", self._node_human_approval)
        builder.add_node("github_pull_request", self._node_github_pr)
        builder.add_node("staging_deployment", self._node_staging_deploy)
        builder.add_node("health_monitoring", self._node_health_and_sre)
        builder.add_node("workflow_failed", self._node_workflow_failed)
        builder.add_node("workflow_rejected", self._node_workflow_rejected)

        builder.add_edge(START, "requirement_analysis")
        builder.add_edge("requirement_analysis", "orchestrator_planning")
        builder.add_edge("orchestrator_planning", "repository_analysis")
        builder.add_edge("repository_analysis", "architecture_design")
        builder.add_edge("architecture_design", "implementation_plan")
        builder.add_edge("implementation_plan", "code_generation")
        builder.add_edge("code_generation", "unit_and_integration_tests")

        builder.add_conditional_edges(
            "unit_and_integration_tests",
            self._route_after_tests,
            {
                "repair": "code_generation",
                "continue": "security_scanning",
                "fail": "workflow_failed",
            },
        )
        builder.add_conditional_edges(
            "security_scanning",
            self._route_after_security,
            {
                "repair": "code_generation",
                "continue": "independent_code_review",
                "fail": "workflow_failed",
            },
        )
        builder.add_conditional_edges(
            "independent_code_review",
            self._route_after_review,
            {
                "repair": "code_generation",
                "continue": "quality_evaluation",
                "fail": "workflow_failed",
            },
        )
        builder.add_edge("quality_evaluation", "human_approval")
        builder.add_conditional_edges(
            "human_approval",
            self._route_after_approval,
            {
                "approved": "github_pull_request",
                "rejected": "workflow_rejected",
            },
        )
        builder.add_edge("github_pull_request", "staging_deployment")
        builder.add_edge("staging_deployment", "health_monitoring")
        builder.add_edge("health_monitoring", END)
        builder.add_edge("workflow_failed", END)
        builder.add_edge("workflow_rejected", END)

        return builder.compile(checkpointer=self.checkpointer)

    async def start(self, cmd: WorkflowStartCommand) -> dict[str, Any]:
        self.reliability.get_or_create(
            cmd.execution_id,
            ExecutionBudget(
                max_tool_calls=self.settings.agent_max_tool_calls,
                max_iterations=self.settings.agent_max_iterations,
                token_budget=cmd.token_budget,
                budget_usd=cmd.budget_usd,
                timeout_seconds=self.settings.workflow_timeout_seconds,
            ),
        )

        initial: EngineeringWorkflowState = {
            "execution_id": cmd.execution_id,
            "organization_id": cmd.organization_id,
            "project_id": cmd.project_id,
            "repository_id": cmd.repository_id,
            "repository_full_name": cmd.repository_full_name or "nischay237/employee-management-demo",
            "thread_id": cmd.thread_id,
            "trace_id": cmd.trace_id,
            "user_request": cmd.user_request,
            "inject_test_failure_once": cmd.inject_test_failure_once,
            "inject_staging_anomaly": cmd.inject_staging_anomaly,
            "fix_attempts": 0,
            "max_fix_attempts": self.settings.agent_max_fix_loops,
            "pending_repair": False,
            "repair_feedback": None,
            "total_tokens": 0,
            "total_cost_usd": 0.0,
            "started_monotonic": time.monotonic(),
        }
        callbacks = build_langgraph_callbacks(cmd.trace_id, cmd.execution_id, cmd.organization_id)
        config: dict[str, Any] = {
            "configurable": {"thread_id": cmd.thread_id},
            "metadata": {
                "trace_id": cmd.trace_id,
                "execution_id": cmd.execution_id,
                "organization_id": cmd.organization_id,
            },
        }
        if callbacks:
            config["callbacks"] = callbacks
        return await self.graph.ainvoke(initial, config=config)

    async def resume(self, cmd: ApprovalResumeCommand) -> dict[str, Any]:
        callbacks = build_langgraph_callbacks(cmd.execution_id, cmd.execution_id, "resume")
        config: dict[str, Any] = {"configurable": {"thread_id": cmd.thread_id}}
        if callbacks:
            config["callbacks"] = callbacks

        snapshot = await self.graph.aget_state(config)
        persisted = dict(snapshot.values) if snapshot and snapshot.values else {}
        if not persisted:
            raise ValueError(f"No persisted checkpoint found for thread_id='{cmd.thread_id}'")

        # Idempotent resume guard: if already in a terminal state or no interrupt is pending,
        # return persisted state without re-triggering non-idempotent PR/deployment actions.
        terminal_status = persisted.get("final_status")
        pending_interrupts = getattr(snapshot, "interrupts", ()) or ()
        if terminal_status in {"SUCCEEDED", "FAILED", "REJECTED"} or not pending_interrupts:
            return persisted

        # Re-hydrate reliability budget & completed non-idempotent keys across process restarts
        rel_state = self.reliability.get_or_create(
            cmd.execution_id,
            ExecutionBudget(
                max_tool_calls=self.settings.agent_max_tool_calls,
                max_iterations=self.settings.agent_max_iterations,
                token_budget=self.settings.workflow_max_tokens,
                budget_usd=self.settings.workflow_max_budget_usd,
                timeout_seconds=self.settings.workflow_timeout_seconds,
            ),
        )
        rel_state.tokens_used = max(rel_state.tokens_used, int(persisted.get("total_tokens", 0)))
        rel_state.spent_usd = max(rel_state.spent_usd, float(persisted.get("total_cost_usd", 0.0)))
        if isinstance(persisted.get("pr_result"), dict) and persisted["pr_result"].get("idempotency_key"):
            self.reliability.mark_non_idempotent_completed(
                cmd.execution_id,
                str(persisted["pr_result"]["idempotency_key"]),
                persisted["pr_result"],
            )

        return await self.graph.ainvoke(
            Command(resume=cmd.model_dump()),
            config=config,
        )

    # ------------------------------------------------------------------
    # Graph Nodes
    # ------------------------------------------------------------------
    async def _node_requirement_analysis(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "REQUIREMENT_ANALYSIS")
        await self._emit_stage(state["execution_id"], "REQUIREMENT_ANALYSIS", "RUNNING")

        spec, llm_meta = await self.orchestrator.analyze_requirements(state["user_request"])
        self.reliability.record_token_and_cost(state["execution_id"], llm_meta.total_tokens, llm_meta.cost_usd)
        await self._emit_token_usage(state["execution_id"], "orchestrator", llm_meta)
        await self._emit_task(state["execution_id"], "REQUIREMENT_ANALYSIS", "Requirement Analysis", spec.model_dump(), t0)
        await self._emit_message(state["execution_id"], "orchestrator", f"Analyzed requirements for {spec.target_stack}.", spec.model_dump(), llm_meta.total_tokens)

        return {
            "current_stage": "REQUIREMENT_ANALYSIS",
            "requirement_spec": spec.model_dump(),
            "total_tokens": state.get("total_tokens", 0) + llm_meta.total_tokens,
            "total_cost_usd": round(state.get("total_cost_usd", 0.0) + llm_meta.cost_usd, 6),
        }

    async def _node_orchestrator_planning(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "ORCHESTRATOR_PLANNING")
        await self._emit_stage(state["execution_id"], "ORCHESTRATOR_PLANNING", "RUNNING")

        spec = RequirementSpec.model_validate(state["requirement_spec"])
        plan, llm_meta = await self.orchestrator.create_execution_plan(spec)
        self.reliability.record_token_and_cost(state["execution_id"], llm_meta.total_tokens, llm_meta.cost_usd)
        await self._emit_token_usage(state["execution_id"], "orchestrator", llm_meta)
        await self._emit_task(state["execution_id"], "ORCHESTRATOR_PLANNING", "Orchestrator DAG Planning", plan.model_dump(), t0)
        return {
            "current_stage": "ORCHESTRATOR_PLANNING",
            "execution_plan": plan.model_dump(),
            "total_tokens": state.get("total_tokens", 0) + llm_meta.total_tokens,
            "total_cost_usd": round(state.get("total_cost_usd", 0.0) + llm_meta.cost_usd, 6),
        }

    async def _node_repository_analysis(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "REPOSITORY_ANALYSIS")
        await self._emit_stage(state["execution_id"], "REPOSITORY_ANALYSIS", "RUNNING")

        spec = RequirementSpec.model_validate(state["requirement_spec"])
        if state.get("repository_id"):
            await self.mcp.invoke(
                execution_id=state["execution_id"],
                stage="REPOSITORY_ANALYSIS",
                agent_code="swe",
                tool_name="rag.search",
                arguments={
                    "organization_id": state["organization_id"],
                    "repository_id": state["repository_id"],
                    "query": spec.summary,
                    "top_k": 5,
                },
            )
        repo_ctx = await self.swe.analyze_repository(
            state["organization_id"],
            state.get("repository_id"),
            state.get("repository_full_name"),
            spec,
        )
        await self._emit_task(state["execution_id"], "REPOSITORY_ANALYSIS", "Repository Hybrid RAG Analysis", repo_ctx.model_dump(), t0)
        return {"current_stage": "REPOSITORY_ANALYSIS", "repo_context": repo_ctx.model_dump()}

    async def _node_architecture_design(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "ARCHITECTURE_DESIGN")
        spec = RequirementSpec.model_validate(state["requirement_spec"])
        repo_ctx = RepoContextReport.model_validate(state["repo_context"])
        arch, llm_meta = await self.architect.design_architecture(spec, repo_ctx)
        self.reliability.record_token_and_cost(state["execution_id"], llm_meta.total_tokens, llm_meta.cost_usd)
        await self._emit_token_usage(state["execution_id"], "architect", llm_meta)
        await self._emit_task(state["execution_id"], "IMPLEMENTATION_PLAN", "System Architect ADR Design", arch.model_dump(), t0)
        await self._emit_message(
            state["execution_id"], "architect",
            f"Approved ADR '{arch.adr_title}' (risk={arch.risk_tier}).",
            arch.model_dump(), llm_meta.total_tokens,
        )
        return {
            "current_stage": "ARCHITECTURE_DESIGN",
            "architecture_design": arch.model_dump(),
            "total_tokens": state.get("total_tokens", 0) + llm_meta.total_tokens,
            "total_cost_usd": round(state.get("total_cost_usd", 0.0) + llm_meta.cost_usd, 6),
        }

    async def _node_implementation_plan(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "IMPLEMENTATION_PLAN")
        await self._emit_stage(state["execution_id"], "IMPLEMENTATION_PLAN", "RUNNING")

        spec = RequirementSpec.model_validate(state["requirement_spec"])
        repo_ctx = RepoContextReport.model_validate(state["repo_context"])
        impl_plan, llm_meta = await self.swe.create_implementation_plan(spec, repo_ctx)
        self.reliability.record_token_and_cost(state["execution_id"], llm_meta.total_tokens, llm_meta.cost_usd)
        await self._emit_token_usage(state["execution_id"], "swe", llm_meta)
        await self._emit_task(state["execution_id"], "IMPLEMENTATION_PLAN", "Implementation Plan", impl_plan.model_dump(), t0)
        return {
            "current_stage": "IMPLEMENTATION_PLAN",
            "implementation_plan": impl_plan.model_dump(),
            "total_tokens": state.get("total_tokens", 0) + llm_meta.total_tokens,
            "total_cost_usd": round(state.get("total_cost_usd", 0.0) + llm_meta.cost_usd, 6),
        }

    async def _node_code_generation(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "CODE_GENERATION")
        await self._emit_stage(state["execution_id"], "CODE_GENERATION", "RUNNING")

        impl_plan = ImplementationPlan.model_validate(state["implementation_plan"])
        prev_test = state.get("test_report")
        fix_feedback = state.get("repair_feedback") or (
            prev_test.get("failure_analysis")
            if isinstance(prev_test, dict) and prev_test.get("status") != "PASSED"
            else None
        )
        inject_defect = bool(state.get("inject_test_failure_once")) and state.get("fix_attempts", 0) == 0

        changeset = self.swe.generate_workspace_code(
            state["execution_id"],
            impl_plan,
            fix_feedback=fix_feedback,
            inject_defect=inject_defect,
        )
        await self.event_client.emit({
            "execution_id": state["execution_id"],
            "event_type": "STAGE_UPDATE",
            "stage": "CODE_GENERATION",
            "status": "RUNNING",
            "generated_diff": {
                "branch": changeset.branch_name,
                "commitSha": changeset.commit_sha,
                "files": [{"path": f.path, "language": f.language, "changeType": f.change_type} for f in changeset.files],
                "unifiedDiff": changeset.unified_diff[:12000],
            },
        })
        await self._emit_task(
            state["execution_id"],
            "CODE_GENERATION",
            f"Code Generation (attempt {state.get('fix_attempts', 0) + 1})",
            {"files_count": len(changeset.files), "commit_sha": changeset.commit_sha, "fixed_feedback": bool(fix_feedback)},
            t0,
            attempt=state.get("fix_attempts", 0) + 1,
        )
        return {
            "current_stage": "CODE_GENERATION",
            "changeset": changeset.model_dump(),
            "pending_repair": False,
        }

    async def _node_tests(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "UNIT_AND_INTEGRATION_TESTS")
        await self._emit_stage(state["execution_id"], "UNIT_AND_INTEGRATION_TESTS", "RUNNING")

        changeset = CodeChangeSet.model_validate(state["changeset"])
        report = self.qa.run_verification(changeset)

        await self.event_client.emit({
            "execution_id": state["execution_id"],
            "event_type": "TEST_EXECUTION",
            "commit_sha": changeset.commit_sha,
            "suite_type": report.suite_type,
            "sandbox_container_id": report.sandbox_container_id or report.sandbox_mode,
            "command_executed": report.command_executed,
            "status": report.status,
            "total_tests": report.total_tests,
            "passed_tests": report.passed_tests,
            "failed_tests": report.failed_tests,
            "skipped_tests": report.skipped_tests,
            "line_coverage_pct": report.line_coverage_pct,
            "branch_coverage_pct": report.branch_coverage_pct,
            "duration_ms": report.duration_ms,
            "stdout_tail": report.stdout_tail,
        })
        await self._emit_task(
            state["execution_id"],
            "UNIT_AND_INTEGRATION_TESTS",
            f"Sandbox Verification ({report.status})",
            report.model_dump(),
            t0,
            attempt=state.get("fix_attempts", 0) + 1,
        )

        current_attempts = state.get("fix_attempts", 0)
        max_attempts = state.get("max_fix_attempts", self.settings.agent_max_fix_loops)
        can_repair = report.status != "PASSED" and current_attempts < max_attempts
        return {
            "current_stage": "UNIT_AND_INTEGRATION_TESTS",
            "test_report": report.model_dump(),
            "fix_attempts": current_attempts + (1 if can_repair else 0),
            "pending_repair": can_repair,
            "repair_feedback": report.failure_analysis if report.status != "PASSED" else None,
        }

    def _route_after_tests(self, state: EngineeringWorkflowState) -> str:
        rep = state.get("test_report", {})
        if rep.get("status") == "PASSED":
            return "continue"
        if state.get("pending_repair", False):
            return "repair"
        return "fail"

    async def _node_security_scan(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "SECURITY_SCANNING")
        await self._emit_stage(state["execution_id"], "SECURITY_SCANNING", "RUNNING")

        changeset = CodeChangeSet.model_validate(state["changeset"])
        sec_report = self.security.run_security_audit(changeset, state["user_request"])
        for f in sec_report.findings:
            await self.event_client.emit({
                "execution_id": state["execution_id"],
                "event_type": "SECURITY_FINDING",
                "scanner": f.scanner,
                "rule_id": f.rule_id,
                "severity": f.severity,
                "category": f.category,
                "file_path": f.file_path,
                "line_number": f.line_number,
                "title": f.title,
                "description": f.description,
                "remediation": f.remediation,
                "status": "BLOCKING" if f.blocking else "OPEN",
            })
        await self._emit_task(state["execution_id"], "SECURITY_SCANNING", "Security Scanner Audit", sec_report.model_dump(), t0)

        current_attempts = state.get("fix_attempts", 0)
        max_attempts = state.get("max_fix_attempts", self.settings.agent_max_fix_loops)
        failed_gate = not sec_report.passed_security_gate
        can_repair = failed_gate and current_attempts < max_attempts
        sec_feedback = (
            "; ".join(f"[{f.severity}] {f.rule_id}: {f.title} ({f.remediation})" for f in sec_report.findings if f.blocking)
            if failed_gate
            else None
        )
        return {
            "current_stage": "SECURITY_SCANNING",
            "security_report": sec_report.model_dump(),
            "fix_attempts": current_attempts + (1 if can_repair else 0),
            "pending_repair": can_repair,
            "repair_feedback": sec_feedback,
        }

    def _route_after_security(self, state: EngineeringWorkflowState) -> str:
        rep = state.get("security_report", {})
        if rep.get("passed_security_gate", False):
            return "continue"
        if state.get("pending_repair", False):
            return "repair"
        return "fail"

    async def _node_independent_review(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "INDEPENDENT_CODE_REVIEW")
        cs = CodeChangeSet.model_validate(state["changeset"])
        tr = TestRunReport.model_validate(state["test_report"])
        sr = SecurityScanReport.model_validate(state["security_report"])
        arch = ArchitectureDesign.model_validate(state["architecture_design"]) if state.get("architecture_design") else None

        changeset_files = {f.path: f.content for f in cs.files}
        changeset_graph = self.repo_graph.analyze(
            state["organization_id"],
            state.get("repository_id") or state["execution_id"],
            changeset_files,
            commit_sha=cs.commit_sha,
        )
        review: CodeReviewReport = self.reviewer.review_changeset(
            author_agent_code="swe",
            changeset=cs,
            test_report=tr,
            security_report=sr,
            architecture=arch,
            repo_graph_report={
                "circular_dependencies": changeset_graph.circular_dependencies,
                "breaking_api_changes": [b.model_dump() for b in changeset_graph.breaking_api_changes],
            },
        )
        self.reliability.record_decision(
            state["execution_id"],
            "INDEPENDENT_CODE_REVIEW",
            "reviewer",
            review.verdict,
            f"deterministic_gates={review.deterministic_gates_passed}, line_comments={len(review.line_comments)}",
            {"category_scores": review.category_scores},
        )
        await self._emit_task(
            state["execution_id"],
            "QUALITY_EVALUATION",
            f"Independent Code Review ({review.verdict})",
            review.model_dump(),
            t0,
        )
        await self._emit_message(
            state["execution_id"],
            "reviewer",
            f"Independent review verdict: {review.verdict} (author={review.author_agent_code}, reviewer={review.reviewer_agent_code}).",
            review.model_dump(),
            0,
        )

        current_attempts = state.get("fix_attempts", 0)
        max_attempts = state.get("max_fix_attempts", self.settings.agent_max_fix_loops)
        failed_review = review.verdict != "APPROVED"
        can_repair = failed_review and current_attempts < max_attempts
        review_feedback = (
            "; ".join(review.blocking_comments or review.non_blocking_suggestions)
            or f"Independent review verdict: {review.verdict}"
            if failed_review
            else None
        )
        return {
            "current_stage": "INDEPENDENT_CODE_REVIEW",
            "code_review_report": review.model_dump(),
            "fix_attempts": current_attempts + (1 if can_repair else 0),
            "pending_repair": can_repair,
            "repair_feedback": review_feedback,
        }

    def _route_after_review(self, state: EngineeringWorkflowState) -> str:
        rep = state.get("code_review_report", {})
        if rep.get("verdict") == "APPROVED":
            return "continue"
        if state.get("pending_repair", False):
            return "repair"
        return "fail"

    async def _node_quality_evaluation(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "QUALITY_EVALUATION")
        await self._emit_stage(state["execution_id"], "QUALITY_EVALUATION", "RUNNING")

        spec = RequirementSpec.model_validate(state["requirement_spec"])
        cs = CodeChangeSet.model_validate(state["changeset"])
        tr = TestRunReport.model_validate(state["test_report"])
        sr = SecurityScanReport.model_validate(state["security_report"])
        elapsed_ms = int((time.monotonic() - state.get("started_monotonic", time.monotonic())) * 1000)

        eval_report = self.evaluator.evaluate_execution(
            spec, cs, tr, sr, state.get("total_tokens", 0), state.get("total_cost_usd", 0.0), elapsed_ms
        )
        for m in eval_report.metrics:
            await self.event_client.emit({
                "execution_id": state["execution_id"],
                "event_type": "EVALUATION_RESULT",
                "dataset_name": m.dataset_name,
                "evaluator_type": m.evaluator_type,
                "metric_name": m.metric_name,
                "score": m.score,
                "threshold": m.threshold,
                "passed": m.passed,
                "reasoning": m.reasoning,
                "baseline_score": m.baseline_score,
                "regression_detected": m.regression_detected,
                "latency_ms": elapsed_ms,
                "cost_usd": eval_report.total_cost_usd,
            })
        await self._emit_task(state["execution_id"], "QUALITY_EVALUATION", "Quality & Regression Evaluation", eval_report.model_dump(), t0)
        return {"current_stage": "QUALITY_EVALUATION", "evaluation_report": eval_report.model_dump()}

    async def _node_human_approval(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        cs = state["changeset"]
        tr = state["test_report"]
        sr = state["security_report"]
        ev = state["evaluation_report"]

        summary = (
            f"Approve GitHub PR & staging preparation for branch '{cs['branch_name']}' "
            f"(tests: {tr['passed_tests']}/{tr['total_tests']}, critical findings: {sr['critical_count']}, "
            f"eval score: {ev['overall_score']:.2f})."
        )
        await self.event_client.emit({
            "execution_id": state["execution_id"],
            "event_type": "APPROVAL_REQUEST",
            "action_type": "CREATE_PR",
            "risk_level": "MEDIUM",
            "agent_code": "orchestrator",
            "summary": summary,
            "payload": {
                "branch_name": cs["branch_name"],
                "commit_sha": cs["commit_sha"],
                "files": [f["path"] for f in cs["files"]],
                "test_status": tr["status"],
                "security_passed": sr["passed_security_gate"],
                "eval_score": ev["overall_score"],
            },
        })

        # Native LangGraph interrupt() suspends execution at checkpoint until Control Plane delivers signed human decision
        decision = interrupt({
            "action_type": "CREATE_PR",
            "summary": summary,
            "branch_name": cs["branch_name"],
            "commit_sha": cs["commit_sha"],
        })
        return {
            "current_stage": "HUMAN_APPROVAL",
            "pr_approval_decision": decision if isinstance(decision, dict) else {"decision": "REJECTED"},
        }

    def _route_after_approval(self, state: EngineeringWorkflowState) -> str:
        dec = state.get("pr_approval_decision", {})
        return "approved" if str(dec.get("decision", "")).upper() == "APPROVED" else "rejected"

    async def _node_github_pr(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "GITHUB_PULL_REQUEST")
        await self._emit_stage(state["execution_id"], "GITHUB_PULL_REQUEST", "RUNNING")

        cs = state["changeset"]
        pr_data = await self.mcp.invoke(
            execution_id=state["execution_id"],
            stage="GITHUB_PULL_REQUEST",
            agent_code="swe",
            tool_name="github.create_pr",
            arguments={
                "repository_full_name": state["repository_full_name"],
                "changeset": cs,
                "idempotency_key": f"pr-{state['execution_id']}-{cs['commit_sha']}",
            },
            idempotency_key=f"pr-{state['execution_id']}-{cs['commit_sha']}",
            approval_verified=True,
        )
        await self._emit_task(state["execution_id"], "GITHUB_PULL_REQUEST", "Create GitHub Pull Request", pr_data, t0)
        return {"current_stage": "GITHUB_PULL_REQUEST", "pr_result": pr_data}

    async def _node_staging_deploy(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        self.reliability.record_iteration(state["execution_id"], "STAGING_DEPLOYMENT")
        await self._emit_stage(state["execution_id"], "STAGING_DEPLOYMENT", "RUNNING")

        cs = state["changeset"]
        pr = state.get("pr_result", {})
        dep_data = await self.mcp.invoke(
            execution_id=state["execution_id"],
            stage="STAGING_DEPLOYMENT",
            agent_code="devops",
            tool_name="deploy.staging",
            arguments={
                "changeset": cs,
                "inject_anomaly": bool(state.get("inject_staging_anomaly", False)),
            },
            idempotency_key=f"deploy-staging-{state['execution_id']}-{cs['commit_sha']}",
            approval_verified=True,
        )
        await self.event_client.emit({
            "execution_id": state["execution_id"],
            "event_type": "DEPLOYMENT_RECORD",
            "environment": dep_data["environment"],
            "image_tag": dep_data["image_tag"],
            "commit_sha": dep_data["commit_sha"],
            "pr_number": pr.get("pr_number"),
            "pr_url": pr.get("pr_url"),
            "status": dep_data["status"],
            "health_check_url": dep_data["health_check_url"],
            "health_summary": {"checks": dep_data.get("manifest_checks", [])},
        })
        await self._emit_task(state["execution_id"], "STAGING_DEPLOYMENT", "Staging Build & Deployment", dep_data, t0)
        return {"current_stage": "STAGING_DEPLOYMENT", "deployment_result": dep_data}

    async def _node_health_and_sre(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        t0 = time.perf_counter()
        await self._emit_stage(state["execution_id"], "HEALTH_MONITORING", "RUNNING")

        dep = DeploymentResult.model_validate(state["deployment_result"])
        incident = self.sre.investigate(state["organization_id"], dep)
        if incident.incident_detected:
            await self._emit_stage(state["execution_id"], "INCIDENT_DETECTION_AND_RECOVERY", "RUNNING")
            await self.event_client.emit({
                "execution_id": state["execution_id"],
                "event_type": "INCIDENT_RECORD",
                "severity": incident.severity,
                "status": "INVESTIGATING",
                "title": incident.title,
                "correlated_commit_sha": incident.correlated_commit_sha,
                "root_cause_hypothesis": incident.root_cause_hypothesis,
                "matched_runbook_refs": incident.matched_runbooks,
                "recommended_actions": incident.recommended_actions,
            })

        await self._emit_task(state["execution_id"], "HEALTH_MONITORING", "Health Monitoring & SRE Check", incident.model_dump(), t0)
        await self._emit_stage(state["execution_id"], "COMPLETED", "SUCCEEDED")
        record_workflow_terminal("SUCCEEDED")
        return {
            "current_stage": "COMPLETED",
            "incident_report": incident.model_dump(),
            "final_status": "SUCCEEDED",
            "error_message": None,
        }

    async def _node_workflow_failed(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        reason = state.get("repair_feedback") or (
            f"Workflow exhausted {state.get('fix_attempts', 0)}/{state.get('max_fix_attempts', 3)} repair attempts "
            f"at stage {state.get('current_stage', 'UNKNOWN')}."
        )
        await self._emit_stage(state["execution_id"], "FAILED", "FAILED")
        record_workflow_terminal("FAILED")
        return {
            "current_stage": "FAILED",
            "final_status": "FAILED",
            "error_message": reason,
        }

    async def _node_workflow_rejected(self, state: EngineeringWorkflowState) -> dict[str, Any]:
        dec = state.get("pr_approval_decision") or {}
        decided_by = dec.get("decided_by") or "reviewer"
        comment = dec.get("comment") or "Human approval rejected."
        reason = f"Rejected by {decided_by}: {comment}"
        await self._emit_stage(state["execution_id"], "REJECTED", "REJECTED")
        record_workflow_terminal("REJECTED")
        return {
            "current_stage": "REJECTED",
            "final_status": "REJECTED",
            "error_message": reason,
        }

    # ------------------------------------------------------------------
    # Telemetry Helpers
    # ------------------------------------------------------------------
    async def _emit_stage(self, execution_id: str, stage: str, status: str) -> None:
        await self.event_client.emit({
            "execution_id": execution_id,
            "event_type": "STAGE_UPDATE",
            "stage": stage,
            "status": status,
        })

    async def _emit_task(
        self, execution_id: str, stage: str, title: str, payload: dict[str, Any], t0: float, attempt: int = 1
    ) -> None:
        elapsed_s = max(0.0, time.perf_counter() - t0)
        observe_stage_latency(stage, "SUCCEEDED", elapsed_s)
        await self.event_client.emit({
            "execution_id": execution_id,
            "event_type": "TASK_RECORD",
            "stage": stage,
            "title": title,
            "status": "SUCCEEDED",
            "attempt_number": attempt,
            "idempotency_key": f"{stage}-a{attempt}",
            "output_payload": payload,
            "latency_ms": int(elapsed_s * 1000),
        })

    async def _emit_message(
        self, execution_id: str, agent_code: str, content: str, structured: dict[str, Any], tokens: int
    ) -> None:
        await self.event_client.emit({
            "execution_id": execution_id,
            "event_type": "AGENT_MESSAGE",
            "agent_code": agent_code,
            "role": "ASSISTANT",
            "content": self.redactor.redact(content),
            "structured_output": structured,
            "token_count": tokens,
        })

    async def _emit_token_usage(self, execution_id: str, agent_code: str, llm_meta: Any) -> None:
        record_llm_metrics(
            agent_code=agent_code,
            provider=llm_meta.model_provider,
            model=llm_meta.model_name,
            total_tokens=int(llm_meta.total_tokens),
            cost_usd=float(llm_meta.cost_usd),
        )
        await self.event_client.emit({
            "execution_id": execution_id,
            "event_type": "TOKEN_USAGE",
            "agent_code": agent_code,
            "model_provider": llm_meta.model_provider,
            "model_name": llm_meta.model_name,
            "prompt_tokens": llm_meta.prompt_tokens,
            "completion_tokens": llm_meta.completion_tokens,
            "total_tokens": llm_meta.total_tokens,
            "cost_usd": llm_meta.cost_usd,
            "latency_ms": llm_meta.latency_ms,
        })
