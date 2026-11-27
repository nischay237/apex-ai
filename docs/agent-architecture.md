# APEX AI — 9-Department Multi-Agent Architecture

## 1. Specialist Agent Departments & Separation of Duties

| # | Agent Code | Department | Primary Responsibility | Tool Scope |
|---|---|---|---|---|
| 1 | `orchestrator` | Central Planner | Requirement decomposition, DAG planning, budget coordination | `rag.search`, `workflow.plan`, `task.delegate` |
| 2 | `architect` | System Architect | Pre-coding ADR design, service/security boundaries, risk tier | `rag.search`, `workspace.read_file`, `architecture.adr` |
| 3 | `swe` | Software Engineer | Repo analysis, implementation plan, isolated code gen & guarded PRs | `rag.search`, `workspace.*`, `github.create_pr` |
| 4 | `qa` | QA & Testing | Isolated sandbox test execution, coverage & failure diagnosis | `workspace.read_file`, `sandbox.run_tests`, `sandbox.read_coverage` |
| 5 | `security` | Security Engineer | SAST, secret leakage, CVE checks, direct & indirect prompt-injection scan | `workspace.read_file`, `scanner.*` |
| 6 | `reviewer` | Independent Reviewer | **Mandatory separation of duties** (`reviewer != author`); SWE cannot self-approve | `rag.search`, `workspace.read_file`, `workspace.git_diff`, `review.submit` |
| 7 | `devops` | DevOps Engineer | Dockerfile/manifest validation, approval-gated staging deploy & rollback | `sandbox.docker_build`, `deploy.*` |
| 8 | `sre` | Site Reliability Engineer | Health probing, commit correlation, runbook RAG & recovery proposals | `telemetry.*`, `rag.search_runbooks`, `recovery.execute` |
| 9 | `evaluation` | Quality Evaluation | Deterministic & DeepEval quality scoring + baseline regression gate | `workspace.read_file`, `eval.*` |

## 2. Stateful LangGraph Pipeline & Durable Crash Recovery

```mermaid
flowchart LR
    REQ[Requirement Analysis] --> PLAN[Orchestrator Plan]
    PLAN --> REPO[Hybrid RAG Repo Analysis]
    REPO --> ARCH[System Architect ADR]
    ARCH --> IMPL[Implementation Plan]
    IMPL --> CODE[Isolated Code Gen]
    CODE --> TEST[Sandbox QA Tests]
    TEST -->|fail & retries left| CODE
    TEST -->|pass| SEC[Security Scanners]
    SEC -->|blocking & retries left| CODE
    SEC -->|pass| REV[Independent Reviewer]
    REV -->|changes requested| CODE
    REV -->|approved| EVAL[Quality Evaluation]
    EVAL --> GATE{Human Approval<br/>LangGraph interrupt}
    GATE -->|APPROVED| PR[Guarded GitHub PR]
    PR --> STG[Staging Deploy]
    STG --> SRE[Health & SRE Runbooks]
    GATE -->|REJECTED| END_REJ[Terminated]
```

- **Durable Checkpointing**: `DurableSqliteCheckpointer` persists full LangGraph state to SQLite WAL on disk (with `PostgresSaver` path for multi-replica production), ensuring paused `interrupt()` threads survive full worker crashes and resume cleanly.
