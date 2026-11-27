# APEX AI — System Architecture & Service Boundaries

## 1. Architectural Principles

1. **Deterministic code for deterministic work; AI only for reasoning.** State transitions, RBAC, idempotency enforcement, budget hard-stops, static security scanning, Git plumbing, and container isolation are deterministic code — never delegated to LLM judgment alone.
2. **Modular monoliths before microservices.** Start with two cleanly bounded runtime services (**Spring Boot Control Plane** and **Python AI Execution Plane**) communicating over authenticated HTTP (synchronous commands/queries) and **Apache Kafka (KRaft)** (asynchronous execution lifecycle, audit, and telemetry events).
3. **Controlled autonomy with cryptographic & state-machine approval gates.** Consequential actions (`CREATE_PR`, `DEPLOY_STAGING`, `EXECUTE_RECOVERY`) pause LangGraph execution via persistent PostgreSQL checkpoints (`interrupt()`) and require an authenticated RBAC-authorized user decision persisted in the Control Plane.
4. **Zero host execution of generated code.** All build, test, and scan workloads execute inside ephemeral, rootless/non-root Docker containers with dropped capabilities, read-only root filesystems, CPU/RAM/PID/timeout caps, and restricted networking.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Enterprise Dashboard (React 19 + Vite + Tailwind v4 + React Flow)"]
        UI["16 SaaS Views + SSE Live Stream + Approval Center"]
    end

    subgraph ControlPlane["Control Plane — Java 21 / Spring Boot 4.1.x"]
        API["REST API + OpenAPI 3 + Rate Limiter"]
        Auth["Spring Security 7 + Nimbus JOSE JWT + RBAC"]
        Domain["Project / Repo / Workflow / Approval / Deployment / Incident Modules"]
        Audit["Immutable Audit & Cost Ledger"]
        SSE["Live Execution Streamer (SSE via Redis PubSub)"]
    end

    subgraph DataInfra["Core Data & Event Backbone"]
        PG[("PostgreSQL 17 + pgvector\n(apex schema + langgraph schema)")]
        Redis[("Redis 7\n(Locks, Idempotency, Rate Limit, PubSub)")]
        Kafka[("Apache Kafka (KRaft)\n(Commands, Events, Incidents, DLQ)")]
    end

    subgraph AIPlane["AI Execution Plane — Python 3.13 / FastAPI"]
        Orch["LangGraph Orchestrator\n(Stateful 14-Stage Graph + PG Checkpointer)"]
        Rel["AI Reliability Engine\n(Loop Guard, Budgets, Backoff, Idempotency)"]
        Sec["AI Security Engine\n(Prompt Guard, Tool Allowlist, Output Validator, Redaction)"]
        RAG["Knowledge & RAG Engine\n(LlamaIndex + pgvector HNSW + PG tsvector)"]
        Agents["Specialist Departments\n(SWE | QA | Security | DevOps | SRE | Eval)"]
        MCP["MCP Tool Gateway\n(GitHub, Sandbox FS, Scanners, Telemetry)"]
        Providers["Model Provider Router\n(OpenAI | Anthropic | Gemini | Ollama)"]
    end

    subgraph Isolation["Isolated Execution Zone (Docker Engine)"]
        BuildBox["Ephemeral Code/Test Container\n(--network=none, --cap-drop=ALL, non-root)"]
        ScanBox["Security Scanner Container\n(Semgrep, Bandit, Gitleaks, Trivy/OSV)"]
    end

    subgraph Observability["Observability & Analytics Stack"]
        OTel["OpenTelemetry Collector"]
        Langfuse["Langfuse v3 (LLM Traces, Prompts, Evals)"]
        Grafana["Prometheus + Grafana (SLIs, Latency, Cost)"]
    end

    UI -->|"HTTPS + JWT + SSE"| API
    API --> Auth --> Domain
    Domain --> PG
    Domain --> Redis
    Domain --> Kafka
    Redis --> SSE --> UI

    Kafka <-->|"Execution Commands & Stage Events"| Orch
    Domain <-->|"HMAC-Signed Internal REST"| Orch
    Orch --> Rel
    Orch --> Sec
    Orch --> Agents
    Agents --> RAG --> PG
    Agents --> MCP
    Agents --> Providers
    MCP --> BuildBox
    MCP --> ScanBox

    ControlPlane -->|"OTLP"| OTel
    AIPlane -->|"OTLP + Langfuse SDK v4"| OTel
    AIPlane -->|"Traces & Scores"| Langfuse
    OTel --> Grafana
```

---

## 3. Service Boundaries & Ownership Matrix

| Capability | Owner Service | Rationale |
| :--- | :--- | :--- |
| User auth, JWT issuance/rotation, Organization RBAC | **Control Plane (Spring Boot)** | Single source of truth for identity, tenant boundaries, and enterprise security policies |
| CRUD for Projects, Repositories, Workflows, Agent Configs | **Control Plane (Spring Boot)** | Strong relational invariants, Flyway migrations, transactional audit logging |
| Approval policy evaluation & human approval decisions | **Control Plane (Spring Boot)** | Security boundary: AI plane cannot self-approve; only Control Plane emits signed `ApprovalGranted` events |
| Cost ledger, token accounting rollups, immutable Audit Logs | **Control Plane (Spring Boot)** | Financial & compliance records belong in the transactional system of record |
| Stateful multi-agent LangGraph execution & checkpointing | **AI Execution Plane (FastAPI)** | Native Python ecosystem for LangGraph, Pydantic AI, MCP SDK, LlamaIndex, and DeepEval |
| Hybrid RAG indexing & code chunk retrieval | **AI Execution Plane (FastAPI)** | AST/code-aware splitting, embedding APIs, LlamaIndex retriever scoped by `organization_id` + `repository_id` |
| Isolated Docker sandbox orchestration & security scanners | **AI Execution Plane (FastAPI)** | Co-located with SWE/QA/Security agents; enforces strict container security profiles |
| GitHub PR creation & staging deploy execution | **Split (Policy: Control Plane; Execution: AI/DevOps worker)** | Control Plane verifies valid signed approval token + idempotency key before permitting external mutation |
| Enterprise UI & visual workflow editing | **Frontend (React 19 + React Flow)** | Stateless SPA consuming Control Plane REST + SSE APIs only (never talks directly to AI plane or DB) |

---

## 4. Event-Driven Communication (Kafka KRaft Topics)

| Topic | Producer | Consumer(s) | Purpose & Delivery Semantics |
| :--- | :--- | :--- | :--- |
| `apex.workflow.commands` | Control Plane | AI Engine | Start, resume (post-approval), or cancel a workflow execution. Keyed by `execution_id`. |
| `apex.workflow.events` | AI Engine | Control Plane | Stage transitions, task completions, agent handoffs, token/cost deltas. Processed idempotently via `(event_id)`. |
| `apex.approval.requests` | AI Engine | Control Plane | Emitted when LangGraph hits `interrupt()` for PR creation, staging deploy, or recovery action. |
| `apex.approval.decisions` | Control Plane | AI Engine | Signed human `APPROVED` / `REJECTED` decision resuming or aborting the paused LangGraph thread. |
| `apex.security.events` | AI Engine & Control Plane | Control Plane | Scanner findings, prompt injection detections, denied tool calls, rate-limit triggers. |
| `apex.ops.incidents` | SRE Agent / Monitors | Control Plane & AI Engine | Health check failures, anomaly alerts, deployment correlations, recovery triggers. |
| `apex.dlq` | Any consumer | Ops / SRE Alerting | Poison messages after bounded retries with full correlation & trace headers. |

---

## 5. Dedicated Subsystems Inside the AI Execution Plane

### 5.1 AI Reliability Engine (`ai-engine/app/reliability/`)
- **Loop Detection**: Tracks `(node_name, normalized_tool_call_hash)` per execution; aborts or escalates after configurable repeat threshold (default: 3 identical calls).
- **Hard Execution Budgets**: Enforces `max_tool_calls`, `max_iterations`, `token_budget`, `budget_usd`, and wall-clock `timeout_seconds` at every LangGraph node wrapper.
- **Resilience & Rate-Limit Backoff**: Exponential backoff with jitter for transient HTTP 429/503 LLM errors; circuit breaker per model provider with optional configured fallback model.
- **Checkpoint Resumability**: Uses `langgraph-checkpoint-postgres` in dedicated PostgreSQL `langgraph` schema; crashed workers resume from last committed node state without re-running completed stages.
- **Idempotency Guard**: Every side-effecting tool declares `is_idempotent: bool`. Non-idempotent tools (`create_pull_request`, `trigger_deploy`, `run_recovery`) require an execution-scoped `idempotency_key` locked in Redis (`SET NX EX`) + persisted in `tool_calls` — never blindly retried on uncertain outcome.

### 5.2 AI Security Engine (`ai-engine/app/security/`)
- **Least-Privilege Tool Allowlists**: Each agent configuration declares exact permitted MCP tools (e.g., QA Agent cannot call `github.create_pr`; DevOps Agent cannot modify source code).
- **Prompt Injection Defense**: Multi-layer defense: (1) structural separation of untrusted repo/issue text inside XML-fenced data delimiters, (2) deterministic heuristic + classifier injection screening before tool dispatch, (3) strict Pydantic schema validation on outputs, (4) policy checks validating file paths remain inside workspace root (no path traversal) and target repo matches execution scope.
- **Secret Masking**: Regex + entropy redaction filter scrubs API keys, JWTs, AWS/GitHub tokens, and DB passwords before persisting `agent_messages`, `tool_calls`, `audit_events`, or emitting OTel/Langfuse spans.

### 5.3 Knowledge & RAG Engine (`ai-engine/app/rag/`)
- **Repository-Aware Chunking**: AST/language-aware chunking (Java, Python, TypeScript, YAML, Markdown) storing `file_path`, `symbol_name`, `commit_sha`, and `content_hash`.
- **Hybrid Retrieval**: Reciprocal Rank Fusion (RRF) combining `pgvector` HNSW cosine similarity and PostgreSQL `tsvector` lexical search via `llama-index-vector-stores-postgres` + parameterized SQL ACL filters (`WHERE organization_id = :org AND repository_id = :repo AND is_stale = false`).
- **Freshness & Source Verification**: Re-indexing diffs `commit_sha` / `content_hash` and marks superseded chunks `is_stale = true`. Retrieved snippets carry mandatory `file_path:line_start-line_end@commit_sha` citations; the agent must verify file content in workspace before claiming facts about current code.

### 5.4 Observability & Analytics
- **Distributed Trace Propagation**: W3C `traceparent` headers flow from Frontend -> Spring Boot (`spring-boot-starter-opentelemetry`) -> Kafka headers -> FastAPI -> LangGraph -> Langfuse v4 (`CallbackHandler` + `propagate_attributes`).
- **Telemetry Privacy**: `LANGFUSE_MASK_SENSITIVE_DATA=true` masks secrets/PII before span export.
- **Metrics**: Prometheus scrapes Spring Boot Actuator & FastAPI metrics; Grafana dashboards visualize workflow duration, stage failure rate, retry counts, token burn, USD cost per workflow, and evaluation pass rates.
