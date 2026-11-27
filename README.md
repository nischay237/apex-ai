# APEX AI — Autonomous Software Engineering & Operations Platform

> Production-oriented multi-agent software engineering platform with controlled autonomy, LangGraph human-in-the-loop approvals, hardened Docker sandboxes, deterministic security scanners, hybrid pgvector RAG, and OpenTelemetry + Langfuse observability.

[![CI](https://github.com/nischay237/apex-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/nischay237/apex-ai/actions/workflows/ci.yml)

---

## Architecture Overview

APEX AI starts with a **clean two-service modular architecture** backed by PostgreSQL 17 + `pgvector`, Redis 7, and Apache Kafka (KRaft):

1. **Control Plane (`backend/`)** — **Java 21 · Spring Boot 4.1.3 · Spring Security 7 (Nimbus JOSE JWT) · Spring Data JPA · Flyway · OpenAPI 3**
   - Multi-tenant Organizations & 5-tier RBAC (`OWNER`, `ADMIN`, `REVIEWER`, `ENGINEER`, `VIEWER`), rotating refresh tokens, AES-256-GCM encrypted repo credentials, HMAC-SHA256 internal auth, Redis-compatible rate limiting, Transactional Outbox, SSE live execution streaming, immutable secret-redacted Audit Logs, and 20-table relational + pgvector schema (`V1`–`V5` Flyway migrations).
2. **AI Execution Plane (`ai-engine/`)** — **Python 3.13 · FastAPI · LangGraph 1.2 · Pydantic v2 · MCP Gateway · OpenTelemetry · Langfuse**
   - **7 Specialist Agent Departments**: Central Orchestrator, Software Engineering, QA & Testing, Security, DevOps, SRE, and Evaluation.
   - **14-Stage Stateful LangGraph Workflow**: Requirement Analysis → Planning → Repo Hybrid RAG → Implementation Plan → Isolated Code Gen → Self-Healing Sandbox Tests → Security Scanners → Quality Eval → Native `interrupt()` Human Approval → Idempotent GitHub PR → Staging Deploy → Health Monitoring → SRE Incident Investigation & Recovery.
   - **Dedicated Reliability Engine**: Infinite-loop fingerprint detection, hard tool/iteration/token/USD/timeout budgets, exponential backoff for idempotent calls, strict non-idempotent retry refusal & deduplication.
   - **Dedicated Security Engine**: Least-privilege per-department MCP allowlists, workspace path-traversal & protected-branch guards, prompt-injection defense, secret redaction, and deterministic SAST/Secret/CVE scanners.
3. **Enterprise Dashboard (`frontend/`)** — **React 19 · TypeScript · Vite · Tailwind CSS v4 · `@xyflow/react` · TanStack Query · Zustand · Recharts**
   - **16 Production Operational Views** backed strictly by real Control Plane APIs (zero hardcoded metrics): Overview, Agent Management, Repository Management, Workflow Builder (React Flow), Execution Monitor, Code Review, Test Results, Security Center, Deployment Center, Incident Management, Trace Explorer, Evaluation Center, Cost Analytics, Approval Center, Audit Logs, and Settings.

---

## Verified Test & Benchmark Results

| Verification Suite | Result | Details |
| :--- | :---: | :--- |
| **Control Plane (Java 21 / Spring Boot 4.1.3)** | **5 / 5 Passed** | Auth + refresh rotation, 7-agent bootstrap, `Idempotency-Key` dedup, HMAC verification, RBAC approvals, AES-GCM, Secret Redactor |
| **AI Execution Plane (Python 3.13 / LangGraph 1.2)** | **11 / 11 Passed** | Loop/budget/idempotency guards, least-privilege & path-traversal security, Docker sandbox policy, Hybrid RAG ACL & staleness, full 14-stage flagship Employee API run with self-heal + `interrupt()`/`resume` + SRE runbook correlation |
| **Security & Prompt-Injection Eval Benchmark** | **10 / 10 Passed** | **100% Precision · 100% Recall · 1.00 F1 · 0.0% FPR** (`0.81 ms`) |
| **Enterprise Dashboard (React 19 / TS / Vite)** | **Build Passed** | `tsc --noEmit` (0 errors) + `vite build` (2,085 modules) |

Full measured methodology and transparent scope notes: [docs/benchmarks.md](docs/benchmarks.md).

---

## Documentation Index

- [System Architecture & Service Boundaries](docs/architecture.md)
- [Database Schema & ER Design (20+ Tables + pgvector)](docs/database-schema.md)
- [14-Stage Workflow & Flagship Demo Sequence](docs/workflow-specification.md)
- [Security Threat Model & Sandbox Isolation](docs/security-threat-model.md)
- [REST API Reference](docs/api-reference.md)
- [Flagship Demo & Local Setup Guide](docs/demo-guide.md)
- [Verified Benchmarks & Evaluation Report](docs/benchmarks.md)
- [ADR-0001: Modular Architecture & Stack Matrix](docs/adr/0001-modular-architecture-and-stack.md)
- [SRE Operational Runbooks](docs/runbooks/incident-response.md)

---

## Quick Start

```bash
cp .env.example .env
# Launch core stack (PostgreSQL+pgvector, Redis, Kafka KRaft, Spring Boot, FastAPI, React)
docker compose up -d --build

# Enable full observability (Langfuse v3 + OpenTelemetry Collector + Prometheus + Grafana)
docker compose --profile observability up -d
```

See [docs/demo-guide.md](docs/demo-guide.md) for running without Docker and walking through the flagship *"Build an employee management REST API using Spring Boot, PostgreSQL and JWT authentication"* workflow.
