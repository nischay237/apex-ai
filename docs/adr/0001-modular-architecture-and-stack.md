# ADR-0001: Modular Two-Service Architecture & Verified Stack Matrix

- **Status**: Proposed (Pending Phase 0 Review)
- **Date**: 2026-11-27

## Context

APEX AI requires enterprise-grade transactional integrity (multi-tenant RBAC, approvals, audit logs, billing/cost ledgers) alongside rapidly evolving stateful AI agent orchestration (LangGraph, Pydantic AI, MCP, LlamaIndex, DeepEval, Langfuse) and isolated Docker execution.

## Decision

1. **Adopt a Modular Two-Service Architecture**:
   - **Control Plane (`backend/`)**: Java 21 + Spring Boot 4.1.x modular monolith (clean internal packages: `auth`, `organization`, `project`, `repository`, `agent`, `workflow`, `approval`, `security`, `deployment`, `incident`, `analytics`, `audit`).
   - **AI Execution Plane (`ai-engine/`)**: Python 3.13 + FastAPI + LangGraph 1.2.x + Pydantic AI 2.x.
   - **Dashboard (`frontend/`)**: React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui + `@xyflow/react`.

2. **Verified Compatibility & Package Matrix (Checked Nov 2026)**:

| Layer | Component | Verified Target Version | Critical Compatibility Notes |
| :--- | :--- | :--- | :--- |
| **Backend** | Java | `21` (JDK `21.0.12.1` verified locally) | Maven Wrapper (`mvnw` / `mvnw.cmd`) bundled because global `mvn` is not required on PATH |
| **Backend** | Spring Boot | `4.1.3` (`spring-boot-starter-parent`) | Built on Spring Framework 7, Jakarta EE 11, Jackson 3, Hibernate 7 |
| **Backend** | Database Migrations | `spring-boot-starter-flyway` | **Spring Boot 4 requirement**: bare `flyway-core` no longer auto-configures migrations; starter is mandatory |
| **Backend** | JWT & Security | `spring-boot-starter-security` + `spring-boot-starter-oauth2-resource-server` (Nimbus JOSE) | Avoids JJWT vs Jackson 3 serialization clashes in Spring Boot 4 |
| **Backend** | OpenAPI Docs | `springdoc-openapi-starter-webmvc-ui:3.2.1` | Springdoc v2 crashes under Spring Boot 4 / Jackson 3; v3.x is mandatory |
| **Backend** | Telemetry | `spring-boot-starter-opentelemetry` | First-party Spring Boot 4 starter replaces community OTel starter |
| **AI Engine** | Python | `3.13.6` (verified locally) | Pydantic AI requires `>=3.11`; full compatibility confirmed for 3.13 |
| **AI Engine** | Orchestration & Agents | `langgraph>=1.2`, `langgraph-checkpoint-postgres`, `pydantic-ai>=2.0`, `fastapi`, `pydantic>=2.10` | Unified on Pydantic v2 across LangGraph, Pydantic AI, FastAPI, and MCP |
| **AI Engine** | Tools, RAG, Eval, Tracing | `mcp`, `llama-index-core`, `llama-index-vector-stores-postgres`, `deepeval>=4.0`, `langfuse>=4.7` | Langfuse v4.7+ required for OTel-native LangGraph `interrupt()` trace continuity |
| **Frontend** | Core UI & Canvas | `react@19`, `vite`, `tailwindcss@4`, `@tailwindcss/vite`, `shadcn/ui`, `@xyflow/react`, `@tanstack/react-query`, `zustand` | `@import "@xyflow/react/style.css"` MUST be placed after `@import "tailwindcss"` in `index.css` |
| **Infra** | Data & Messaging | `pgvector/pgvector:pg17`, `redis:7-alpine`, `apache/kafka-native:3.8.0` (KRaft) | Zero ZooKeeper; KRaft simplifies both Docker Compose and Testcontainers |
| **Infra** | Observability | `langfuse/langfuse:v3`, `otel/opentelemetry-collector-contrib`, `grafana/grafana` | Opt-in Docker Compose profile (`--profile observability`) keeps base dev footprint light |

## Key Engineering Trade-Offs

1. **Two modular services vs. 8+ per-agent microservices**:
   - *Choice*: Keep all 7 specialist agents inside the Python AI Engine behind a single LangGraph runtime and clean internal module boundaries.
   - *Trade-off*: Independently scaling a single agent department requires extracting a worker pool later, *but* we eliminate network serialization overhead on every agent handoff, simplify distributed debugging, and achieve a working end-to-end system far faster.
2. **PostgreSQL + pgvector vs. Dedicated Vector DB (Pinecone/Qdrant/Milvus)**:
   - *Choice*: `pgvector` HNSW + PostgreSQL `tsvector` inside the primary PostgreSQL 17 cluster.
   - *Trade-off*: Slightly lower extreme-scale vector throughput (>100M vectors), *but* gives transactional tenant ACL filtering (`organization_id`, `repository_id`), single-database backup/recovery, hybrid keyword+semantic search in one query, and lower operational complexity.
3. **Nimbus JOSE (`spring-boot-starter-oauth2-resource-server`) vs. JJWT**:
   - *Choice*: Native Spring Security 7 Nimbus JOSE JWT encoder/decoder.
   - *Trade-off*: Slightly more explicit key-config boilerplate up front, *but* guaranteed compatibility with Spring Boot 4 / Jackson 3 and native OAuth2/JWKS migration path.
4. **Docker Compose profiles for Observability**:
   - *Choice*: Core profile (`postgres`, `redis`, `kafka`) vs. `--profile observability` (`langfuse`, `clickhouse`, `minio`, `otel-collector`, `prometheus`, `grafana`).
   - *Trade-off*: Local developers on 8–16 GB RAM machines can develop core workflows fast without spinning up ClickHouse + MinIO until testing full telemetry.
5. **Local Docker Host Prerequisite**:
   - Local inspection confirmed `JDK 21.0.12.1`, `Python 3.13.6`, `Node 24.5.0`, `Git 2.55.0`, and `WSL` are installed, while **Docker Desktop is not currently installed on Windows**. Docker Desktop (with WSL2 backend) is required before executing `docker compose up`, Testcontainers integration suites, and Phase 5 isolated Docker sandboxes.
