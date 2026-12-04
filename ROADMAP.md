# APEX AI — Roadmap

## Completed Milestones
- **M1 · Foundation & Architecture** — Multi-tenant Java 21 / Spring Boot 4.1.3 Control Plane, Flyway `V1–V12`, Argon2id auth, 6-role RBAC, PostgreSQL RLS, fail-fast secret validation, AES-256-GCM key rotation, SSRF guard.
- **M2 · Repository Intelligence & Agent Orchestration** — 9 specialist agents with non-author Independent Reviewer, durable SQLite WAL checkpointer, Hybrid RAG (`100% Recall@5`), and AST Repository Intelligence & Change-Impact Graph.
- **M3 · Autonomous Engineering & Sandbox Isolation** — Dedicated Sandbox Orchestrator with zero `docker.sock` in `ai-engine`, seccomp profile, 11/11 escape vectors blocked (`13/13` pytest), bounded QA self-healing, and native `interrupt()` approvals.
- **M4 · Quality, Security & Reliability** — Evaluation Engine 2.0 (`278-case` automated regression gate, `1.00 F1 / 0% FPR`), Transactional Outbox + Kafka DLQ replay, Resilience4j CircuitBreaker + Bulkhead, and 6-state Engineering Evidence Center.
- **M5 · Observability, Deployment & Operations** — OpenTelemetry + Prometheus + 6 Grafana dashboards + SLO alerts + Langfuse LangGraph callbacks + K8s HPA & zero-trust NetworkPolicies + DR runbook + Node 24 CI & pinned Compose images.
- **M6 · Enterprise UI & Production Hardening** — Dark-first React 19 UI with React Router, Radix accessible dialogs, 18-node Workflow Builder, AST Repo Intelligence Graph UI, Split/Unified CodeDiff, and `Ctrl+K` Command Palette.
- **M7 · Autonomous Software Delivery & Reliability Lifecycle (Phases 1–8)** — Incident Intelligence Center (`V11` timeline + RLS + sample demo incidents), evidence-based AI RCA, AST Change Impact Simulator, Safe Fix Generator, Automated Verification with Test Integrity Guard, Performance & SQL Migration Safety Analyzer, Approval-Based Release & Recovery (`NOT_CONFIGURED` honesty), and `IncidentDeliveryWorkbench` Command Center (`V12`).

## Planned Next Milestones
- **M8 · Extended Language AST Coverage** — Add tree-sitter parsers for Go, Rust, C#, and Kotlin in `RepositoryGraphAnalyzer`.
- **M9 · Multi-Region Active-Active Control Plane** — Read-replica routing, regional Kafka mirror verification, and automated chaos drills in CI.
- **M10 · Live GitHub App Installation Flow** — Fine-grained per-repository GitHub App short-lived installation tokens replacing PAT rotation.
