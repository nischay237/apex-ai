# Architecture Decisions (ADRs 0001–0008)

This document summarizes the key engineering trade-offs recorded in `docs/adr/`.

| ADR | Decision | Trade-Off & Rationale |
| :--- | :--- | :--- |
| [ADR-0001](adr/0001-modular-architecture-and-stack.md) | **Java 21 Control Plane + Python 3.13 AI Engine** | Keeps strict ACID persistence, Spring Security, RBAC, and Flyway migrations in Java while using native LangGraph, Python AST, and ML tooling in Python over HMAC-signed boundaries. |
| [ADR-0002](adr/0002-argon2id-multitenancy-rls.md) | **Argon2id + Refresh Reuse Revocation + PostgreSQL RLS** | Defense-in-depth multi-tenancy: explicit `organization_id` predicates in JPA queries reinforced by database-level Row-Level Security (`V7`). |
| [ADR-0003](adr/0003-zero-trust-sandbox-orchestrator.md) | **Separate Sandbox Orchestrator (Zero `docker.sock` in AI Engine)** | Eliminates container-escape-to-root risk inside the LLM plane by forcing all execution through a separate HMAC-authenticated boundary enforcing `--network=none`, `--cap-drop=ALL`, `--read-only`, and UID `10001`. |
| [ADR-0004](adr/0004-transactional-outbox-kafka-dlq.md) | **Transactional Outbox + Exponential Backoff + Admin DLQ Replay** | Guarantees at-least-once delivery without dual-write race conditions; transient failures park in `dead_letter_events` (`V8`) for idempotent operator replay. |
| [ADR-0005](adr/0005-nine-agent-separation-of-duties-and-checkpointer.md) | **9 Specialist Agents + Independent Reviewer + Durable SQLite Checkpointer** | Prevents self-approved code (`reviewer != author`), preserves suspended `interrupt()` workflows across abrupt process restarts, and caps runaway loops. |
| [ADR-0006](adr/0006-hybrid-rag-bm25-reranker.md) | **Hybrid RAG (Code Tokenizer + Vector + BM25 + RRF + Reranker)** | Captures both exact symbol identifiers (`Argon2PasswordEncoder`) and conceptual queries (`Recall@1=94.0%`, `Recall@5=100.0%`, `MRR=0.970`, 0 cross-tenant leaks). |
| [ADR-0007](adr/0007-engineering-evidence-center-six-state-honesty.md) | **6-State Engineering Evidence Center** | Explicitly separates `PASSED`, `FAILED`, `NEEDS_REVIEW`, `NOT_EXECUTED`, `NOT_CONFIGURED`, and `UNAVAILABLE` so unexecuted Docker/external checks are never misreported as green. |
| **ADR-0008** *(New)* | **Deterministic AST Repository Intelligence Graph** | Uses Python `ast` and deterministic Java/TypeScript structural extractors to compute verified incoming/outgoing dependencies, impacted files, related tests, and affected APIs — explicitly flagging unsupported files instead of guessing relationships. |
