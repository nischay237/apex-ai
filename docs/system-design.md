# APEX AI — End-to-End System Design

## 1. High-Level Four-Service Architecture

```mermaid
flowchart TB
    UI["Enterprise Dashboard<br/>React 19 + TypeScript + Vite<br/>19 Modules · Live SSE · RBAC"]
    CP["Control Plane<br/>Java 21 + Spring Boot 4.1.3<br/>Argon2id · Nimbus JWT · Resilience4j · Outbox"]
    AI["AI Execution Plane<br/>Python 3.13 + FastAPI + LangGraph 1.2<br/>9 Specialist Agents · Hybrid RAG · Router"]
    SBX["Isolated Sandbox Orchestrator<br/>Zero-Trust Policy Engine · Seccomp · gVisor/Docker<br/>(Only component allowed container spawn)"]

    PG[("PostgreSQL 17 + pgvector<br/>Flyway V1–V9 · RLS Policies")]
    RD[("Redis 7<br/>Tenant Cache · Rate Limits")]
    KF[("Apache Kafka KRaft<br/>Workflow Commands · DLQ")]
    OBS["Observability<br/>OTel · Prometheus · 6 Grafana Dashboards · Langfuse"]

    UI -->|HTTPS + JWT + SSE| CP
    CP --> PG
    CP --> RD
    CP -->|Outbox Relay + Backoff/DLQ| KF
    CP -->|HMAC-SHA256 + Resilience4j CB| AI
    AI -->|HMAC-SHA256 Separate Secret| SBX
    AI -->|HMAC-SHA256 Signed Events| CP
    KF --> AI
    CP -.-> OBS
    AI -.-> OBS
```

## 2. Core Trust Boundaries
1. **Browser -> Control Plane**: Stateless JWT Bearer tokens (15-min TTL) + rotating family-tracked refresh tokens, per-route rate limiting (`429`), strict DTO serialization (`ApiResponse<T>`), `X-Trace-Id` propagation.
2. **Control Plane -> Data Tier**: Direct `organization_id` scoping on every query + PostgreSQL Row-Level Security (`V7`, `V9`) + AES-256-GCM versioned credential encryption at rest (`v1:<base64>`).
3. **Control Plane <-> AI Engine**: HMAC-SHA256 (`APEX_INTERNAL_SERVICE_SECRET`) with 5-minute anti-replay timestamp window, Resilience4j `CircuitBreaker` + `Bulkhead`, and `processed_events(event_id)` idempotency.
4. **AI Engine -> Sandbox Orchestrator**: Separate HMAC secret (`SANDBOX_ORCHESTRATOR_SECRET`); AI Engine holds zero Docker socket access (`SEC-001` eliminated).
