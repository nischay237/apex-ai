import pytest

from app.events.kafka_worker import KafkaWorkflowWorker


@pytest.mark.asyncio
async def test_worker_deduplicates_events_across_restart(tmp_path):
    db_file = tmp_path / "worker_dedup.sqlite3"
    handled: list[dict] = []

    async def handler(topic: str, payload: dict) -> None:
        handled.append({"topic": topic, "payload": payload})

    worker1 = KafkaWorkflowWorker(handler=handler, dedup_db_path=db_file)
    envelope = {
        "schemaVersion": "1.0",
        "eventId": "evt-restart-001",
        "payload": {"execution_id": "exec-1", "action": "START"},
    }
    assert await worker1.process_envelope("apex.workflow.commands", envelope) == "PROCESSED"
    assert len(handled) == 1

    # Simulate worker crash & fresh process restart sharing the durable SQLite store
    worker2 = KafkaWorkflowWorker(handler=handler, dedup_db_path=db_file)
    assert await worker2.process_envelope("apex.workflow.commands", envelope) == "DUPLICATE_SKIPPED"
    assert len(handled) == 1


@pytest.mark.asyncio
async def test_worker_retries_and_routes_poison_event_to_dlq(tmp_path):
    db_file = tmp_path / "worker_dlq.sqlite3"
    attempts = 0

    async def failing_handler(topic: str, payload: dict) -> None:
        nonlocal attempts
        attempts += 1
        raise RuntimeError("Downstream provider unreachable")

    worker = KafkaWorkflowWorker(
        handler=failing_handler,
        dedup_db_path=db_file,
        max_retries=3,
        base_backoff_seconds=0.005,
    )
    res = await worker.process_envelope(
        "apex.workflow.commands",
        {"eventId": "evt-poison-99", "payload": {"execution_id": "exec-99"}},
    )
    assert res == "DEAD_LETTERED"
    assert attempts == 3
    dlq_items = worker.dedup.list_dlq()
    assert len(dlq_items) == 1
    assert dlq_items[0]["event_id"] == "evt-poison-99"
    assert dlq_items[0]["attempts"] == 3


@pytest.mark.asyncio
async def test_worker_respects_execution_cancellation(tmp_path):
    db_file = tmp_path / "worker_cancel.sqlite3"
    called = False

    async def handler(topic: str, payload: dict) -> None:
        nonlocal called
        called = True

    worker = KafkaWorkflowWorker(handler=handler, dedup_db_path=db_file)
    worker.cancel_execution("exec-cancelled-7")
    res = await worker.process_envelope(
        "apex.workflow.commands",
        {"eventId": "evt-cancel-7", "payload": {"execution_id": "exec-cancelled-7"}},
    )
    assert res == "CANCELLED_SKIPPED"
    assert called is False
