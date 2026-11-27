import pytest

from app.agents.departments import IndependentReviewerAgent
from app.core.event_client import ControlPlaneEventClient
from app.core.llm_router import (
    BudgetExceededRoutingError,
    ModelProviderRouter,
    classify_task_complexity,
)
from app.core.schemas import (
    ApprovalResumeCommand,
    RequirementSpec,
    WorkflowStartCommand,
)
from app.evaluation.rag_benchmark import run_100q_rag_benchmark
from app.graphs.engineering_workflow import ApexEngineeringWorkflowRunner
from app.rag.engine import HybridRagEngine


@pytest.mark.asyncio
async def test_phase6_9_department_workflow_and_sqlite_crash_restart_recovery(tmp_path):
    """
    Proves:
      1. ArchitectAgent produces ADR ArchitectureDesign before coding.
      2. IndependentReviewerAgent verifies changeset independently (SWE cannot self-approve).
      3. DurableSqliteCheckpointer persists LangGraph interrupt() state to disk so a BRAND-NEW
         workflow runner instance after simulated process crash resumes cleanly to SUCCEEDED!
    """
    cp_db = tmp_path / "langgraph_checkpoints.sqlite3"
    events_1: list[dict] = []

    class CaptureClient(ControlPlaneEventClient):
        def __init__(self, sink: list[dict]) -> None:
            super().__init__(control_plane_url="", secret="test-secret-32-bytes-minimum-12345")
            self.sink = sink

        async def emit(self, payload: dict) -> bool:
            self.sink.append(payload)
            return True

    # Process 1: Start workflow until LangGraph interrupt() suspends for human approval
    runner1 = ApexEngineeringWorkflowRunner(
        event_client=CaptureClient(events_1),
        checkpoint_db_path=cp_db,
    )
    cmd = WorkflowStartCommand(
        execution_id="exec-crash-recovery-01",
        organization_id="org-phase6",
        project_id="proj-phase6",
        thread_id="thread-crash-recovery-01",
        trace_id="trace-crash-recovery-01",
        user_request="Build an employee management REST API using Spring Boot, PostgreSQL and JWT authentication.",
        inject_test_failure_once=True,
    )
    paused = await runner1.start(cmd)
    assert "__interrupt__" in paused
    assert paused["architecture_design"]["adr_title"]
    assert paused["code_review_report"]["verdict"] == "APPROVED"
    assert paused["code_review_report"]["author_agent_code"] == "swe"
    assert paused["code_review_report"]["reviewer_agent_code"] == "reviewer"
    assert paused["code_review_report"]["independent_review_enforced"] is True

    # Simulate process crash & restart: destroy runner1, boot brand-new runner2 reading same SQLite checkpoint DB
    del runner1
    events_2: list[dict] = []
    runner2 = ApexEngineeringWorkflowRunner(
        event_client=CaptureClient(events_2),
        checkpoint_db_path=cp_db,
    )
    completed = await runner2.resume(
        ApprovalResumeCommand(
            execution_id=cmd.execution_id,
            thread_id=cmd.thread_id,
            approval_id="approval-crash-01",
            action_type="CREATE_PR",
            decision="APPROVED",
            decided_by="staff-reviewer@apex.dev",
            comment="Independent review & ADR verified — approved after worker restart.",
        )
    )
    assert completed["final_status"] == "SUCCEEDED"
    assert completed["pr_result"]["pr_number"] >= 100
    assert completed["deployment_result"]["status"] == "HEALTHY"


def test_phase6_independent_reviewer_blocks_self_approval():
    reviewer = IndependentReviewerAgent()
    with pytest.raises(ValueError, match="Separation of duties violation"):
        reviewer.review_changeset(
            author_agent_code="reviewer",
            changeset=None,  # type: ignore[arg-type]
            test_report=None,  # type: ignore[arg-type]
            security_report=None,  # type: ignore[arg-type]
        )


def test_phase7_100q_hybrid_rag_benchmark_persistence_and_incremental_index(tmp_path):
    report = run_100q_rag_benchmark()
    assert report["total_questions"] == 100
    assert report["cross_tenant_leak_count"] == 0
    assert report["stale_commit_leak_count"] == 0
    assert report["recall_at_1"] >= 0.90, f"Low Recall@1: {report}"
    assert report["recall_at_5"] >= 0.98, f"Low Recall@5: {report}"
    assert report["mrr"] >= 0.94, f"Low MRR: {report}"

    # Verify durable SQLite persistence, content-hash deduplication & incremental commit update
    rag_db = tmp_path / "rag_store.sqlite3"
    rag1 = HybridRagEngine(db_path=rag_db)
    idx1 = rag1.index_repository(
        "org-1",
        "repo-1",
        {
            "auth/JwtFilter.java": "public class JwtFilter { /* validates JWT tokens */ }",
            "billing/InvoiceService.java": "public class InvoiceService { /* computes monthly cost */ }",
        },
        commit_sha="sha-v1",
    )
    assert idx1["indexed_chunks"] == 2

    # Incremental update modifies ONLY InvoiceService.java; JwtFilter remains intact at sha-v1
    inc = rag1.index_incremental(
        "org-1",
        "repo-1",
        {"billing/InvoiceService.java": "public class InvoiceService { /* computes USD invoice + tax */ }"},
        deleted_paths=[],
        commit_sha="sha-v2",
    )
    assert inc["stale_chunks_invalidated"] == 1

    # Fresh RAG instance loading from SQLite retains both active chunks across restart
    rag2 = HybridRagEngine(db_path=rag_db)
    assert rag2.chunk_count("org-1", "repo-1") == 2
    hits = rag2.search("org-1", "repo-1", "USD invoice tax InvoiceService", top_k=2)
    assert hits and hits[0].commit_sha == "sha-v2"


@pytest.mark.asyncio
async def test_phase8_complexity_router_and_budget_enforcement():
    assert classify_task_complexity("complex_architecture", "design microservice") == "COMPLEX_ARCHITECTURE"
    assert classify_task_complexity("code_generation", "implement endpoint") == "CODE_GENERATION"
    assert classify_task_complexity("code_review", "audit diff") == "CODE_REVIEW"
    assert classify_task_complexity("summarization", "digest logs") == "SUMMARIZATION"
    assert classify_task_complexity("general", "hello") == "SIMPLE"

    router = ModelProviderRouter()
    spec = RequirementSpec(
        summary="Test",
        target_stack="Python",
        functional_requirements=["a"],
        non_functional_requirements=["b"],
        acceptance_criteria=["c"],
        security_requirements=["d"],
    )
    # Budget enforcement must fail fast when remaining_budget_usd <= 0
    with pytest.raises(BudgetExceededRoutingError):
        await router.complete_json(
            system_prompt="sys",
            user_prompt="usr",
            schema_model=RequirementSpec,
            fallback_obj=spec,
            task_type="code_generation",
            remaining_budget_usd=0.0,
        )

    # Normal routing tags complexity tier accurately
    parsed, meta = await router.complete_json(
        system_prompt="sys",
        user_prompt="design architecture",
        schema_model=RequirementSpec,
        fallback_obj=spec,
        task_type="complex_architecture",
        remaining_budget_usd=2.0,
    )
    assert parsed.summary == "Test"
    assert meta.routing_tier == "COMPLEX_ARCHITECTURE"
