# APEX AI — Testing & Quality Assurance Strategy

## Multi-Layer Verification Pyramid

| Layer | Technology | Target Coverage | Executed Locally |
|---|---|---|---|
| **Backend Unit & Security** | JUnit 5 + AssertJ + Mockito | Crypto/Rotation, Secret Fail-Fast Validator, SSRF, HMAC, RBAC, Resilience4j CircuitBreaker, Tenant Cache | **8 / 8 PASSED** |
| **Backend Integration** | Spring Boot Test + MockMvc + H2 PG-Compat | Full Auth/Argon2id/Lockout/Reuse-Detection, 11-endpoint Negative Cross-Tenant Isolation, Outbox/DLQ/Idempotency, 6-State Evidence Center | **7 / 7 PASSED** |
| **PostgreSQL + Flyway IT** | Testcontainers (`pgvector/pgvector:pg17`) | Real PG17 Flyway `V1`–`V9` + RLS policies | `NOT EXECUTED` locally (requires Docker; CI Linux runner) |
| **AI Execution Plane** | Pytest + pytest-asyncio | 9-Agent LangGraph, SQLite Crash-Restart Resume, 100Q RAG, Complexity Router, Kafka Worker Dedup/DLQ, Secret Validator, Unified Tool Auth | **23 / 23 PASSED** |
| **Sandbox Security Suite** | Pytest + FastAPI TestClient | HMAC Auth + All 8 Container Escape & Resource/Build-Script Attack Vectors | **10 / 10 PASSED** |
| **AI Evaluation Regression Gate** | Deterministic Evaluation Harness | 110 Security/PI + 100 Hybrid RAG + 20 Routing = **230 cases** | **230 / 230 PASSED (`0` regressions)** |
| **Frontend Unit & Build** | `tsc --noEmit` + Node Test Runner + Vite | RBAC Guards, Envelope Unwrapping, 6 Evidence States, Zero `any`, Lazy Code Split | **3 / 3 PASSED + Clean Build** |
| **Frontend E2E & Load** | Playwright + `k6` + Live FastAPI Load Script | 5 Playwright E2E specs, 2 `k6` scripts, 700-req ASGI live load test | ASGI **700/700 (0% err)**; Browser/k6 require live stack |
| **Flagship + 9 Failure Demos** | `scripts/run_flagship_and_failure_demo.py` | End-to-end happy path + 9 attack/failure blocks | **10 / 10 VERIFIED** |
