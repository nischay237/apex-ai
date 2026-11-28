# APEX AI — Roadmap

## Completed Milestones
- **M1 · Foundation & Architecture** — Multi-tenant Java 21 / Spring Boot 4.1 Control Plane, Flyway `V1–V9`, Argon2id auth, 6-role RBAC, PostgreSQL RLS, fail-fast secret validation, AES-256-GCM key rotation, SSRF guard.
- **M2 · Repository Intelligence & Agent Orchestration** — 9 specialist agents with non-author Independent Reviewer, durable SQLite WAL checkpointer, Hybrid RAG (`100% Recall@5`), and AST Repository Intelligence & Change-Impact Graph.
- **M3 · Autonomous Engineering & Sandbox Isolation** — Dedicated Sandbox Orchestrator with zero `docker.sock` in `ai-engine`, seccomp profile, 8/8 escape vectors blocked, bounded QA self-healing, and native `interrupt()` approvals.
- **M4 · Quality, Security & Reliability** — 230-case automated evaluation gate (`1.00 F1 / 0% FPR`), Transactional Outbox + Kafka DLQ replay, Resilience4j CircuitBreaker + Bulkhead, and 6-state Engineering Evidence Center.
- **M5 · Observability, Deployment & Operations** — OpenTelemetry + Prometheus + 6 Grafana dashboards + SLO alerts + Langfuse LangGraph callbacks + K8s HPA & zero-trust NetworkPolicies + DR runbook.
- **M6 · Enterprise UI & Production Hardening** — Dark-first Linear/Vercel-caliber React 19 UI with React Router, Radix accessible dialogs, 18-node Workflow Builder, AST Repo Intelligence Graph UI, Split/Unified CodeDiff, and `Ctrl+K` Command Palette.

## Planned Next Milestones
- **M7 · Extended Language AST Coverage** — Add tree-sitter parsers for Go, Rust, C#, and Kotlin in `RepositoryGraphAnalyzer`.
- **M8 · Multi-Region Active-Active Control Plane** — Read-replica routing, regional Kafka mirror verification, and automated chaos drills in CI.
- **M9 · Live GitHub App Installation Flow** — Fine-grained per-repository GitHub App short-lived installation tokens replacing PAT rotation.
