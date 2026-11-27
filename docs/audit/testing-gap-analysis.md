# APEX AI — Phase 0 Testing, Evaluation & Performance Gap Analysis (P0–P3)

Baseline test execution on 2026-11-27:
- **Backend (JUnit 5)**: `5 / 5` passed (`ApexControlPlaneIntegrationTest`: 1, `SecurityAndCryptoUnitTest`: 4; `PostgresFlywayTestcontainersIT`: skipped without Docker).
- **AI Engine (Pytest)**: `11 / 11` passed (`test_apex_ai_engine.py`).
- **Security Benchmark**: `10 / 10` passed (`1.00 F1`, `0.0% FPR`).
- **Frontend (Vitest / Playwright)**: `0` tests (typecheck + build only).
- **Performance (`k6`)**: `0` load test scripts or measured latency profiles.

---

### TEST-001 [P0 — Critical]: Zero Negative Cross-Tenant Isolation & Authorization Tests
- **Existing behavior**: `ApexControlPlaneIntegrationTest` registers only 1 organization (`OWNER`) and never tests Org A attempting to read/modify Org B's resources or `VIEWER`/`DEVELOPER` attempting `REVIEWER`/`ADMIN` actions.
- **Problem**: Multi-tenant data leaks and broken access control (OWASP API1/API5) are completely untested in CI.
- **Root cause**: Single-tenant happy-path integration test only.
- **Recommended solution**: Add `CrossTenantIsolationIntegrationTest` & `RbacAuthorizationIntegrationTest` proving Org A receives `404` when querying Org B's projects, repos, executions, approvals, tests, security findings, evaluations, deployments, incidents, audit logs, and evidence — and proving `VIEWER`/`DEVELOPER` receive `403` on approval/admin actions.
- **Files affected**: `backend/src/test/java/com/apexai/platform/CrossTenantIsolationIntegrationTest.java`, `RbacAuthorizationIntegrationTest.java`.
- **Verification criteria**: 100% of negative cross-tenant and RBAC privilege-escalation tests execute and pass in Maven CI.

---

### TEST-002 [P0 — Critical]: Missing Sandbox Isolation & Escape-Resistance Security Test Suite
- **Existing behavior**: `test_sandbox_builds_hardened_docker_flags_and_blocks_root_or_host_net` only inspects CLI string construction for 2 negative cases.
- **Problem**: Does not verify command-policy blocking, host filesystem access denial, secret file read attempts, fork-bomb PID capping, memory/timeout kill, malicious build script blocking, or artifact size limit enforcement.
- **Root cause**: No dedicated `sandbox-orchestrator` policy & container test harness yet.
- **Recommended solution**: Build `sandbox-orchestrator/tests/test_sandbox_security.py` testing all 8 required attack classes (host FS access, secret files, privilege escalation, network access, fork bomb, path traversal, resource exhaustion, malicious build scripts) across policy layer + live container execution when Docker is present.
- **Files affected**: `sandbox-orchestrator/tests/test_sandbox_security.py`.
- **Verification criteria**: Release-blocking CI test job executes all isolation policy tests (and container tests on Docker-enabled runners).

---

### TEST-003 [P1 — High]: Undersized Security Dataset (10 vs >=100 Cases) & Missing 100-Question RAG Evaluation Dataset
- **Existing behavior**: `benchmark_cases.json` has 10 cases; RAG retrieval has 1 unit test with 2 files and zero IR metrics (Recall@K, Precision@K, MRR, nDCG).
- **Problem**: 10 cases cannot establish meaningful false-positive / false-negative confidence across diverse languages, obfuscated prompt injections, indirect repo injections, SSRF, SQLi, CMDi, XSS, and clean enterprise code; RAG quality is completely unmeasured.
- **Root cause**: Initial prototype created a minimal smoke benchmark.
- **Recommended solution**: Expand security/injection dataset to **>= 100 labeled diverse cases** (positive attacks + clean enterprise negatives across Java, Python, TypeScript, YAML, Dockerfile, shell, indirect PR/issue prompt injections) and build a **>= 100-question repository RAG dataset** with ground-truth expected relevant files measuring Recall@5, Precision@5, MRR, nDCG@5, and p95 latency.
- **Files affected**: `ai-engine/app/evaluation/datasets/security_eval_100.json`, `rag_eval_100.json`, `agent_routing_eval.json`, `ai-engine/app/evaluation/runner.py`.
- **Verification criteria**: Automated pytest regression suite runs all 100+ security and 100+ RAG cases and writes real timestamped JSON reports consumed by the Evidence Center.

---

### TEST-004 [P1 — High]: Missing Distributed Event/Outbox Failure & Recovery Test Suite
- **Existing behavior**: Zero tests for duplicate Kafka events, Kafka unavailable degradation, consumer crashes, outbox relay restarts, delayed messages, or poison messages routing to DLQ.
- **Problem**: Distributed failure semantics are unverified.
- **Root cause**: Outbox publisher and Kafka consumers were not yet wired.
- **Recommended solution**: Add backend + AI engine integration tests covering all 8 Phase 5 failure scenarios (duplicate event dedup, Kafka broker down -> outbox stays PENDING & recovers on reconnect, poison payload -> `apex.dlq`, execution cancel during run, checkpoint restart recovery).
- **Files affected**: `backend/src/test/java/com/apexai/platform/OutboxAndKafkaResilienceTest.java`, `ai-engine/tests/test_workflow_recovery.py`.
- **Verification criteria**: Every failure scenario passes deterministically without data loss or duplicate PR/deployment side effects.

---

### TEST-005 [P1 — High]: Zero Frontend Unit, Component, or E2E Tests (Vitest + RTL + Playwright)
- **Existing behavior**: `frontend/package.json` has no `vitest`, `@testing-library/react`, or `@playwright/test` dependencies or test files.
- **Problem**: UI regressions, broken API bindings, auth-redirect flaws, role-based visibility bugs, and approval workflows are untested.
- **Root cause**: Only `tsc --noEmit` and `vite build` were configured initially.
- **Recommended solution**: Configure Vitest + React Testing Library for component/API/RBAC tests and Playwright for live browser E2E scenarios (login, dashboard render, workflow launch, live SSE update, approval decision, code review, error state handling).
- **Files affected**: `frontend/package.json`, `frontend/vitest.config.ts`, `frontend/src/**/*.test.tsx`, `frontend/e2e/apex.spec.ts`, `.github/workflows/ci.yml`.
- **Verification criteria**: `npm run test` (Vitest) and `npm run test:e2e` (Playwright) execute in CI and publish machine-readable JUnit/JSON reports.

---

### TEST-006 [P2 — Medium]: Missing Performance & Load Engineering Suite (`k6`)
- **Existing behavior**: Zero load-test scripts or measured latency/throughput baselines.
- **Problem**: Proposed SLO targets (API p95 < 500ms, 50 concurrent executions) have zero empirical measurements.
- **Root cause**: Phase 15 / Phase 18 not started.
- **Recommended solution**: Author reproducible `k6` load test scripts (`perf/k6/api-load.js`, `perf/k6/concurrent-executions.js`) supporting 10 / 50 / 100 VU profiles, run them against a real running local Control Plane + AI Engine instance, and document real measured p50/p95/p99, RPS, error rate, and bottlenecks in `docs/performance-testing.md`.
- **Files affected**: `perf/k6/*.js`, `docs/performance-testing.md`.
- **Verification criteria**: Real measured benchmark output committed with exact environment metadata and date (zero simulated numbers).
