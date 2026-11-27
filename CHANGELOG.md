# Changelog

All notable changes to **APEX AI** are documented in this file.

## [2.0.0] — Enterprise Transformation Release (Phases 0–22)
### Added
- **Phase 0**: Forensic repository audit (`docs/audit/` — 5 baseline & gap analysis reports).
- **Phase 1**: Standardized `ApiResponse<T>` envelope, `PageResponse<T>` pagination, 22 strict DTOs (zero entity leakage), `CorrelationIdFilter` + structured JSON logging, `/api/v1/health/ready`, optimistic locking (`V6`).
- **Phase 2**: `Argon2PasswordEncoder` (Argon2id + legacy BCrypt compatibility), refresh-token family reuse detection & family revocation, 5-attempt persistent account lockout, `DEVELOPER` + `@PreAuthorize` RBAC, `TenantContext`, direct `organization_id` tenant scoping, PostgreSQL RLS (`V7`), negative cross-tenant isolation & auth security suites.
- **Phase 3**: Removed all hardcoded production fallback secrets from `application.yml`, `docker-compose.yml`, and `ai-engine/app/core/config.py`; added fail-fast `SecretStartupValidator` (Java & Python), versioned AES-256-GCM key rotation (`POST /api/v1/repositories/credentials/rotate`), and `SsrfUrlValidator`.
- **Phase 4**: Eliminated `/var/run/docker.sock` from `ai-engine`; created dedicated zero-trust `sandbox-orchestrator` service with custom default-deny seccomp profile, resource caps, build-script inspection, and 10-test 8-vector attack suite.
- **Phase 5**: Transactional Outbox Relay (`OutboxRelayService`) with exponential backoff, DLQ persistence (`V8`) & admin replay API, `processed_events` idempotent deduplication, and AI Engine `KafkaWorkflowWorker` with SQLite restart deduplication.
- **Phases 6–8**: Added `ArchitectAgent` and `IndependentReviewerAgent` (separation of duties), `DurableSqliteCheckpointer` (verified crash-restart workflow recovery), upgraded `HybridRagEngine` (BM25 + Vector + Reranker + SQLite persistence + incremental indexing + 100-question benchmark), and upgraded `ModelProviderRouter` (complexity classifier across OpenAI/Anthropic/Gemini/Ollama + budget guard).
- **Phases 9–10**: Expanded security & prompt-injection benchmark to **110 cases** (`230` total evaluation cases across Security, RAG, and Routing), added unified `ToolPermissionEnforcer`, indirect repository prompt injection scanning, and OWASP ASVS 5.0 verification matrix.
- **Phases 11–14**: Hardened `.github/workflows/ci.yml` (least-privilege permissions, Gitleaks, Semgrep, Trivy, OSV, Syft CycloneDX SBOM, Cosign, manual prod gate), pinned `ai-engine/requirements.lock`, added 6 Grafana dashboards, Prometheus SLO alerts, Resilience4j `CircuitBreaker` + `Bulkhead`, graceful shutdown, PostgreSQL backup/restore scripts & DR runbook.
- **Phases 16 & 20**: Engineering Evidence Center (`V9`, 6 honest verification states, downloadable JSON Evidence Pack) and upgraded 19-module lazy-split React 19 dashboard with live authenticated SSE streaming, RAG Explorer, System Health & DLQ console, `ErrorBoundary`, `RbacGuard`, and zero `any` types.
- **Phases 17–19, 21–22**: Frontend unit tests + Playwright E2E specs, `k6` load scripts + live concurrent HTTP load test report, 7 ADRs, OSS governance files, and repeatable 10-scenario Flagship + 9-Failure-Mode demo script.
