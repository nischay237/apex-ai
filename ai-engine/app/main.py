from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, Request
from fastapi.responses import PlainTextResponse
from prometheus_client import Counter, generate_latest

from app.core.auth import verify_signature
from app.core.config import get_settings, validate_runtime_secrets
from app.core.schemas import (
    ApprovalResumeCommand,
    RagIndexRequest,
    RagSearchRequest,
    RepoGraphRequest,
    SecurityScanApiRequest,
    WorkflowStartCommand,
)
from app.evaluation.rag_benchmark import run_100q_rag_benchmark
from app.evaluation.runner import run_benchmark_suite
from app.graphs.engineering_workflow import ApexEngineeringWorkflowRunner
from app.intelligence.repo_graph import RepositoryGraphStore
from app.observability.telemetry import configure_observability
from app.security.engine import SecurityScannerRunner

settings = get_settings()
validate_runtime_secrets(settings)
app = FastAPI(
    title="APEX AI — Execution Plane",
    version="1.0.0",
    description="Stateful LangGraph Multi-Agent Orchestrator, RAG, Reliability, Security & Sandbox Engine",
)

obs_status = configure_observability(app)
workflow_runner = ApexEngineeringWorkflowRunner()
scanner_runner = SecurityScannerRunner()
repo_graph_store = RepositoryGraphStore()

WORKFLOW_STARTS = Counter("apex_ai_workflow_starts_total", "Total workflow executions started")
APPROVAL_RESUMES = Counter("apex_ai_approval_resumes_total", "Total human approval resumes processed")


async def _verify_internal_request(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> bytes:
    raw = await request.body()
    if not verify_signature(
        settings.effective_internal_secret(),
        x_apex_timestamp,
        x_apex_signature,
        raw.decode("utf-8"),
    ):
        raise HTTPException(status_code=401, detail="Invalid or expired internal HMAC signature")
    return raw


@app.get("/health")
async def health() -> dict[str, Any]:
    provider, model = workflow_runner.router.active_provider()
    return {
        "service": "apex-ai-engine",
        "status": "ok",
        "active_provider": provider,
        "active_model": model,
        "docker_sandbox_available": workflow_runner.sandbox.docker_available(),
        "observability": obs_status,
    }


@app.get("/metrics")
async def metrics() -> PlainTextResponse:
    return PlainTextResponse(generate_latest().decode("utf-8"), media_type="text/plain")


@app.get("/api/v1/mcp/tools")
async def list_mcp_tools() -> dict[str, Any]:
    return {"tools": workflow_runner.mcp.list_tools()}


@app.post("/api/v1/workflows/execute", status_code=202)
async def execute_workflow(
    request: Request,
    background_tasks: BackgroundTasks,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, str]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    cmd = WorkflowStartCommand.model_validate_json(raw)
    WORKFLOW_STARTS.inc()
    background_tasks.add_task(workflow_runner.start, cmd)
    return {"status": "accepted", "execution_id": cmd.execution_id, "thread_id": cmd.thread_id}


@app.post("/api/v1/workflows/{execution_id}/resume", status_code=202)
async def resume_workflow(
    execution_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, str]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    cmd = ApprovalResumeCommand.model_validate_json(raw)
    APPROVAL_RESUMES.inc()
    background_tasks.add_task(workflow_runner.resume, cmd)
    return {"status": "resuming", "execution_id": execution_id, "decision": cmd.decision}


@app.post("/api/v1/rag/index")
async def rag_index(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    req = RagIndexRequest.model_validate_json(raw)
    files = req.files or {
        "README.md": f"# {req.full_name}\nBranch: {req.branch}\nClone URL: {req.clone_url}\n",
    }
    rag_res = workflow_runner.rag.index_repository(req.organization_id, req.repository_id, files, req.commit_sha)
    graph = repo_graph_store.build_and_store(
        req.organization_id, req.repository_id, files, commit_sha=req.commit_sha
    )
    return {
        **rag_res,
        "graph_nodes": len(graph.nodes),
        "graph_edges": len(graph.edges),
        "graph_indexing_status": graph.indexing_status,
        "circular_dependencies_count": len(graph.circular_dependencies),
        "breaking_api_changes_count": len(graph.breaking_api_changes),
    }


@app.post("/api/v1/rag/repo-graph")
async def rag_repo_graph(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    req = RepoGraphRequest.model_validate_json(raw)
    if req.files:
        graph = repo_graph_store.build_and_store(
            req.organization_id,
            req.repository_id,
            req.files,
            focus_path=req.focus_path,
        )
    else:
        graph = repo_graph_store.get_or_focus(
            req.organization_id,
            req.repository_id,
            focus_path=req.focus_path,
        )
    return graph.model_dump()


@app.post("/api/v1/rag/search")
async def rag_search(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    req = RagSearchRequest.model_validate_json(raw)
    citations = workflow_runner.rag.search(req.organization_id, req.repository_id, req.query, req.top_k)
    return {"citations": [c.model_dump() for c in citations]}


@app.post("/api/v1/security/scan")
async def security_scan(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    req = SecurityScanApiRequest.model_validate_json(raw)
    return scanner_runner.scan_files(req.files, prompt_text=req.prompt_text).model_dump()


@app.post("/api/v1/sre/investigate")
async def sre_investigate(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    body = json.loads(raw.decode("utf-8"))
    from app.reliability.delivery_pipeline import run_root_cause_analysis

    return run_root_cause_analysis(
        organization_id=str(body.get("organization_id", "")),
        title=str(body.get("title", "")),
        description=str(body.get("description", "")),
        affected_service=str(body.get("affected_service", "")),
        recent_logs=list(body.get("recent_logs") or []),
        evidence=body.get("evidence") if isinstance(body.get("evidence"), dict) else None,
        repository_id=body.get("repository_id"),
        rag_engine=workflow_runner.rag,
    )


@app.post("/api/v1/impact/simulate")
async def impact_simulate(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    body = json.loads(raw.decode("utf-8"))
    from app.reliability.delivery_pipeline import simulate_change_impact

    return simulate_change_impact(
        organization_id=str(body.get("organization_id", "")),
        repository_id=str(body.get("repository_id", "default")),
        target_files=list(body.get("target_files") or []),
        files_content=body.get("files") if isinstance(body.get("files"), dict) else None,
        proposed_sql=str(body.get("proposed_sql", "")),
        graph_store=repo_graph_store,
    )


@app.post("/api/v1/fixes/generate")
async def fixes_generate(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    body = json.loads(raw.decode("utf-8"))
    from app.reliability.delivery_pipeline import generate_safe_fix_proposal

    return generate_safe_fix_proposal(
        incident_id=str(body.get("incident_id", "")),
        title=str(body.get("title", "")),
        root_cause=str(body.get("root_cause", "")),
        target_files=list(body.get("target_files") or []),
        scanner=scanner_runner,
    )


@app.post("/api/v1/verification/run")
async def verification_run(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    body = json.loads(raw.decode("utf-8"))
    from app.reliability.delivery_pipeline import run_automated_verification

    return run_automated_verification(
        unified_diff=str(body.get("unified_diff", "")),
        target_tests=list(body.get("target_tests") or []),
        max_attempts=int(body.get("max_attempts", 2)),
        simulate_first_attempt_failure=bool(body.get("simulate_first_attempt_failure", False)),
    )


@app.post("/api/v1/safety/analyze")
async def safety_analyze(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await _verify_internal_request(request, x_apex_timestamp, x_apex_signature)
    body = json.loads(raw.decode("utf-8"))
    from app.reliability.delivery_pipeline import analyze_performance_and_db_safety

    return analyze_performance_and_db_safety(
        before_metrics=body.get("before_metrics"),
        after_metrics=body.get("after_metrics"),
        migration_sql=str(body.get("migration_sql", "")),
        use_sample_demo=bool(body.get("use_sample_demo", False)),
    )


@app.get("/api/v1/evaluations/benchmark")
async def run_benchmark() -> dict[str, Any]:
    return await asyncio.to_thread(run_benchmark_suite)


@app.get("/api/v1/rag/benchmark")
async def run_rag_benchmark() -> dict[str, Any]:
    return await asyncio.to_thread(run_100q_rag_benchmark)
