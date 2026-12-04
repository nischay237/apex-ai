# APEX AI — Architecture Overview

APEX AI separates governance/persistence, stateful AI reasoning, and untrusted code execution into three explicit trust boundaries backed by an enterprise dark-first React 19 UI.

## High-Level System Architecture

```mermaid
flowchart LR
    UI["React 19 + TypeScript UI<br/>React Router · TanStack Query · React Flow"]
    CP["Java 21 + Spring Boot 4.1 Control Plane<br/>Argon2id · RBAC · RLS · Outbox · Resilience4j"]
    AI["Python 3.13 + FastAPI + LangGraph 1.2<br/>9 Agents · Hybrid RAG · AST Repo Graph · Security Engine"]
    SB["Dedicated Sandbox Orchestrator<br/>Zero docker.sock in AI Engine · seccomp · --network=none"]
    PG[("PostgreSQL + pgvector<br/>Flyway V1–V9 · RLS · Outbox/DLQ")]
    RD[("Redis 7<br/>Tenant Cache")]
    KF[("Apache Kafka KRaft<br/>Async Event Relay")]
    OBS["OpenTelemetry + Prometheus + Grafana + Langfuse"]

    UI -->|JWT Bearer + SSE| CP
    CP -->|JPA / HikariCP| PG
    CP --> RD
    CP -->|Outbox Relay| KF
    CP -->|HMAC-SHA256 + Resilience4j| AI
    AI -->|Separate HMAC Secret| SB
    AI --> OBS
    CP --> OBS
```

## Service Boundaries

| Boundary | Stack | Responsibility |
| :--- | :--- | :--- |
| **Frontend** (`frontend/`) | React 19, TypeScript, Vite 6, Tailwind v4, React Router, Radix UI, React Flow, Recharts | 21-route dark-first SaaS console, 18-node Workflow Builder, AST Repository Intelligence Graph, live SSE Execution Monitor, 6-state Evidence Center |
| **Control Plane** (`backend/`) | Java 21, Spring Boot 4.1.3, Spring Security 7, Flyway, Resilience4j | Multi-tenant identity (Argon2id + rotating refresh families), 6-role RBAC, PostgreSQL RLS, SSRF guard, AES-256-GCM key rotation, Transactional Outbox + DLQ replay, Audit ledger |
| **AI Execution Engine** (`ai-engine/`) | Python 3.13, FastAPI, LangGraph 1.2, Pydantic | 9 specialist agents, durable SQLite WAL checkpoints, Hybrid RAG (Vector + BM25 + RRF + Reranker), AST Repo Intelligence Graph, deterministic security scanners, complexity model router |
| **Sandbox Orchestrator** (`sandbox-orchestrator/`) | Python 3.13, FastAPI, Hardened Docker CLI | Physically isolated container runner enforcing UID `10001`, `--cap-drop=ALL`, `--read-only`, `--network=none`, seccomp, cgroup ceilings, and build-script policy scanning |

## End-to-End Engineering Workflow

```mermaid
flowchart TD
    A["User Request / Issue"] --> B["Requirement Analysis & Orchestrator Planning"]
    B --> C["Hybrid RAG + AST Code Impact Graph"]
    C --> D["Architecture Spec & Isolated Code Generation"]
    D --> E["Independent Reviewer (reviewer != author)"]
    E --> F["Isolated Sandbox Tests (Bounded Self-Heal)"]
    F --> G["Deterministic SAST, Secret, CVE & Prompt Guard"]
    G --> H["Quality Evaluation & 6-State Evidence Pack"]
    H --> I{"LangGraph interrupt()<br/>RBAC Human Approval"}
    I -->|Approved| J["Idempotent GitHub PR (main protected)"]
    J --> K["Approval-Gated Staging Deployment"]
    K --> L["Health Monitoring & SRE Incident Investigation"]
    I -->|Rejected| M["Halted + Immutable Audit Record"]
```

## Detailed References
- [System Design](system-design.md)
- [Agent Architecture](agent-architecture.md)
- [RAG Architecture](rag-architecture.md)
- [Event-Driven Architecture](event-driven-architecture.md)
- [Sandbox Architecture](sandbox-architecture.md)
- [Database Schema](database-schema.md)
- [Architecture Decisions](architecture-decisions.md)
