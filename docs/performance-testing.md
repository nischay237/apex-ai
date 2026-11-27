# APEX AI — Performance & Load Testing Report

## 1. Reproducible Load Scripts
- **k6 Control Plane Script**: [perf/k6/control-plane-load.js](../perf/k6/control-plane-load.js) (15 -> 50 VU ramp, SLO thresholds: `p95 < 250ms`, `p99 < 500ms`, error rate `< 1%`).
- **k6 AI Execution Plane Script**: [perf/k6/ai-engine-load.js](../perf/k6/ai-engine-load.js) (10 -> 25 VU ramp across `/health` and HMAC-signed `/api/v1/security/scan`).
- **Local Python Concurrent Benchmark Runner**: [perf/run_live_load_test.py](../perf/run_live_load_test.py) (700 live concurrent ASGI requests across 4 endpoints).

## 2. Actual Measured Local Concurrent Benchmark Results
Executed via `python perf/run_live_load_test.py` on Windows 11 host (Python 3.13.6, FastAPI ASGI transport, 0 external network dependencies):

| Endpoint | Requests | Concurrency | Wall Time | Throughput (RPS) | p50 Latency | p95 Latency | p99 Latency | Error Rate |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `GET /health` | 250 | 25 | 1.678 s | **149.0 req/s** | 6.20 ms | 8.65 ms | 11.23 ms | **0.0%** |
| `POST /api/v1/security/scan` (HMAC) | 200 | 20 | 0.075 s | **2,656.1 req/s** | 0.32 ms | 0.66 ms | 0.92 ms | **0.0%** |
| `POST /api/v1/rag/search` (HMAC) | 200 | 20 | 0.070 s | **2,845.0 req/s** | 0.29 ms | 0.68 ms | 0.99 ms | **0.0%** |
| `GET /api/v1/evaluations/benchmark` (110 cases) | 50 | 10 | 0.233 s | **214.4 req/s** | 39.92 ms | 67.76 ms | 75.10 ms | **0.0%** |

## 3. Environment Scope & Honesty Note
- `k6` CLI binary is not installed on this local Windows host; therefore k6 full-stack tests against Dockerized PostgreSQL/Kafka are `NOT_EXECUTED` locally and must be executed against a live staging environment via:
  ```bash
  k6 run perf/k6/control-plane-load.js
  k6 run perf/k6/ai-engine-load.js
  ```
- ASGI in-process measurements reflect FastAPI routing, HMAC verification, Pydantic validation, security scanning, and Hybrid RAG execution overhead without TCP/PostgreSQL network hops.
