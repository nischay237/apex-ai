# APEX AI — Implementation Status

*Last verified locally on 2026-11-28 against actual builds and executed test suites.*

## Capability Matrix

| Capability | Status | Verification Evidence |
| :--- | :--- | :--- |
| Java 21 + Spring Boot 4.1 Control Plane (Argon2id, 6-role RBAC, RLS, Flyway V1–V9) | **Implemented** | `mvn test` — **16 / 16** JUnit 5 passed |
| Transactional Outbox + Exponential Backoff + Admin DLQ Replay | **Implemented** | `DistributedOutboxIntegrationTest` + `test_distributed_worker.py` |
| Python 3.13 + LangGraph 1.2 AI Engine (9 Agents, Separation of Duties, SQLite WAL Checkpointer) | **Implemented** | `pytest ai-engine/tests` — **25 / 25** passed |
| Hybrid RAG (Code Tokenizer + Vector + BM25 + RRF + Reranker) | **Implemented** | 100-Q benchmark (`Recall@1=94%`, `Recall@5=100%`, `MRR=0.970`, 0 leaks) |
| AST Repository Intelligence & Change-Impact Graph (`Python AST` + `Java` + `TS/JS`) | **Implemented** | `test_repo_intelligence_graph.py` + `GET /api/v1/repositories/{id}/graph` |
| Isolated Sandbox Orchestrator (Zero `docker.sock` in AI Engine, seccomp, `--network=none`) | **Implemented** | `pytest sandbox-orchestrator/tests` — **10 / 10** passed (8/8 vectors blocked) |
| Security & Prompt-Injection Engine + 230-Case AI Regression Gate | **Implemented** | 110 security cases (`1.00 F1`, `0.0% FPR`), 100 RAG, 20 Router |
| Dark-First Enterprise Frontend (21 Routes, React Router, Radix UI, 18-Node Workflow Builder, CodeDiff, Repo Graph) | **Implemented** | `tsc --noEmit` (0 errors), `npm test` (**5 / 5**), `vite build` clean |
| 6-State Engineering Evidence Center & JSON Evidence Pack Export | **Implemented** | `EvidenceCenterIntegrationTest` + `/evidence` UI |
| PostgreSQL Testcontainers, Live Docker/gVisor Container Spawning, Live `k6` CLI | **Implemented (CI / Docker host required)** | Marked `NOT_EXECUTED` locally where Docker Desktop / `k6` CLI are unavailable |
| Live GitHub PR Opening & Live LLM Calls (OpenAI / Anthropic / Gemini) | **Experimental / Credential-Gated** | Requires `GITHUB_TOKEN` and provider API keys; deterministic local offline mode verified |
| Go / Rust / C# AST Extractors for Repository Intelligence Graph | **Planned** | Currently reported explicitly in `unsupported_files` with `indexing_status=PARTIAL` |
