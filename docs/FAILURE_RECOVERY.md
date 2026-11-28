# Failure Recovery & Durability

## Failure Modes Handled Deterministically
- **AI Engine Crash / Process Restart**: `DurableSqliteCheckpointer` persists LangGraph state snapshots in SQLite WAL mode; suspended `HUMAN_APPROVAL` threads resume cleanly after restart (`test_phase6_9_department_workflow_and_sqlite_crash_restart_recovery`).
- **Control Plane ↔ AI Engine Outages**: Resilience4j `CircuitBreaker` + `Bulkhead` prevent thread exhaustion and surface degraded state cleanly on `/api/v1/health` (`ResilienceClientUnitTest`).
- **Event Broker / Transient Downstream Failures**: `OutboxRelayService` persists events atomically with business state, retries with exponential backoff, parks exhausted events in `dead_letter_events` (`V8`), and supports RBAC-guarded Admin DLQ replay (`DistributedOutboxIntegrationTest`).
- **Duplicate Retries**: `Idempotency-Key` deduplication on `POST /api/v1/executions` and `processed_events` deduplication in `ai-engine/app/events/kafka_worker.py` prevent duplicate PRs or deployments.
- **Runaway Agent Loops & Cost Overruns**: Hard iteration caps, token budgets, USD ceilings, and execution cancellation (`POST /api/v1/executions/{id}/cancel`) halt execution deterministically.

See also: [disaster-recovery-runbook.md](disaster-recovery-runbook.md), [evaluation/flagship-demo-execution-report.json](evaluation/flagship-demo-execution-report.json).
