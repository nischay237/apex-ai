# Development Journey

APEX AI evolved incrementally from a prototype multi-agent control plane into a verified, multi-boundary enterprise software engineering platform. Every milestone below reflects actual committed engineering work (no fictional timelines).

## Progression by Milestone
1. **Forensic Baseline Audit (`docs/audit/`)** — Inspected every service, schema, secret fallback, and security boundary before modifying code.
2. **Backend Contract & Tenant Integrity** — Introduced strict `ApiResponse<T>` envelopes, `PageResponse<T>` pagination, 22 DTOs, `X-Trace-Id` correlation, Argon2id hashing, refresh-token family reuse revocation, 6-role RBAC, and PostgreSQL Row-Level Security (`V7`).
3. **Secrets & Zero-Socket Isolation** — Removed all hardcoded fallbacks, added fail-fast startup validators, versioned AES-256-GCM key rotation, SSRF guards, and physically extracted `sandbox-orchestrator/` so `/var/run/docker.sock` never exists inside `ai-engine`.
4. **Durable Orchestration & Intelligence** — Added `ArchitectAgent` and non-author `IndependentReviewerAgent`, SQLite WAL crash-restart checkpoints, Hybrid RAG (`100% Recall@5`), and the AST Repository Intelligence & Change-Impact Graph.
5. **Deterministic Security, Eval & Resilience** — Built the 230-case automated evaluation gate (`1.00 F1 / 0% FPR`), Transactional Outbox + Admin DLQ replay (`V8`), Resilience4j CircuitBreaker + Bulkhead, Redis/local tenant cache, and 6-state Engineering Evidence Center (`V9`).
6. **Dark-First Enterprise UI** — Replaced generic dark cards with a cohesive Linear/Vercel-inspired design system (`#090B10` / `#11151D` / `#7C8CFF` + Light mode toggle), React Router, Radix accessible dialogs, 18-node Workflow Builder, AST Repo Graph UI, Split/Unified CodeDiff, and `Ctrl+K` Command Palette.
