# APEX AI — Autonomous Software Engineering & Operations Platform

> Enterprise-grade multi-agent software engineering & operations platform built with controlled autonomy, 9 specialist agent departments, durable LangGraph human-in-the-loop checkpoints, zero-trust isolated sandbox orchestration, transactional outbox + Kafka DLQ, hybrid BM25+vector RAG, 230-case AI evaluation regression gates, and an honest 6-state Engineering Evidence Center.

[![CI](https://github.com/nischay237/apex-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/nischay237/apex-ai/actions/workflows/ci.yml)

---

## Architecture Overview

APEX AI uses a **four-component zero-trust architecture** backed by PostgreSQL 17 + `pgvector`, Redis 7, and Apache Kafka (KRaft):

1. **Control Plane (`backend/`)** — **Java 21 · Spring Boot 4.1.3 · Spring Security 7 (Argon2id + Nimbus JOSE JWT) · Resilience4j · Flyway (`V1`–`V9`) · OpenAPI 3**
   - Standardized `ApiResponse<T>` envelope, `PageResponse<T>` pagination, 22 strict DTOs, `X-Trace-Id` correlation propagation, structured JSON MDC logging, and HikariCP connection pool tuning.
   - 6-tier RBAC (`OWNER`, `ADMIN`, `REVIEWER`, `DEVELOPER`, `ENGINEER`, `VIEWER`), refresh-token family reuse detection & family revocation, 5-attempt persistent account lockout, `TenantContext` + direct `organization_id` tenant scoping + PostgreSQL Row-Level Security (`V7`, `V9`).
   - Fail-fast `SecretStartupValidator`, versioned AES-256-GCM credential rotation, `SsrfUrlValidator`, Resilience4j `CircuitBreaker` + `Bulkhead`, Redis/local tenant cache, Transactional Outbox Relay with exponential backoff + DLQ replay, and 6-state Engineering Evidence Center.
2. **AI Execution Plane (`ai-engine/`)** — **Python 3.13 · FastAPI · LangGraph 1.2 · Pydantic v2 · MCP Gateway · OpenTelemetry · Langfuse**
   - **9 Specialist Agent Departments**: Central Orchestrator, **System Architect**, Software Engineer, QA & Testing, Security, **Independent Reviewer** (enforcing strict separation of duties — SWE cannot self-approve), DevOps, SRE, and Evaluation.
   - **Durable Checkpointing**: `DurableSqliteCheckpointer` (SQLite WAL) + PostgreSQL checkpointer path ensuring paused LangGraph `interrupt()` workflows survive full worker crashes and restarts.
   - **Hybrid RAG Engine**: Code-aware tokenizer + vector cosine + IDF-weighted BM25 + RRF + cross-signal reranker + incremental commit indexing + mandatory tenant ACL isolation.
   - **Complexity-Aware Multi-Model Router**: Classifies tasks (`SIMPLE`, `STANDARD`, `SUMMARIZATION`, `CODE_GENERATION`, `CODE_REVIEW`, `COMPLEX_ARCHITECTURE`) across OpenAI, Anthropic, Google Gemini, Ollama, and honest `local-deterministic` offline synthesis with budget enforcement.
3. **Isolated Sandbox Orchestrator (`sandbox-orchestrator/`)** — **Dedicated Zero-Trust Container Service**
   - Completely eliminates `/var/run/docker.sock` from `ai-engine` (`SEC-001`).
   - Enforces separate HMAC-SHA256 authentication, image/executable allowlists, path-traversal & malicious build-script blocking, `--network=none`, `--cap-drop=ALL`, `--read-only`, non-root `10001:10001`, custom default-deny seccomp profile, resource ceilings, optional gVisor (`runsc`), and guaranteed ephemeral workspace cleanup.
4. **Enterprise Dashboard (`frontend/`)** — **React 19 · TypeScript (zero `any`) · Vite (code-split) · Tailwind CSS v4 · `@xyflow/react` · TanStack Query · Zustand · Recharts**
   - **19 Production Operational Modules** including live authenticated SSE execution streaming, **RAG Explorer**, **System Health & DLQ Console**, **Engineering Evidence Center** (with downloadable JSON Evidence Packs), `ErrorBoundary`, and `RbacGuard`.

---

## Verified Test & Benchmark Results (Actually Executed)

| Verification Suite | Actual Executed Result | Details |
| :--- | :---: | :--- |
| **Control Plane (Java 21 / Spring Boot 4.1.3)** | **16 / 16 Passed** | Auth/Argon2id/Lockout/Reuse-Detection, 11-endpoint Negative Cross-Tenant Isolation, Outbox/DLQ/Idempotency, Evidence Center, Resilience4j CircuitBreaker, Tenant Cache, Crypto Rotation, SSRF, Fail-Fast Secrets |
| **AI Execution Plane (Python 3.13 / LangGraph)** | **23 / 23 Passed** | 9-Agent Orchestration, SQLite Crash-Restart Recovery, 100Q Hybrid RAG, Complexity Router, Kafka Worker Dedup/DLQ, Unified Tool Auth, Secret Validator, 230-Case Regression Gate |
| **Sandbox Orchestrator (8 Attack Vectors)** | **10 / 10 Passed** | HMAC Auth + Host FS, Secret Files, Priv-Esc, Network, Fork Bomb, Path Traversal, Resource Exhaustion, Malicious Build Scripts |
| **AI Evaluation Regression Gate (`230` Cases)** | **`PASSED` (230 / 230)** | Security & PI (110 cases): `F1=1.00, FPR=0.0%` · Hybrid RAG (100Q): `Recall@1=94%, Recall@5=100%, MRR=0.97, 0 leaks` · Routing (20 tasks): `100%` |
| **Enterprise Dashboard (React 19 / TS / Vite)** | **3 / 3 Passed · Clean Build** | `tsc --noEmit` (0 errors, 0 `any`), Node unit tests, split Vite production build (0 chunks > 500 kB) |
| **Flagship Happy Path + 9 Failure Demos** | **10 / 10 Verified** | Reproducible via `python scripts/run_flagship_and_failure_demo.py` |
| **Live Concurrent FastAPI HTTP Load Test** | **700 / 700 (`0%` err)** | RAG Search `2,845 RPS (p95=0.68ms)`, Security Scan `2,656 RPS (p95=0.66ms)` |
| **Docker / Testcontainers / Live `k6`** | **`NOT EXECUTED` locally** | Docker daemon & `k6` CLI unavailable on Windows dev host; configured for Linux CI runners ([known-limitations.md](docs/known-limitations.md)) |

---

## Enterprise Documentation Index

- **Architecture & Design**: [System Design](docs/system-design.md) · [Architecture](docs/architecture.md) · [9-Agent Architecture](docs/agent-architecture.md) · [Hybrid RAG Architecture](docs/rag-architecture.md) · [Event-Driven Architecture](docs/event-driven-architecture.md) · [Database Schema](docs/database-schema.md) · [REST API Reference](docs/api-reference.md)
- **Security & Governance**: [OWASP ASVS 5.0 Matrix](docs/owasp-asvs-5-verification.md) · [Sandbox Architecture](docs/sandbox-architecture.md) · [Secrets Management](docs/secrets-management.md) · [Credential Rotation](docs/credential-rotation.md) · [Threat Model](docs/security-threat-model.md) · [SECURITY.md](SECURITY.md)
- **Reliability, Observability & Benchmarks**: [SLOs & Observability](docs/slo-and-observability.md) · [Disaster Recovery Runbook](docs/disaster-recovery-runbook.md) · [Testing Strategy](docs/testing-strategy.md) · [Performance Testing](docs/performance-testing.md) · [Benchmarks](docs/benchmarks.md) · [Known Limitations](docs/known-limitations.md)
- **ADRs (`docs/adr/`)**: [0001](docs/adr/0001-modular-architecture-and-stack.md) · [0002](docs/adr/0002-argon2id-multitenancy-rls.md) · [0003](docs/adr/0003-zero-trust-sandbox-orchestrator.md) · [0004](docs/adr/0004-transactional-outbox-kafka-dlq.md) · [0005](docs/adr/0005-nine-agent-separation-of-duties-and-checkpointer.md) · [0006](docs/adr/0006-hybrid-rag-bm25-reranker.md) · [0007](docs/adr/0007-engineering-evidence-center-six-state-honesty.md)
- **OSS Governance**: [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
