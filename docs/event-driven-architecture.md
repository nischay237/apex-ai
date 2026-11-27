# APEX AI — Distributed Event-Driven Architecture

## 1. Transactional Outbox, Idempotency & Dead-Letter Queue

```mermaid
sequenceDiagram
    participant CP as Control Plane (Spring Boot)
    participant DB as PostgreSQL (outbox_events / processed_events)
    participant K as Apache Kafka KRaft
    participant W as AI Engine KafkaWorkflowWorker
    participant DLQ as dead_letter_events / apex.dlq

    CP->>DB: TX BEGIN: INSERT workflow_executions + INSERT outbox_events (EventEnvelope v1.0)
    CP->>DB: TX COMMIT
    loop OutboxRelayService (@Scheduled)
        CP->>DB: Poll PENDING due events
        CP->>K: Publish(topic, aggregateKey, envelope)
        alt Publish Succeeds
            CP->>DB: Mark PUBLISHED
        else Publish Fails (retries < 3)
            CP->>DB: Increment retry_count + exponential backoff (2^n sec)
        else Max Retries Reached (3)
            CP->>DB: Mark DEAD_LETTER + INSERT dead_letter_events
            CP->>DLQ: Best-effort publish to apex.dlq
        end
    end
    K->>W: Deliver EventEnvelope
    W->>W: Check SQLite processed_events (survives restart)
    W->>CP: HMAC-signed internal events (with event_id)
    CP->>DB: Check processed_events(event_id) inside TX -> deduplicate
```

## 2. Operator DLQ Controls
- `GET /api/v1/operations/dlq` (`ADMIN+`) inspects failed messages, retry counts, and failure reasons.
- `POST /api/v1/operations/dlq/{id}/replay` (`ADMIN+`, audited) requeues dead-lettered events back into `outbox_events` with `status = PENDING`.
