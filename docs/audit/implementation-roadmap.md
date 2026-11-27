# APEX AI — Enterprise Transformation Implementation Roadmap (Phases 0–22)

This roadmap orders work strictly by **security risk (P0 first)** and **architectural dependency**, preserving all existing working modules while eliminating every gap identified in Phase 0.

---

## Execution Order & Dependency Graph

```mermaid
flowchart TD
    P0["Phase 0: Forensic Audit & Baseline (DONE)"]
    P1["Phase 1: Enterprise Backend\n(DTOs, ApiResponse Envelope, Pagination, Correlation ID)"]
    P2["Phase 2: Enterprise Auth & Multi-Tenancy\n(Argon2id, Reuse Detection, Lockout, RLS, Cross-Tenant Tests)"]
    P3["Phase 3: Secret Management\n(Fail-Fast Startup, Key Rotation, Credential Audit)"]
    P4["Phase 4: Dedicated Sandbox Orchestrator\n(Remove docker.sock, Policy Engine, Escape Tests)"]
    P5["Phase 5: Distributed Event Architecture\n(Transactional Outbox Relay, Kafka Consumer, DLQ, Recovery)"]
    P6["Phase 6: 8-Agent LangGraph + Durable Checkpoints\n(Add Architect & Independent Reviewer Agents)"]
    P7["Phase 7: Hybrid RAG + 100-Q Benchmark\n(pgvector/SQLite Store, Reranker, Recall/MRR/nDCG)"]
    P8["Phase 8: Multi-Model Gateway & Cost Routing\n(Complexity Routing, OpenAI/Anthropic/Gemini/Ollama)"]
    P9["Phase 9: AI Eval Platform (100+ Security Cases)"]
    P10["Phase 10: Layered AI Security & OWASP ASVS 5.0"]
    P11["Phase 11-12: Supply Chain & Hardened CI/CD\n(Semgrep, Trivy, OSV, Syft SBOM, Cosign, BuildKit)"]
    P13["Phase 13-14: Observability & Resilience4j\n(6 Grafana Dashboards, Alerts, Circuit Breakers, SLOs)"]
    P16["Phase 16 & 20: Enterprise Frontend + Evidence Center\n(Live SSE, RAG Explorer, Health, Evidence UI, Zero Any)"]
    P17["Phase 17-18: Full Testing & Performance\n(Vitest, Playwright E2E, k6 Real Load Benchmarks)"]
    P19["Phase 19, 21 & 22: Full Docs, OSS Hygiene & 9-Failure Flagship Demo"]

    P0 --> P1 --> P2 --> P3 --> P4
    P4 --> P5 --> P6 --> P7 --> P8 --> P9 --> P10
    P10 --> P11 --> P13 --> P16 --> P17 --> P19
```

---

## Prioritized Milestone Waves

### Wave 1 — Critical Security & Enterprise Control Plane Foundations (Phases 1–4) [P0/P1]
1. **Phase 1 — Enterprise Backend Engineering**: Standard `ApiResponse<T>` envelope with `traceId`, Correlation-ID MDC filter, DTO-only controller contracts (zero entity exposure), `Pageable` pagination/sorting, Bean Validation, configurable timeouts, updated OpenAPI 3 docs.
2. **Phase 2 — Enterprise Auth & Multi-Tenancy**: `Argon2id` password hashing (delegating encoder), refresh-token family reuse detection & revocation, login rate limit + account lockout, `DEVELOPER` role alignment (backward-compatible), Flyway `V6` adding `organization_id` to verification/task tables + PostgreSQL RLS policies, negative cross-tenant isolation & RBAC integration tests.
3. **Phase 3 — Production Secret Management**: Remove insecure fallback secrets from base `application.yml`, `docker-compose.yml`, and `ai-engine/app/core/config.py`; fail-fast `SecretStartupValidator`; key-versioned AES-256-GCM rotation; SSRF URL validation; credential access audit events; `docs/secrets-management.md` & `docs/credential-rotation.md`.
4. **Phase 4 — Secure Execution Sandbox**: Remove `/var/run/docker.sock` from `ai-engine`; build dedicated `sandbox-orchestrator/` service with HMAC job API, seccomp profile, command allowlist, optional gVisor/rootless support, workspace/disk/artifact limits, and release-blocking escape-resistance test suite.

### Wave 2 — Distributed Reliability & Advanced AI Core (Phases 5–10) [P1]
5. **Phase 5 — Distributed Event-Driven Architecture**: Transactional Outbox relay publisher (`KafkaTemplate` + `SKIP LOCKED`), schema-versioned event envelopes, durable `processed_events` idempotency, retry + `apex.dlq`, AI Engine Kafka worker + cancellation/timeout/restart recovery tests.
6. **Phase 6 — 8-Agent Multi-Agent Orchestration**: Separate **Central Planner**, **System Architect**, **Software Engineer**, **QA**, **Security**, **Independent Reviewer** (cannot be bypassed; SWE cannot self-approve), **DevOps**, and **SRE**; durable SQLite/Postgres LangGraph checkpointer surviving worker restarts.
7. **Phase 7 — Advanced Hybrid RAG Engine**: Live pgvector + PostgreSQL `tsvector` store + local persistent fallback, cross-encoder/BM25 reranking, incremental commit indexing, embedding version tracking, **100-question RAG evaluation dataset** with real Recall@K, Precision@K, MRR, nDCG measurements.
8. **Phase 8 — Multi-Model Gateway & Cost Optimization**: Complexity classifier routing across OpenAI, Anthropic, Google Gemini, Ollama, and deterministic offline adapter; provider fallback + org/execution budget enforcement.
9. **Phase 9 — AI Evaluation Framework**: Expand security/injection dataset to **>= 100 diverse cases** + codegen/routing/self-heal datasets + DeepEval-compatible harness + historical regression storage.
10. **Phase 10 — AI Security & Threat Defense**: Unified tool authorization policy `(agent, org, execution, tool, owner, risk)`, indirect repo prompt-injection defense, SSRF/SQLi/CMDi/path-traversal attack suite, OWASP ASVS 5.0 verification baseline.

### Wave 3 — Supply Chain, CI/CD, Observability & Resilience (Phases 11–14) [P1/P2]
11. **Phase 11 & 12 — Supply Chain & CI/CD**: Least-privilege GitHub Actions workflow with formatting/lint, unit/integration/E2E tests, Gitleaks, Semgrep, Trivy FS/container scans, OSV-Scanner, Syft SBOM, Cosign release signing, BuildKit caching, staging & manual production approval jobs.
12. **Phase 13 & 14 — Observability & Resilience4j**: Structured JSON logging with correlation IDs, Langfuse callback wiring into LangGraph, 6 Grafana dashboards + Prometheus alert rules, Resilience4j circuit breakers & bulkheads on Control Plane, graceful shutdown, backup/restore & DR procedures, SLO definitions.

### Wave 4 — Enterprise Frontend, Evidence Center, QA, Load Perf, Docs & Flagship Demo (Phases 15–22) [P1/P2]
13. **Phase 20 — Engineering Evidence Center**: `evidence_records` table + API + 6-state honest status model (`PASSED`, `FAILED`, `NOT EXECUTED`, `NOT CONFIGURED`, `UNAVAILABLE`, `NEEDS REVIEW`) + downloadable reports + Evidence Center UI.
14. **Phase 16 — Enterprise Frontend Upgrade**: Wire real live SSE execution stream, add **RAG Explorer**, **System Health Dashboard**, and **Evidence Center**, add `ErrorBoundary`, skeletons, pagination, RBAC UI guards, `React.lazy` splitting, strict zero-`any` TypeScript.
15. **Phase 17 & 18 — Complete QA & Real Load Testing**: Vitest + RTL frontend tests, Playwright E2E scenarios, reproducible `k6` load tests run against live local services with real measured p50/p95/p99/RPS reports.
16. **Phase 19, 21 & 22 — Enterprise Documentation, OSS Polish & Complete Flagship Demo**: All 17 architecture/ops docs, 7 ADRs, 11 Mermaid diagrams, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `CODE_OF_CONDUCT.md`, GitHub issue/PR templates, and repeatable end-to-end demo script covering the happy path + all 9 failure demonstrations with real captured reports.

---

## Local Environment Constraints (Transparently Recorded)
- **Available Locally**: `JDK 21.0.12.1`, `Maven 3.9.9` (`.m2-cache`), `Python 3.13.6`, `Node v24.5.0`, `npm`, `Git 2.55.0`, `WSL`.
- **Unavailable Locally**: **Docker Desktop** is not installed on this Windows machine (and `k6` binary is not preinstalled yet). Therefore:
  - Containerized Testcontainers (`pgvector/pgvector:pg17`), live Docker Compose stacks, and live Docker container escape tests are fully authored and configured for Docker/GitHub Actions CI, and clearly marked `NOT EXECUTED (DOCKER UNAVAILABLE LOCALLY)` until Docker Desktop is enabled on the host.
  - Every non-Docker test suite (Java JUnit 5 + MockMvc + H2 PostgreSQL-compat, Python Pytest + durable SQLite LangGraph + 100-case Security & 100-Q RAG benchmarks, Sandbox Orchestrator HTTP/policy suite, Vitest + Playwright + live local HTTP load testing) will be **genuinely executed and verified** after every phase!
