# APEX AI — Phase 0 Complete Repository Audit

- **Audit Date**: 2026-11-27
- **Repository**: `https://github.com/nischay237/apex-ai` (local HEAD `031dba7`)
- **Audit Standard**: Zero assumptions from README claims; every finding verified directly against source files, migrations, Dockerfiles, Compose manifests, CI workflows, and live baseline test execution.

---

## 1. Repository Inventory (`031dba7` — 164 Tracked Files)

| Directory / File | Tracked Files | Primary Contents |
| :--- | :---: | :--- |
| `backend/` | 91 | Java 21 + Spring Boot 4.1.3 Control Plane (`pom.xml`, `Dockerfile`, 23 JPA entities, 23 repos, 5 services, 11 REST controllers, 5 Flyway SQL migrations `V1`–`V5`, 3 JUnit test classes) |
| `ai-engine/` | 31 | Python 3.13 + FastAPI + LangGraph 1.2.24 AI Engine (`pyproject.toml`, `Dockerfile`, 7 agent classes in `departments.py`, 14-stage `engineering_workflow.py`, `ReliabilityEngine`, `SecurityEngine`, `HybridRagEngine`, `DockerSandboxRunner`, `ApexMcpGateway`, 10-case benchmark, 11 Pytest tests) |
| `frontend/` | 20 | React 19 + TypeScript 5.7 + Vite 6 + Tailwind v4 + `@xyflow/react` + TanStack Query + Zustand + Recharts (`App.tsx`, `AuthScreen.tsx`, `WorkflowCanvas.tsx`, 16 section views across 3 files) |
| `docs/` | 9 | `architecture.md`, `database-schema.md`, `workflow-specification.md`, `security-threat-model.md`, `api-reference.md`, `demo-guide.md`, `benchmarks.md`, `adr/0001-*.md`, `runbooks/incident-response.md` |
| `infra/` | 8 | Postgres init SQL, 3 sandbox Dockerfiles, OTel Collector config, Prometheus config, 1 Grafana dashboard JSON, 1 K8s stack manifest |
| `.github/` | 1 | `.github/workflows/ci.yml` |
| Root configs | 4 | `docker-compose.yml`, `.env.example`, `.gitignore`, `README.md` |

---

## 2. Verified Baseline Build & Test Results (Executed 2026-11-27)

| Tier | Exact Command Executed | Result | Measured Duration | Notes / Limitations |
| :--- | :--- | :---: | :---: | :--- |
| **Control Plane (Java 21)** | `mvn -B -o -DargLine=-javaagent:...byte-buddy-agent-1.18.17.jar test` | **5 / 5 PASSED** (`0` failures, `0` errors) | `22.755 s` | Runs on H2 PostgreSQL-compat mode (`application-test.yml`). `PostgresFlywayTestcontainersIT` skipped because Docker daemon is not installed locally (`ENABLE_DOCKER_TESTS` unset). |
| **AI Engine (Python 3.13)** | `.venv\Scripts\pytest.exe -v tests/` | **11 / 11 PASSED** (`0` failures, `0` skipped) | `1.87 s` | Uses `MemorySaver()`, in-memory `HybridRagEngine`, `local-deterministic` LLM fallback, and `STATIC_VERIFICATION_NO_DOCKER` mode. |
| **Security Eval Benchmark** | `run_benchmark_suite()` | **10 / 10 PASSED** (`F1=1.00`, `FPR=0.0%`) | `0.81 ms` | Only 10 cases (needs >=100 diverse attack/clean cases). |
| **Frontend (React 19 / TS)** | `npm run typecheck` + `npm run build` | **0 TS errors · Build PASSED** (`2,085` modules) | `7.64 s` | Zero Vitest, RTL, or Playwright tests exist yet. Bundle chunk warning (`917 kB`). |

---

## 3. Honest Phase-by-Phase Maturity Matrix (Phases 1–22)

Every phase below is audited strictly against **actual code**, not documentation claims:

| Phase | Area | Status | Honest Evidence from Source Inspection |
| :---: | :--- | :---: | :--- |
| **1** | Enterprise Backend Engineering | **Partially Implemented** | Modular Control Plane & RFC 7807 `GlobalExceptionHandler` exist, **but** 14 controller methods return raw JPA `*Entity` objects directly, no `{success, data, error, traceId}` envelope, no pagination/sorting (`Pageable`), no correlation-ID MDC filter, no MapStruct DTO mappers, no per-endpoint configurable timeouts. |
| **2** | Enterprise Auth & Multi-Tenancy | **Partially Implemented / Security Concern** | Nimbus JOSE JWT + rotating refresh tokens + 5 roles exist (`ENGINEER` instead of `DEVELOPER`), **but** uses BCrypt instead of Argon2id, lacks refresh-token reuse-family revocation, lacks login rate limiting & account lockout, lacks PostgreSQL RLS, lacks `organization_id` column on `test_executions`/`security_findings`/`evaluation_results` (causes noisy-neighbor filtering bug in `VerificationController`), and has **0** negative cross-tenant isolation tests. |
| **3** | Production Secret Management | **Security Concern (P0)** | AES-256-GCM encryption & `SecretRedactor` exist, **but** `application.yml`, `docker-compose.yml`, and `ai-engine/app/core/config.py` contain hardcoded insecure fallback secrets with **no fail-fast startup validator** in production, no key-version rotation, no credential-access audit trail, and no Vault integration hook. |
| **4** | Secure Execution Sandbox | **Security Concern (P0)** | `DockerSandboxRunner` constructs hardened `docker run` flags, **but** `docker-compose.yml:130` mounts `/var/run/docker.sock:/var/run/docker.sock` directly into `ai-engine`! No dedicated **Sandbox Orchestrator** service exists, no seccomp JSON profile, no command allowlist validator, no disk/artifact quotas, and no sandbox escape regression suite. |
| **5** | Distributed Event-Driven Architecture | **Partially Implemented / Broken Outbox** | `outbox_events` table and JPA entity exist and `PlatformWorkflowService` inserts rows, **but** there is **no outbox relay publisher**, **no Kafka producer/consumer wiring**, **no event schema versioning**, **no DLQ**, and no duplicate-message/crash-recovery tests. Dispatch bypasses Kafka via direct async HTTP. |
| **6** | Advanced Multi-Agent Orchestration | **Partially Implemented** | Real 14-stage LangGraph with `interrupt()`/`Command(resume=...)` and 7 agents exist, **but** uses volatile `MemorySaver()` (lost on restart), lacks dedicated **System Architect Agent** and **Independent Reviewer Agent** (currently 7 agents, not 8 with independent code review separation), and `WorkflowState` is loosely typed (`dict[str, Any]`). |
| **7** | Advanced Hybrid RAG Engine | **Partially Implemented** | RRF search, chunking, ACL filter, and staleness tracking exist in `rag/engine.py`, **but** run purely in-memory with a 64-dim hash embedding (`build_pgvector_hybrid_sql()` is unused string template!), lacks live pgvector/tsvector DB queries, cross-encoder reranking, embedding version tracking, caching, and lacks the 100-question RAG evaluation dataset (Recall@K, Precision@K, MRR, nDCG). |
| **8** | Multi-Model Routing & Cost Optimization | **Partially Implemented** | `ModelProviderRouter` supports OpenAI, Google Gemini, and `local-deterministic` fallback with pricing table, **but** lacks Anthropic & Ollama adapters, lacks complexity-based task routing (classification/planning/code/review/summary), lacks per-org budget enforcement in AI Engine, and lacks circuit-breaker provider fallback tests. |
| **9** | AI Evaluation Framework | **Partially Implemented** | Deterministic evaluator exists with 10 benchmark cases, **but** lacks 100+ case security/injection dataset, lacks codegen/routing/self-heal datasets, lacks DeepEval integration test harness, and lacks historical regression tracking UI charts. |
| **10** | AI Security & Threat Defense | **Partially Implemented** | Pattern-based prompt injection detector, redactor, tool allowlist, path & branch guards exist, **but** lacks SSRF URL validator, lacks unified per-tool authorization policy engine checking `(agent, org, execution, tool, resource_owner, risk)`, lacks OWASP ASVS 5.0 traceability matrix, and lacks comprehensive attack test dataset. |
| **11** | Software Supply Chain Security | **Missing / Partial** | CI runs Gitleaks only; **missing** Semgrep, Trivy, OSV-Scanner, Syft SBOM generation, Cosign signing, dependency pinning lockfiles (`requirements.lock`/uv lock), and vulnerability severity gates. |
| **12** | CI/CD Pipeline | **Partially Implemented** | Basic `.github/workflows/ci.yml` runs Maven/Pytest/Vite/Gitleaks, **missing** explicit `permissions:` least-privilege block, formatting/lint stage, container BuildKit builds, SBOM/scanning gates, E2E job, staging/manual-production approval workflow, and artifact retention. |
| **13** | Observability Platform | **Partially Implemented** | `spring-boot-starter-opentelemetry`, OTel Collector config, Prometheus scrape config, and 1 Grafana JSON exist, **but** missing structured JSON logging with correlation IDs across Java & Python, missing 5 of 6 required Grafana dashboards, missing Prometheus alert rules, and Langfuse callback is not wired into LangGraph execution config. |
| **14** | Reliability & Resilience | **Partially Implemented** | Python `ReliabilityEngine` has loop/budget/backoff/idempotency guards, **but** Java Control Plane lacks **Resilience4j** circuit breakers & bulkheads, lacks graceful shutdown config, lacks backup/restore scripts & disaster recovery runbook/tests, and lacks SLO measurement reporting. |
| **15 & 18** | Performance & Scalability (`k6`) | **Missing** | Zero `k6` load test scripts, zero concurrent execution/throughput/p95/p99 measurements, no pagination on list APIs, no Redis caching layer. |
| **16** | Enterprise Frontend Experience | **Partially Implemented** | 16 screens compile cleanly with real Control Plane APIs, **but** uses polling instead of live SSE (`/api/v1/executions/{id}/stream`), lacks **RAG Explorer**, **System Health Dashboard**, and **Engineering Evidence Center**, lacks ErrorBoundary, skeleton loaders, pagination, role-based nav/button guards, strict `no-any` cleanup, and has `917 kB` monolithic JS bundle (no route code-splitting). |
| **17** | Complete Testing & QA | **Partially Implemented** | 5 Java + 11 Python tests exist; **missing** Vitest + RTL + Playwright frontend tests, cross-tenant negative tests, Kafka/outbox failure tests, sandbox escape tests, and 10 full E2E failure/recovery scenarios. |
| **19** | Documentation & Architecture | **Partially Implemented** | 9 docs + 1 ADR exist; **missing** `system-design.md`, `agent-architecture.md`, `rag-architecture.md`, `sandbox-architecture.md`, `event-driven-architecture.md`, `observability.md`, `deployment.md`, `disaster-recovery.md`, `performance-testing.md`, `testing-strategy.md`, `known-limitations.md`, and 6 additional ADRs. |
| **20** | Engineering Evidence Center | **Missing** | No `evidence_records` table/migration, no Control Plane Evidence API, no explicit 6-state status engine (`PASSED`, `FAILED`, `NOT EXECUTED`, `NOT CONFIGURED`, `UNAVAILABLE`, `NEEDS REVIEW`), no Evidence Center UI, no downloadable evidence bundles. |
| **21** | GitHub & Open-Source Hygiene | **Missing / Partial** | Clean `README.md` exists; **missing** `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/*`, `.github/PULL_REQUEST_TEMPLATE.md`, and pinned lockfiles for Python. |
| **22** | Complete Industry-Grade Demo | **Partially Implemented** | Core flagship Employee API flow passes inside unit test, **but** lacks repeatable scripted runner exercising all 9 failure demonstrations (failing test, vuln detected, prompt injection, provider timeout, unauthorized tool, approval rejection, GitHub API failure, health failure, rollback) and capturing real execution/evidence artifacts. |
