# APEX AI — Disaster Recovery & High Availability Runbook

## 1. Recovery Objectives
| Tier | Component | Target RPO | Target RTO | Strategy |
|---|---|---|---|---|
| Tier 0 | PostgreSQL 17 + pgvector | `<= 15 min` (WAL archiving / 15-min CronJob snapshots) | `<= 30 min` | Streaming replica promotion or `restore-postgres.sh` + Flyway schema verification |
| Tier 1 | Spring Boot Control Plane | `0` (stateless) | `<= 2 min` | Rolling restart / multi-replica HPA + graceful shutdown (`20s` drain) |
| Tier 1 | AI Execution Plane (LangGraph) | `0` per completed node | `<= 5 min` | Durable SQLite/PostgreSQL checkpointer resumes paused `interrupt()` threads |
| Tier 1 | Apache Kafka Outbox / DLQ | `<= 5 sec` | `<= 10 min` | Transactional `outbox_events` replays automatically; `POST /api/v1/operations/dlq/{id}/replay` |
| Tier 2 | Sandbox Orchestrator | Ephemeral (zero state) | `<= 1 min` | Stateless replacement on isolated tainted nodes |

## 2. Control Plane Circuit Breaker Degradation Procedure
When the AI Execution Plane becomes unreachable:
1. `AiEngineClient` Resilience4j CircuitBreaker transitions `CLOSED -> OPEN` after 4+ failures with `>= 50%` error rate (`GET /api/v1/health` exposes `resilience.circuitBreakerState = "OPEN"`).
2. The Control Plane continues serving read APIs, authentication, audit logs, approvals, and persisting `workflow_executions` + `outbox_events` cleanly without thread-pool starvation (`Bulkhead maxConcurrentCalls = 16`).
3. Once AI Engine health recovers (`20s` half-open probe), `OutboxRelayService` drains queued commands without duplicate side effects (deduplicated via `processed_events`).

## 3. Database Backup & Verified Restore Drill
```bash
# Backup with SHA-256 checksum
PGHOST=db.internal PGUSER=apex ./infra/scripts/backup-postgres.sh

# Restore into staging verification instance
PGHOST=staging-db.internal PGUSER=apex ./infra/scripts/restore-postgres.sh ./backups/apex_ai_<timestamp>.dump
```
*Note*: Live restore drills must be executed monthly against a staging PostgreSQL instance and logged in the Evidence Center.
