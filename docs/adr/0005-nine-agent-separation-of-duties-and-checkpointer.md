# ADR-0005: 9-Department Separation of Duties & Durable SQLite/PostgreSQL LangGraph Checkpointing

- **Status**: Accepted & Implemented (Phase 6)
- **Context**: Allowing the Software Engineering agent to self-approve generated code or storing LangGraph state solely in volatile RAM violates enterprise auditability and crash resilience.
- **Decision**:
  1. Add dedicated `ArchitectAgent` (pre-coding ADR & boundary approval) and `IndependentReviewerAgent` (enforcing `reviewer_agent_code != author_agent_code` before Human Approval).
  2. Introduce `DurableSqliteCheckpointer` (SQLite WAL disk snapshots) so LangGraph `interrupt()` workflows survive full process crashes and resume cleanly in a fresh worker process (with PostgreSQL checkpointer path available when `DATABASE_URL` is configured).
- **Consequences**: Verified via `test_phase6_9_department_workflow_and_sqlite_crash_restart_recovery` and `test_phase6_independent_reviewer_blocks_self_approval`.
