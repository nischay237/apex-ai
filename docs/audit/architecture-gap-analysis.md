# APEX AI — Phase 0 Architecture Gap Analysis (P0–P3)

Each architectural gap below is verified against actual source code in `031dba7`.

---

### ARCH-001 [P0 — Critical]: Direct Docker Socket Mount into AI Engine (No Dedicated Sandbox Orchestrator)
- **Existing behavior**: `docker-compose.yml:130` mounts `/var/run/docker.sock:/var/run/docker.sock` directly into `ai-engine`, and `ai-engine/app/sandbox/runner.py` constructs `docker run` CLI calls inside the AI Engine process.
- **Problem**: Any compromise or indirect prompt injection leading to code execution inside `ai-engine` yields root-equivalent Docker daemon control over the host machine. Violates Absolute Rule 11.
- **Root cause**: Sandbox execution was co-located inside `ai-engine` during initial scaffolding instead of isolated behind an authenticated minimal-API orchestrator service.
- **Recommended solution**: Remove `/var/run/docker.sock` from `ai-engine`; build a dedicated `sandbox-orchestrator/` service exposing a narrow HMAC-authenticated job API (`POST /jobs`, `GET /jobs/{id}`) with strict command allowlists, seccomp profile, workspace isolation, disk/artifact caps, and optional gVisor (`--runtime=runsc`) / rootless Docker backend.
- **Files affected**: `docker-compose.yml`, `ai-engine/app/sandbox/runner.py`, new `sandbox-orchestrator/` service, `infra/docker/sandboxes/seccomp-default.json`.
- **Tests required**: Policy rejection tests (host mount, root user, disallowed binary, network escape, fork bomb, path traversal, timeout kill).
- **Verification criteria**: `ai-engine` has zero Docker socket access in Compose/K8s; all sandbox jobs route exclusively through `sandbox-orchestrator` and pass all escape-resistance tests.

---

### ARCH-002 [P1 — High]: Transactional Outbox Written Without Relay Publisher or Kafka Consumers
- **Existing behavior**: `PlatformWorkflowService.java:150` saves `OutboxEventEntity` to `outbox_events`, then dispatches directly to `ai-engine` via `@Async` HTTP (`AiEngineClient.postSignedAsync`). Zero Kafka producers or consumers are wired.
- **Problem**: `outbox_events` rows remain `PENDING` indefinitely. If `ai-engine` is temporarily down or restarts during dispatch, workflow commands are silently dropped instead of durably delivered via Kafka with retry + DLQ.
- **Root cause**: Initial MVP bypassed Kafka relay wiring to simplify local H2 testing.
- **Recommended solution**: Implement a scheduled transactional `OutboxPublisher` using `KafkaTemplate` with `FOR UPDATE SKIP LOCKED` (when Kafka enabled) + schema-versioned `EventEnvelope(eventId, schemaVersion, occurredAt, traceId, payload)`, a durable `processed_events` deduplication table for idempotent consumption, exponential backoff + `apex.dlq` routing, and Kafka consumer worker in `ai-engine` with graceful HTTP fallback mode documented when Kafka is disabled locally.
- **Files affected**: `backend/src/main/java/com/apexai/platform/service/PlatformWorkflowService.java`, new `OutboxRelayService.java`, `KafkaEventBridge.java`, `V6__outbox_and_idempotency_upgrades.sql`, `ai-engine/app/events/kafka_worker.py`.
- **Tests required**: Duplicate event idempotency, Kafka unavailable resilience, poison message -> DLQ, outbox restart recovery tests.
- **Verification criteria**: Outbox transitions `PENDING -> PUBLISHED`; duplicate `event_id` produces zero duplicate side effects; poison messages route cleanly to `apex.dlq`.

---

### ARCH-003 [P1 — High]: Public REST Controllers Expose Raw JPA Entities Without DTOs, Envelopes, or Pagination
- **Existing behavior**: 14 controller endpoints across `ProjectController`, `RepositoryController`, `AgentController`, `WorkflowController`, `ExecutionController`, `ApprovalController`, `OperationsController`, `AuthController` return `*Entity` classes directly and return unbounded lists (`findTop100...`, `findAll...`).
- **Problem**: Leaks internal persistence structure (`version`, `encryptedCredentialRef` manually nulled in `RepositoryController`, internal JPA fields), breaks backward-compatible schema evolution, lacks standardized `{success, data, error, traceId}` response envelopes, and causes memory/latency degradation under scale without pagination.
- **Root cause**: Entities were returned directly for speed in initial scaffolding.
- **Recommended solution**: Introduce `ApiResponse<T>(boolean success, T data, ApiError error, String traceId)` + `PageResponse<T>` DTOs, dedicated request/response DTO records + MapStruct mappers, `Pageable` pagination/sorting on all collection endpoints, and `CorrelationIdFilter` populating MDC + response `X-Trace-Id` header.
- **Files affected**: `backend/pom.xml` (MapStruct), all controllers in `backend/src/main/java/com/apexai/platform/web/`, new `dto/` and `mapper/` packages, `GlobalExceptionHandler.java`, `frontend/src/api/client.ts`.
- **Tests required**: MockMvc contract tests verifying envelope structure, `traceId` presence, pagination metadata, and zero sensitive entity fields serialized.
- **Verification criteria**: Zero `*Entity` return types in `web/*.java`; OpenAPI 3 spec documents typed DTO responses and pagination query params.

---

### ARCH-004 [P1 — High]: Multi-Agent Graph Missing System Architect & Independent Reviewer Separation + Volatile MemorySaver
- **Existing behavior**: `ai-engine/app/graphs/engineering_workflow.py` uses in-memory `MemorySaver()`, merges architecture & implementation planning inside `SoftwareEngineeringAgent`, and has no separate `IndependentReviewerAgent`.
- **Problem**: Checkpoints are lost on worker crash/restart; SWE Agent effectively hands off straight to QA/Eval without an independent adversarial architectural & code reviewer checking its output before human approval.
- **Root cause**: Initial graph used 7 departments and `MemorySaver()` for local zero-dependency runs.
- **Recommended solution**: Refactor to explicit **8 specialist agents** (Central Planner, System Architect, Software Engineer, QA, Security, Independent Reviewer, DevOps, SRE) with strict separation (SWE cannot approve its own code; Independent Reviewer runs on separate review path/model), strongly typed `WorkflowState`, and SQLite/PostgreSQL persistent checkpointer (`SqliteSaver` local durable fallback + `PostgresSaver` when `DATABASE_URL` configured) so checkpoints survive process restarts!
- **Files affected**: `ai-engine/app/agents/departments.py`, `ai-engine/app/graphs/engineering_workflow.py`, `ai-engine/app/core/schemas.py`.
- **Tests required**: Checkpoint crash/restart recovery test, Independent Reviewer blocking defective code test, SWE self-approval denial test.
- **Verification criteria**: Killing and recreating the runner resumes paused thread from durable checkpoint; Reviewer independently emits structured findings before `HUMAN_APPROVAL`.

---

### ARCH-005 [P1 — High]: Hybrid RAG Engine Runs In-Memory Only With Hash Embeddings (No Live pgvector/Cross-Encoder)
- **Existing behavior**: `ai-engine/app/rag/engine.py` stores chunks in `self._chunks` list using 64-dim SHA-256 hash vectors; `build_pgvector_hybrid_sql()` is never executed; no reranker, no embedding version tracking, no retrieval cache.
- **Problem**: Indexed repositories vanish on restart, semantic recall is limited to exact token hashes rather than real embeddings + reranking, and no measurable RAG benchmark exists.
- **Root cause**: Avoided external DB/model dependency in initial prototype.
- **Recommended solution**: Implement dual-backend repository store (`PgVectorStore` executing live parameterized HNSW + `tsvector` RRF SQL when `DATABASE_URL` is configured + persistent SQLite/local fallback with embedding-version tracking), lexical/semantic + cross-encoder reranking stage, document deduplication by `content_hash`, commit-based incremental re-indexing, and a **100-question reproducible RAG evaluation dataset** measuring Recall@K, Precision@K, MRR, nDCG, and latency.
- **Files affected**: `ai-engine/app/rag/engine.py`, new `ai-engine/app/rag/reranker.py`, `ai-engine/app/rag/pgvector_store.py`, `ai-engine/app/evaluation/datasets/rag_eval_100.json`.
- **Tests required**: Cross-org isolation, incremental commit update, deduplication, and 100-question retrieval benchmark runner.
- **Verification criteria**: Real measured Recall@5, Precision@5, MRR, nDCG published in `docs/evaluation/rag-benchmark.md`.

---

### ARCH-006 [P1 — High]: Missing Engineering Evidence Center (Phase 20)
- **Existing behavior**: Test, security, and eval records exist separately with no unified Evidence ledger, commit-SHA provenance model, 6-state honest status system (`PASSED`, `FAILED`, `NOT EXECUTED`, `NOT CONFIGURED`, `UNAVAILABLE`, `NEEDS REVIEW`), or Evidence Center UI.
- **Problem**: Cannot provide technical interviewers or auditors a single tamper-evident, org-scoped Evidence Center proving real verified execution artifacts.
- **Root cause**: Introduced in Phase 20 transformation scope.
- **Recommended solution**: Add Flyway migration for `evidence_records`, Control Plane `EvidenceController` + `EvidenceService` (org-scoped, RBAC-protected, secret-redacted, downloadable JSON/Markdown reports), automatic evidence ingestion from CI/test/security/RAG/workflow runs, and dedicated Evidence Center UI screen.
- **Files affected**: New Flyway migration, `EvidenceRecordEntity`, `EvidenceController`, `EvidenceService`, `frontend/src/pages/sections/EvidenceCenterSection.tsx`.
- **Tests required**: Multi-tenant evidence isolation test, explicit `NOT EXECUTED` / `FAILED` status persistence test, report export test.
- **Verification criteria**: Evidence Center displays only real recorded artifacts with commit SHA and never shows green success for unexecuted checks.

---

### ARCH-007 [P2 — Medium]: Frontend Uses Polling Instead of Live SSE & Missing Key Enterprise Screens/Polish
- **Existing behavior**: `frontend/src/pages/sections/CoreSections.tsx` polls every 4–8 seconds (`refetchInterval`) despite `ExecutionController` already exposing `/api/v1/executions/{id}/stream`. Missing dedicated **RAG Explorer**, **System Health Dashboard**, and **Evidence Center**, plus missing `ErrorBoundary`, skeleton loaders, pagination, role-based UI guards, and code splitting (`917 kB` single chunk).
- **Problem**: Stale real-time UX, unnecessarily high polling load on Control Plane, missing Phase 16/20 screens, and large initial JS bundle.
- **Root cause**: Initial frontend prioritized wiring all 16 baseline views rapidly.
- **Recommended solution**: Integrate real authenticated SSE stream (`fetch` stream / EventSource with reconnect), add `RAG Explorer`, `System Health Dashboard`, and `Evidence Center`, add `ErrorBoundary`, skeleton loaders, RBAC UI guards, `React.lazy` code splitting, and eliminate remaining `any` usages.
- **Files affected**: `frontend/src/App.tsx`, `frontend/src/api/client.ts`, `frontend/src/pages/sections/*`.
- **Tests required**: Vitest + React Testing Library unit/component tests + Playwright E2E suite.
- **Verification criteria**: Real SSE updates render live without fake timers; zero `any` in production TS; chunk warnings eliminated; Vitest + Playwright pass.

---

### ARCH-008 [P2 — Medium]: Missing Resilience4j Circuit Breakers, Bulkheads, Multi-Model Complexity Router & Full Observability Dashboards
- **Existing behavior**: `backend/pom.xml` has no Resilience4j; `ai-engine` lacks task-complexity model routing (Anthropic/Ollama/OpenAI/Gemini) and Langfuse callback injection; only 1 Grafana dashboard exists with zero Prometheus alert rules.
- **Problem**: Downstream AI Engine or LLM provider slowdowns can exhaust Control Plane threads; model costs aren't optimized by task complexity; operational alerting is missing.
- **Root cause**: Deferred beyond initial MVP.
- **Recommended solution**: Add Resilience4j circuit breaker + bulkhead + retry policies in Control Plane, expand `ModelProviderRouter` with complexity routing + Anthropic/Ollama adapters + org budget checks, wire Langfuse callback + structured JSON logging with correlation IDs, and provision all 6 Grafana dashboards + Prometheus alert rules.
- **Files affected**: `backend/pom.xml`, `AiEngineClient.java`, `ai-engine/app/core/llm_router.py`, `infra/observability/grafana/*`.
- **Tests required**: Circuit breaker open/half-open test, provider timeout fallback test, budget exceeded enforcement test.
- **Verification criteria**: Simulated AI Engine outage opens circuit cleanly without thread starvation; all 6 Grafana dashboard JSONs and Prometheus alert rules validate cleanly.
