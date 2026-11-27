# APEX AI — Verified Engineering Benchmarks & Test Summary

All metrics below are **real, actually executed results** captured directly from test and benchmark commands in this repository (zero fabricated numbers).

## 1. Automated Verification Suites

| Suite | Command | Result |
|---|---|---|
| Control Plane (Java 21 + Spring Boot 4) | `cd backend && mvn -B test` | **15 / 15 PASSED** (Auth/Argon2id/Lockout/RBAC, Cross-Tenant Isolation, Outbox/DLQ, Evidence Center, Resilience4j, Crypto/SSRF/Secrets) |
| AI Execution Plane (Python 3.13 + LangGraph) | `cd ai-engine && pytest -v` | **23 / 23 PASSED** (9-Agent Orchestration, SQLite Crash-Restart Recovery, 100Q RAG, Complexity Router, Kafka Worker, 110-Case Security Eval, Unified Tool Auth) |
| Sandbox Orchestrator (8-Vector Escape Suite) | `pytest sandbox-orchestrator/tests/test_sandbox_security.py -v` | **10 / 10 PASSED** (HMAC Auth + all 8 Container Escape & Policy Attack Vectors) |
| Frontend Unit Tests & Production Build | `cd frontend && npm run typecheck && npm test && npm run build` | **3 / 3 Unit Tests PASSED**, 0 TypeScript errors, 0 `any` types, clean code-split Vite build (0 chunks > 500 kB) |
| Flagship Happy-Path + 9 Failure Demos | `python scripts/run_flagship_and_failure_demo.py` | **10 / 10 Scenarios VERIFIED** ([flagship-demo-execution-report.json](evaluation/flagship-demo-execution-report.json)) |
| PostgreSQL Testcontainers / Docker Runtime | `PostgresFlywayTestcontainersIT` / Live Docker Sandbox / `k6` full-stack | **`NOT EXECUTED` locally** (Docker daemon and `k6` CLI are not installed on this Windows host; configured for Linux CI runners) |

## 2. AI & Retrieval Evaluation Benchmarks (`230` Total Cases)
- **Security & Prompt Injection (110 cases)**: `Precision = 1.0000`, `Recall = 1.0000`, `F1 = 1.0000`, `FPR = 0.00%`, `3.40 ms` ([full report](evaluation/security-and-eval-benchmark-report.md))
- **Hybrid RAG Retrieval (100 questions)**: `Recall@1 = 94.0%`, `Recall@3 = 100.0%`, `Recall@5 = 100.0%`, `MRR = 0.9700`, `nDCG@5 = 0.9779`, `p50 = 0.40 ms`, `p95 = 0.682 ms`, `0` cross-tenant leaks, `0` stale-commit leaks ([full report](evaluation/rag-benchmark-report.md))
- **Multi-Model Complexity Routing (20 tasks)**: `20 / 20` (`100.0%`)

## 3. Live Concurrent FastAPI HTTP Load Test (`700` Requests)
See full breakdown in [performance-testing.md](performance-testing.md):
- `POST /api/v1/rag/search (HMAC)`: `2,845.0 RPS`, `p95 = 0.68 ms`, `0.0%` errors
- `POST /api/v1/security/scan (HMAC)`: `2,656.1 RPS`, `p95 = 0.66 ms`, `0.0%` errors
- `GET /api/v1/evaluations/benchmark`: `214.4 RPS`, `p95 = 67.76 ms`, `0.0%` errors
