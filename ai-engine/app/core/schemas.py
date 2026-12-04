from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class WorkflowStartCommand(BaseModel):
    execution_id: str
    organization_id: str
    project_id: str
    repository_id: str | None = None
    repository_full_name: str | None = None
    thread_id: str
    trace_id: str
    user_request: str = Field(..., min_length=5)
    budget_usd: float = 2.50
    token_budget: int = 150000
    inject_test_failure_once: bool = False
    inject_staging_anomaly: bool = False


class ApprovalResumeCommand(BaseModel):
    execution_id: str
    thread_id: str
    approval_id: str
    action_type: str
    decision: Literal["APPROVED", "REJECTED"]
    decided_by: str
    comment: str = ""


class RequirementSpec(BaseModel):
    summary: str
    target_stack: str
    functional_requirements: list[str]
    non_functional_requirements: list[str]
    acceptance_criteria: list[str]
    security_requirements: list[str]


class PlannedTask(BaseModel):
    task_key: str
    department: Literal["orchestrator", "architect", "swe", "qa", "security", "reviewer", "devops", "sre", "evaluation"]
    title: str
    depends_on: list[str] = Field(default_factory=list)
    parallel_group: str | None = None


class ArchitectureDesign(BaseModel):
    adr_title: str
    service_boundaries: list[str]
    data_model_invariants: list[str]
    security_boundaries: list[str]
    risk_tier: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"
    approved_stack: list[str] = Field(default_factory=list)


class CodeReviewComment(BaseModel):
    file_path: str
    line_number: int = Field(ge=1)
    severity: Literal["BLOCKING", "WARNING", "SUGGESTION"]
    category: Literal["ARCHITECTURE", "SECURITY", "PERFORMANCE", "MAINTAINABILITY", "TESTING"]
    rule_id: str
    message: str
    suggested_patch: str | None = None


class CodeReviewReport(BaseModel):
    author_agent_code: str
    reviewer_agent_code: str
    independent_review_enforced: bool = True
    verdict: Literal["APPROVED", "CHANGES_REQUESTED"]
    deterministic_gates_passed: bool = True
    checklist_passed: list[str] = Field(default_factory=list)
    blocking_comments: list[str] = Field(default_factory=list)
    non_blocking_suggestions: list[str] = Field(default_factory=list)
    line_comments: list[CodeReviewComment] = Field(default_factory=list)
    category_scores: dict[str, float] = Field(default_factory=dict)
    decision_trace: list[str] = Field(default_factory=list)
    confidence_score: float = 0.95


class ExecutionPlan(BaseModel):
    objective: str
    tasks: list[PlannedTask]
    estimated_tokens: int
    estimated_cost_usd: float
    requires_human_approval_stages: list[str]


class RepoCitation(BaseModel):
    file_path: str
    line_start: int
    line_end: int
    commit_sha: str
    score: float
    snippet: str
    verified: bool = False


class RepoContextReport(BaseModel):
    repository_full_name: str
    detected_stack: list[str]
    candidate_files: list[str]
    citations: list[RepoCitation] = Field(default_factory=list)


class ImplementationPlan(BaseModel):
    branch_name: str
    architecture_notes: str
    files_to_create: list[str]
    files_to_modify: list[str] = Field(default_factory=list)
    api_endpoints: list[str] = Field(default_factory=list)
    database_tables: list[str] = Field(default_factory=list)
    test_strategy: list[str] = Field(default_factory=list)


class GeneratedFile(BaseModel):
    path: str
    language: str
    content: str
    change_type: Literal["CREATE", "MODIFY"] = "CREATE"


class CodeChangeSet(BaseModel):
    branch_name: str
    commit_sha: str
    workspace_dir: str
    files: list[GeneratedFile]
    unified_diff: str


class TestRunReport(BaseModel):
    suite_type: Literal["UNIT", "INTEGRATION", "E2E", "REGRESSION"] = "UNIT"
    sandbox_mode: str
    sandbox_container_id: str | None = None
    command_executed: str
    status: Literal["PASSED", "FAILED", "ERROR", "TIMED_OUT"]
    total_tests: int
    passed_tests: int
    failed_tests: int
    skipped_tests: int = 0
    line_coverage_pct: float
    branch_coverage_pct: float
    duration_ms: int
    failure_analysis: str | None = None
    suggested_fix: str | None = None
    stdout_tail: str = ""


class SecurityFindingItem(BaseModel):
    scanner: str
    rule_id: str
    severity: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]
    category: str
    file_path: str | None = None
    line_number: int | None = None
    title: str
    description: str
    remediation: str
    blocking: bool = False


class SecurityScanReport(BaseModel):
    scanners_executed: list[str]
    findings: list[SecurityFindingItem]
    critical_count: int
    high_count: int
    medium_count: int
    low_count: int
    passed_security_gate: bool


class EvaluationMetric(BaseModel):
    dataset_name: str
    evaluator_type: Literal["DETERMINISTIC", "DEEPEVAL", "LLM_JUDGE"]
    metric_name: str
    score: float
    threshold: float
    passed: bool
    reasoning: str
    baseline_score: float | None = None
    regression_detected: bool = False


class EvaluationReport(BaseModel):
    metrics: list[EvaluationMetric]
    overall_score: float
    passed_quality_gate: bool
    total_tokens: int
    total_cost_usd: float
    total_latency_ms: int


class PullRequestResult(BaseModel):
    branch_name: str
    commit_sha: str
    pr_number: int
    pr_url: str
    mode: Literal["GITHUB_LIVE", "LOCAL_GIT_BRANCH"]
    idempotency_key: str


class DeploymentResult(BaseModel):
    environment: str = "STAGING"
    image_tag: str
    commit_sha: str
    status: Literal["HEALTHY", "DEGRADED", "FAILED", "ROLLED_BACK"]
    health_check_url: str
    config_valid: bool
    manifest_checks: list[str] = Field(default_factory=list)


class IncidentInvestigation(BaseModel):
    incident_detected: bool
    severity: str = "SEV2"
    title: str = ""
    correlated_commit_sha: str = ""
    root_cause_hypothesis: str = ""
    matched_runbooks: list[str] = Field(default_factory=list)
    recommended_actions: list[str] = Field(default_factory=list)
    requires_recovery_approval: bool = False


class RagIndexRequest(BaseModel):
    organization_id: str
    repository_id: str
    full_name: str
    clone_url: str = ""
    branch: str = "main"
    commit_sha: str = "HEAD"
    files: dict[str, str] | None = None


class RagSearchRequest(BaseModel):
    organization_id: str
    repository_id: str
    query: str
    top_k: int = 6


class RepoGraphRequest(BaseModel):
    organization_id: str
    repository_id: str
    files: dict[str, str] | None = None
    focus_path: str | None = None


class SreInvestigateRequest(BaseModel):
    incident_id: str
    organization_id: str
    project_id: str
    title: str
    description: str = ""
    severity: str = "SEV2"
    recent_commit_sha: str = ""
    recent_logs: list[str] = Field(default_factory=list)


class SecurityScanApiRequest(BaseModel):
    files: dict[str, str]
    prompt_text: str | None = None
    extra_metadata: dict[str, Any] = Field(default_factory=dict)
