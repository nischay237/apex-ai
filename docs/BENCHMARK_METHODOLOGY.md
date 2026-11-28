# Benchmark Methodology

All reported numbers in APEX AI come directly from runnable scripts and test suites checked into this repository.

## Suites & Reproduction Commands

| Benchmark | Dataset / Scope | Command | Measured Result |
| :--- | :--- | :--- | :--- |
| **Security & Prompt-Injection Eval** | 110 labeled code/prompt cases (`benchmark_cases.json`) | `pytest ai-engine/tests/test_security_and_eval_phase9_10.py` | `F1 = 1.00`, `Precision = 100%`, `Recall = 100%`, `FPR = 0.0%` |
| **Hybrid RAG Retrieval Eval** | 100 multi-tenant code queries | `pytest ai-engine/tests/test_agents_rag_routing.py` | `Recall@1 = 94.0%`, `Recall@5 = 100.0%`, `MRR = 0.9700`, `nDCG@5 = 0.9779`, `0` tenant/stale leaks |
| **230-Case Regression Gate** | 110 Security + 100 RAG + 20 Model Routing | `pytest ai-engine/tests/test_security_and_eval_phase9_10.py` | `passed_regression_gate = true` |
| **Sandbox Escape Matrix** | 8 container/policy attack vectors + HMAC check | `pytest sandbox-orchestrator/tests` | `10 / 10` passed (`8 / 8` attack vectors blocked) |
| **Live FastAPI Concurrency Load** | 700 concurrent HTTP requests across health, RAG, security | `python perf/run_live_load_test.py` | `700 / 700` succeeded (`0%` error rate, RAG `2,845 RPS`) |
| **Flagship & 9 Failure-Mode Demo** | 10 end-to-end verification scenarios | `python scripts/run_flagship_and_failure_demo.py` | `10 / 10` verified |

## Unexecuted Local Benchmarks
- `perf/k6/*.js` and PostgreSQL Testcontainers require `k6` CLI and Docker Desktop; on hosts without them they are explicitly classified as `NOT_EXECUTED`.
