# APEX AI — End-to-End 14-Stage Workflow & Flagship Demo Specification

## 1. Canonical 14-Stage Engineering State Machine

Every workflow execution moves through explicit, persisted, auditable stages with deterministic transition guards, LangGraph PostgreSQL checkpoints, and bounded repair loops.

```mermaid
stateDiagram-v2
    [*] --> REQUIREMENT_ANALYSIS
    REQUIREMENT_ANALYSIS --> ORCHESTRATOR_PLANNING
    ORCHESTRATOR_PLANNING --> REPOSITORY_ANALYSIS
    REPOSITORY_ANALYSIS --> IMPLEMENTATION_PLAN
    IMPLEMENTATION_PLAN --> CODE_GENERATION
    CODE_GENERATION --> UNIT_AND_INTEGRATION_TESTS

    UNIT_AND_INTEGRATION_TESTS --> CODE_GENERATION : Tests Failed (attempt < max_fix_loops)
    UNIT_AND_INTEGRATION_TESTS --> SECURITY_SCANNING : Tests Passed

    SECURITY_SCANNING --> CODE_GENERATION : Blocking Vuln/Secret (attempt < max_fix_loops)
    SECURITY_SCANNING --> QUALITY_EVALUATION : Zero Critical/Blocking Findings

    QUALITY_EVALUATION --> CODE_GENERATION : Below Quality Gate (attempt < max_fix_loops)
    QUALITY_EVALUATION --> HUMAN_APPROVAL : Evaluation Passed

    HUMAN_APPROVAL --> GITHUB_PULL_REQUEST : Approved (CREATE_PR)
    HUMAN_APPROVAL --> FAILED : Rejected / Expired

    GITHUB_PULL_REQUEST --> STAGING_DEPLOYMENT : Approved (DEPLOY_STAGING)
    STAGING_DEPLOYMENT --> HEALTH_MONITORING : Deploy Healthy
    STAGING_DEPLOYMENT --> INCIDENT_DETECTION_AND_RECOVERY : Deploy Unhealthy / Rollback

    HEALTH_MONITORING --> INCIDENT_DETECTION_AND_RECOVERY : Anomaly Detected
    HEALTH_MONITORING --> SUCCEEDED : Health Window Passed
    INCIDENT_DETECTION_AND_RECOVERY --> SUCCEEDED : Authorized Recovery Verified
```

---

## 2. Stage-by-Stage Responsibilities, Outputs & Failure Policy

| Stage | Lead Agent / Engine | Structured Output (Pydantic) | Deterministic Gate / Failure Policy |
| :--- | :--- | :--- | :--- |
| 1. `REQUIREMENT_ANALYSIS` | Orchestrator | `RequirementSpec` (functional reqs, NFRs, acceptance criteria, ambiguity flags) | Schema validation; halts for clarification if critical requirement missing |
| 2. `ORCHESTRATOR_PLANNING` | Orchestrator | `ExecutionPlan` (task DAG, assigned departments, parallelizable nodes, budget split) | Validates budget <= project cap and DAG is acyclic |
| 3. `REPOSITORY_ANALYSIS` | SWE Agent + RAG Engine | `RepoContextReport` (repo structure, tech stack, candidate files, verified citations) | Hybrid pgvector + `tsvector` query scoped by org/repo ACL |
| 4. `IMPLEMENTATION_PLAN` | SWE Agent | `ImplementationPlan` (files to create/edit, API contract, DB entities, test strategy) | Path allowlist & repo-boundary policy validation |
| 5. `CODE_GENERATION` | SWE Agent | `CodeChangeSet` (diffs/files written inside ephemeral isolated workspace branch) | Path traversal check, secret pre-check, git diff generated deterministically |
| 6. `UNIT_AND_INTEGRATION_TESTS` | QA & Testing Agent + Sandbox | `TestRunReport` (pass/fail counts, failing stack traces, coverage metrics) | Runs strictly inside isolated Docker container (`--network=none`); feeds failures back to SWE Agent up to `max_fix_loops` (default 3) |
| 7. `SECURITY_SCANNING` | Security Agent + Scanners | `SecurityScanReport` (Semgrep/Bandit, Gitleaks, Trivy/OSV, policy findings) | Hard gate: any `CRITICAL` vuln or leaked secret blocks progression and routes back to repair or fails |
| 8. `QUALITY_EVALUATION` | Evaluation Agent | `EvaluationReport` (deterministic checklist + DeepEval correctness/plan adherence + cost/latency) | Compares against baseline threshold; flags regressions |
| 9. `HUMAN_APPROVAL` | Control Plane Approval Gate | `ApprovalRequest` (full git diff, test report, security report, eval score, cost) | LangGraph `interrupt()` suspends thread in Postgres until RBAC `REVIEWER`/`ADMIN` approves or rejects |
| 10. `GITHUB_PULL_REQUEST` | SWE Agent + GitHub MCP | `PullRequestResult` (branch, commit SHA, PR number, PR URL) | Requires signed approval token + unique idempotency key; never duplicates PRs on retry |
| 11. `STAGING_DEPLOYMENT` | DevOps Agent | `DeploymentResult` (Docker build digest, manifest validation, staging URL, status) | Requires explicit staging approval; validates compose/K8s config before rollout |
| 12. `HEALTH_MONITORING` | DevOps + SRE Agents | `HealthReport` (HTTP health probes, error rate, p95 latency, log summary) | Polls `/actuator/health` & error logs across observation window |
| 13. `INCIDENT_DETECTION_AND_RECOVERY` | SRE Agent | `IncidentInvestigation` (anomaly, correlated commit/deploy, runbook refs, remediation plan) | Never executes recovery automatically; requires explicit `EXECUTE_RECOVERY` approval before rollback/restart |

---

## 3. Flagship End-to-End Demonstration Sequence

**User Prompt**:
> *"Build an employee management REST API using Spring Boot, PostgreSQL and JWT authentication."*

```mermaid
sequenceDiagram
    actor Engineer
    participant UI as APEX Dashboard
    participant CP as Control Plane (Spring Boot)
    participant K as Kafka (KRaft)
    participant AI as AI Engine (LangGraph)
    participant SB as Docker Sandbox
    participant GH as GitHub API

    Engineer->>UI: Submit task + select target repository
    UI->>CP: POST /api/v1/executions (with Idempotency-Key)
    CP->>CP: Validate RBAC, budget, persist execution + outbox
    CP->>K: Publish StartWorkflowCommand
    K->>AI: Consume command & start LangGraph thread

    AI->>AI: Stage 1-4: Requirement Analysis -> Plan -> Repo RAG -> Impl Plan
    AI->>K: Emit stage progress & token usage events
    CP-->>UI: Stream live updates via SSE

    AI->>SB: Stage 5: Create ephemeral branch workspace & generate Spring Boot Employee API + Flyway + JWT
    AI->>SB: Stage 6: Run JUnit 5 + integration tests inside isolated container
    alt Test Failure Detected
        SB-->>AI: Failing test trace
        AI->>AI: QA Agent diagnoses failure -> SWE Agent patches code
        AI->>SB: Re-run tests in fresh container
    end

    AI->>SB: Stage 7: Run Gitleaks + Semgrep + Trivy/OSV scanners
    AI->>AI: Stage 8: Evaluation Agent verifies endpoints, coverage, security, cost
    AI->>K: Stage 9: LangGraph interrupt() -> Publish ApprovalRequested (CREATE_PR)
    CP-->>UI: Approval Center displays diff, test results, scan report, eval scores

    Engineer->>UI: Review diff & click Approve
    UI->>CP: POST /api/v1/approvals/{id}/decision (APPROVED)
    CP->>K: Publish signed ApprovalGranted event
    K->>AI: Resume LangGraph thread from Postgres checkpoint

    AI->>GH: Stage 10: Push feature branch & open Pull Request (idempotent)
    AI->>K: Request Staging Deploy Approval -> Engineer Approves
    AI->>SB: Stage 11-12: Build Docker image, deploy staging stack, verify /actuator/health
    AI->>AI: Stage 13: SRE checks logs/metrics; if synthetic fault injected, correlates deploy & proposes rollback
    AI->>K: Publish WorkflowCompleted + final cost/eval metrics
```
