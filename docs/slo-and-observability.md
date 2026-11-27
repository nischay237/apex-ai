# APEX AI — Service Level Objectives (SLOs) & Observability

## 1. Production SLO Targets
| Service | SLI | Target SLO | Alert Threshold |
|---|---|---|---|
| Control Plane API | Availability (`status < 500`) | `99.9%` monthly | `> 1%` 5xx over 5m |
| Control Plane API | Read/Write Latency (`p95`) | `< 250 ms` | `> 500 ms` over 5m |
| AI Engine Execution | Checkpoint Resume Success | `>= 99.5%` | Any DLQ depth `> 0` |
| Hybrid RAG Search | Uncached Retrieval Latency (`p95`) | `< 100 ms` | `> 250 ms` over 5m |
| Security & Eval Gate | Regression Gate Pass Rate | `100%` | Any CI F1 `< 0.96` or FPR `> 2%` |

## 2. Telemetry Stack
- **Distributed Tracing**: OpenTelemetry (`spring-boot-starter-opentelemetry` + FastAPI OTel instrumentation) + `X-Trace-Id` / `correlationId` propagation across HTTP headers, SLF4J structured JSON logs, and Kafka envelopes.
- **LLM Observability**: Langfuse v3 trace/cost/token tracking (`LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`) with sensitive data masking enabled by default.
- **Metrics & Alerting**: Micrometer Prometheus (`/actuator/prometheus`), FastAPI Prometheus (`/metrics`), alert rules in [alerts.yml](../infra/observability/prometheus/alerts.yml), and 6 curated Grafana dashboards in [infra/observability/grafana/dashboards/](../infra/observability/grafana/dashboards/).
