# ADR-0004: Transactional Outbox Relay, Event Deduplication & Dead-Letter Queue

- **Status**: Accepted & Implemented (Phase 5)
- **Context**: Direct fire-and-forget HTTP/Kafka calls risk lost commands or duplicate billing/token side effects under broker outages or worker restarts.
- **Decision**:
  1. Persist versioned `EventEnvelope` (`schemaVersion="1.0"`) commands atomically inside `outbox_events` within the same JPA transaction as `workflow_executions`.
  2. Relay via `OutboxRelayService` with exponential backoff (`2^retry` seconds) and automatic dead-lettering into `dead_letter_events` + `apex.dlq` after 3 failed attempts, plus admin replay API (`POST /api/v1/operations/dlq/{id}/replay`).
  3. Deduplicate incoming internal events via `processed_events(event_id)` in PostgreSQL and `DurableEventDeduplicator` (SQLite) in the AI Engine Kafka worker.
- **Consequences**: Verified by `DistributedOutboxIntegrationTest` and `test_distributed_worker.py`.
