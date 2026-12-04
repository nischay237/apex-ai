# APEX AI — Autonomous Software Engineering & Operations Platform

[![CI/CD & Supply Chain](https://github.com/nischay237/apex-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/nischay237/apex-ai/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

APEX AI is a production-oriented autonomous software engineering and operations platform. It combines a multi-tenant **Java 21 / Spring Boot 4.1.3 Control Plane**, a stateful **Python 3.13 / LangGraph 1.2 AI Execution Engine**, a physically isolated **Sandbox Orchestrator**, and a dark-first **React 19 / TypeScript Enterprise Console**.

It is engineered around **controlled autonomy**: deterministic scanners verify code before LLM judgment, untrusted code never touches the application host or Docker socket, and consequential pull requests, staging deployments, and recovery actions pause at durable checkpoints for RBAC-authorized human approval.

---

## Technology Overview

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind v4, React Router, Radix UI, React Flow, Recharts | 21-route dark-first SaaS console, 18-node Workflow Builder, AST Repo Intelligence Graph, Split/Unified CodeDiff, `Ctrl+K` Command Palette |
| **Backend** | Java 21, Spring Boot 4.1.3, Spring Security 7, Flyway, Resilience4j | Multi-tenant Control Plane, Argon2id + refresh-family revocation, 6-role RBAC, PostgreSQL RLS, Outbox/DLQ replay, SSE streaming |
| **AI Orchestration** | LangGraph 1.2, Pydantic | Stateful multi-agent workflows, durable SQLite/Postgres checkpoints, native `interrupt()` human gates |
| **AI Service** | Python 3.13, FastAPI | 9 specialist agents, Hybrid RAG (Vector + BM25 + RRF + Reranker), AST Repository Intelligence Graph, deterministic SAST/secret/prompt-injection scanners |
| **Isolation Boundary** | Dedicated `sandbox-orchestrator/` | Zero `docker.sock` in AI Engine; non-root UID `10001`, `--network=none`, `--cap-drop=ALL`, `--read-only`, custom seccomp |
| **Data & Messaging** | PostgreSQL + pgvector, Redis 7, Apache Kafka KRaft | ACID persistence (Flyway `V1–V12`), semantic retrieval, tenant caching, reliable outbox event delivery |
| **Observability** | OpenTelemetry, Prometheus, Grafana, Langfuse | Distributed trace IDs, 6 Grafana dashboards, SLO alerts, LLM token & cost attribution |
| **Quality Assurance** | JUnit 5, Pytest, Node Test, Playwright, Testcontainers | Automated unit, integration, security, RAG, and end-to-end verification |

---

## Interface Preview

![APEX AI Dark-First Overview Dashboard](docs/screenshots/apex-dashboard-dark.png)

![APEX AI Dark-First Control Plane Workspace](docs/screenshots/apex-dark-console-auth.png)

---

## System Architecture

```mermaid
flowchart LR
    UI["React 19 Enterprise Console<br/>Dark-First · React Flow · SSE"] -->|JWT Bearer| CP["Java 21 Control Plane<br/>RBAC · RLS · Outbox · Resilience4j"]
    CP -->|JPA| PG[("PostgreSQL + pgvector")]
    CP --> RD[("Redis 7")]
    CP -->|Outbox| KF[("Kafka KRaft")]
    CP -->|HMAC-SHA256| AI["Python 3.13 AI Engine<br/>LangGraph · Hybrid RAG · AST Graph"]
    AI -->|Separate HMAC| SB["Sandbox Orchestrator<br/>seccomp · --network=none"]
```

---

## Verified Local Test & Benchmark Results

All counts below were executed directly against this repository (see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [docs/benchmark-methodology.md](docs/benchmark-methodology.md)):

- **Java 21 Control Plane (`./backend/mvnw -f backend/pom.xml -B test`)**: **21 / 21 passed** (Argon2id auth, 11 negative cross-tenant `404` checks, Redis-backed rate limiting + local failover, Outbox/DLQ + Micrometer backlog gauges, Resilience4j, 6-state Evidence API, Phase 1 Incident Intelligence Center + Phases 2–7 Delivery Lifecycle; `PostgresFlywayTestcontainersIT` runs `V1–V12` on real PostgreSQL 17 in CI).
- **Python AI Engine (`pytest ai-engine/tests`)**: **45 / 45 passed** + Ruff lint clean (9-agent separation of duties, line-level independent code review + patches, durable SQLite crash-restart checkpointer, bounded retries & idempotent resume, **Evaluation Engine 2.0 (`278` cases, `PASSED`)** with `1.00 F1 / 0% FPR`, `100% Recall@5 / 0.97 MRR`, `0%` hallucinated citations, `100%` tool policy accuracy, multi-language Java/Python/JS/TS Repo Graph, Phases 2–6 RCA/Impact/Fix/Verification/Safety pipeline).
- **Sandbox Orchestrator (`pytest sandbox-orchestrator/tests`)**: **13 / 13 passed** (`11 / 11` container escape, symlink, secret-extraction, timeout-cleanup & fail-closed seccomp attack vectors verified).
- **Frontend (`tsc --noEmit && npm test && npm run build && npm run test:e2e`)**: **0 TypeScript errors**, **5 / 5 unit tests passed**, **3 / 3 Playwright browser E2E journeys passed** (1 live-API smoke skips cleanly offline), clean route-split production build.
- **Flagship + 9 Failure-Mode Demo (`python scripts/run_flagship_and_failure_demo.py`)**: **10 / 10 deterministic scenarios verified** (including Attempt-1 self-heal, crash-restart checkpoint recovery, and 9 blocked security/governance failure modes).
- **Evaluation Engine 2.0 Reports**: [docs/evaluation/eval-engine-v2-report.md](docs/evaluation/eval-engine-v2-report.md) · [docs/benchmarks.md](docs/benchmarks.md).

> **Honest Local Limitations (`NOT_EXECUTED` / `NOT_CONFIGURED` without Docker or external keys):** PostgreSQL Testcontainers (`PostgresFlywayTestcontainersIT`), live Docker/gVisor container spawning, live `k6` CLI runs, live GitHub PR creation (`GITHUB_TOKEN`), live cluster deployments (`STAGING_CLUSTER_URL` / `PROD_CLUSTER_URL`), and live external LLM API calls require Docker Desktop / `k6` / credentials and are explicitly reported as `NOT_EXECUTED` or `NOT_CONFIGURED` rather than simulated. See [docs/known-limitations.md](docs/known-limitations.md).

---

## Verified End-to-End Demo

APEX AI supports one complete, auditable workflow from repository connection or incident detection through human-approved delivery (`Connect Repository → Analyse → Plan → Generate Code → Independent Review → Tests → Security Scan → Evidence → Human Approval → PR`):

1. **Start APEX AI:**
   - **Full stack (Docker host):** `cp .env.example .env`, populate required secrets, and run `docker compose up --build` (UI at `http://localhost:5173`, API Swagger at `http://localhost:8080/swagger-ui.html`, AI Engine at `http://localhost:8000/health`).
   - **Deterministic local demo (no Docker/API keys required):** run `python scripts/run_flagship_and_failure_demo.py` for the verified 10-scenario end-to-end execution, or start backend (`./backend/mvnw -f backend/pom.xml spring-boot:run`), AI engine (`uvicorn app.main:app --port 8000`), and frontend (`npm --prefix frontend run dev`).
2. **Connect a Repository:** Register/sign in at `/`, create a project under **Projects**, and connect a Git repository under **Repositories** (or load sample incidents via **Incident Intelligence Center → Load Sample Incidents** for local demo mode).
3. **Execute a Workflow:** Trigger a task in **Workflows / Executions** (or run **2. Diagnose → 3. Impact → 4. Fix** inside the Incident Delivery Command Center).
4. **Inspect Generated Changes:** Review the unified before/after patch diff, per-file rationale, and AST blast-radius impact in **Code Review** or the **Fix** tab.
5. **View Test & Security Results:** Inspect bounded test verification attempts, Test Integrity Guard status, deterministic SAST/secret findings, SQL migration safety warnings, and the 6-state **Evidence Center** (`/evidence`).
6. **Approve or Reject the Workflow:** A `REVIEWER` or `ADMIN` explicitly approves or rejects the paused `interrupt()` / release gate in **Approvals** or the **Release** tab (self-approval and unapproved execution are blocked with HTTP `403`).
7. **Create a Pull Request / Release (Credential-Gated):**
   - **With `GITHUB_TOKEN` & `STAGING_CLUSTER_URL` configured:** Opens an idempotent feature-branch PR (direct push to `main` is blocked) and dispatches staging rollout with rollback guardrails.
   - **Without external credentials:** Runs in clearly labelled deterministic demo mode (`LOCAL_GIT_BRANCH`) or reports `NOT_CONFIGURED` — never pretending a live GitHub PR or deployment succeeded.

---

## Quick Start

### 1. Configure Environment
```bash
cp .env.example .env
# Populate JWT_SECRET, INTERNAL_SERVICE_SECRET, SANDBOX_ORCHESTRATOR_SECRET, and CREDENTIAL_ENCRYPTION_KEY
```

### 2. Full Stack via Docker Compose
```bash
docker compose up --build
```
- Frontend Console: `http://localhost:5173`
- Control Plane API & Swagger: `http://localhost:8080/swagger-ui.html`
- AI Execution Engine Health: `http://localhost:8000/health`

### 3. Run Local Verification Suites Independently
```bash
# Java Control Plane (via included Maven Wrapper)
./backend/mvnw -f backend/pom.xml test

# Python AI Engine (including AST Repo Graph & 278-case Eval Gate)
pytest ai-engine/tests -v

# Isolated Sandbox Orchestrator Security Suite
pytest sandbox-orchestrator/tests -v

# React 19 Enterprise Frontend
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build
```

---

## Documentation Index

- **Architecture & Decisions**: [docs/architecture.md](docs/architecture.md) · [docs/architecture-decisions.md](docs/architecture-decisions.md) · [docs/system-design.md](docs/system-design.md) · [docs/agent-architecture.md](docs/agent-architecture.md) · [docs/rag-architecture.md](docs/rag-architecture.md) · [docs/event-driven-architecture.md](docs/event-driven-architecture.md)
- **Engineering & Security**: [docs/security-model.md](docs/security-model.md) · [docs/failure-recovery.md](docs/failure-recovery.md) · [docs/engineering-challenges.md](docs/engineering-challenges.md) · [docs/development-journey.md](docs/development-journey.md) · [docs/design-system.md](docs/design-system.md)
- **Benchmarks, Testing & Ops**: [docs/benchmark-methodology.md](docs/benchmark-methodology.md) · [docs/testing-strategy.md](docs/testing-strategy.md) · [docs/deployment.md](docs/deployment.md) · [docs/disaster-recovery-runbook.md](docs/disaster-recovery-runbook.md) · [docs/known-limitations.md](docs/known-limitations.md)
- **Status & Governance**: [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) · [ROADMAP.md](ROADMAP.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md) · [LICENSE](LICENSE)
