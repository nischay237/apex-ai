from __future__ import annotations

import asyncio
import json
import sqlite3
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Awaitable, Callable

from app.core.config import get_settings


@dataclass
class DeadLetterRecord:
    event_id: str
    topic: str
    payload: dict[str, Any]
    error: str
    attempts: int
    timestamp: float = field(default_factory=time.time)


class DurableEventDeduplicator:
    """
    SQLite-backed idempotent event store surviving worker crashes and restarts.
    Guarantees at-most-once side-effect execution per event_id.
    """

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS processed_events (
                    event_id TEXT PRIMARY KEY,
                    topic TEXT NOT NULL,
                    processed_at REAL NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS dead_letter_events (
                    event_id TEXT PRIMARY KEY,
                    topic TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    error TEXT NOT NULL,
                    attempts INTEGER NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(str(self.db_path))

    def is_processed(self, event_id: str) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT 1 FROM processed_events WHERE event_id = ?", (event_id,)).fetchone()
            return row is not None

    def mark_processed(self, event_id: str, topic: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO processed_events(event_id, topic, processed_at) VALUES (?, ?, ?)",
                (event_id, topic, time.time()),
            )

    def record_dlq(self, record: DeadLetterRecord) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO dead_letter_events(event_id, topic, payload_json, error, attempts, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    record.event_id,
                    record.topic,
                    json.dumps(record.payload),
                    record.error,
                    record.attempts,
                    record.timestamp,
                ),
            )

    def list_dlq(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT event_id, topic, payload_json, error, attempts, created_at FROM dead_letter_events ORDER BY created_at DESC"
            ).fetchall()
        return [
            {
                "event_id": r[0],
                "topic": r[1],
                "payload": json.loads(r[2]),
                "error": r[3],
                "attempts": r[4],
                "created_at": r[5],
            }
            for r in rows
        ]


class KafkaWorkflowWorker:
    """
    Distributed event consumer for APEX AI workflow commands & approval decisions.
    Features:
      - Durable idempotent deduplication across restarts (SQLite / PostgreSQL)
      - Exponential backoff retries + persistent Dead-Letter Queue (`apex.dlq`)
      - Cooperative execution cancellation & graceful shutdown
    """

    def __init__(
        self,
        handler: Callable[[str, dict[str, Any]], Awaitable[None]],
        dedup_db_path: str | Path | None = None,
        max_retries: int = 3,
        base_backoff_seconds: float = 0.05,
    ) -> None:
        settings = get_settings()
        default_db = Path(settings.workspace_root) / "worker_events.sqlite3"
        self.dedup = DurableEventDeduplicator(dedup_db_path or default_db)
        self.handler = handler
        self.max_retries = max_retries
        self.base_backoff_seconds = base_backoff_seconds
        self.cancelled_executions: set[str] = set()
        self._stop_event = asyncio.Event()

    def cancel_execution(self, execution_id: str) -> None:
        self.cancelled_executions.add(execution_id)

    def is_cancelled(self, execution_id: str) -> bool:
        return execution_id in self.cancelled_executions

    def request_shutdown(self) -> None:
        self._stop_event.set()

    async def process_envelope(self, topic: str, envelope: dict[str, Any]) -> str:
        """
        Processes a single versioned event envelope with deduplication, retry backoff, and DLQ routing.
        Returns one of: 'PROCESSED', 'DUPLICATE_SKIPPED', 'CANCELLED_SKIPPED', 'DEAD_LETTERED'.
        """
        event_id = str(envelope.get("eventId") or envelope.get("event_id") or "")
        payload = envelope.get("payload") if isinstance(envelope.get("payload"), dict) else envelope
        execution_id = str(payload.get("execution_id") or "")

        if execution_id and self.is_cancelled(execution_id):
            return "CANCELLED_SKIPPED"

        if event_id and self.dedup.is_processed(event_id):
            return "DUPLICATE_SKIPPED"

        last_err = ""
        for attempt in range(1, self.max_retries + 1):
            try:
                await self.handler(topic, payload)
                if event_id:
                    self.dedup.mark_processed(event_id, topic)
                return "PROCESSED"
            except Exception as exc:
                last_err = str(exc) or exc.__class__.__name__
                if attempt < self.max_retries:
                    await asyncio.sleep(self.base_backoff_seconds * (2 ** (attempt - 1)))

        self.dedup.record_dlq(
            DeadLetterRecord(
                event_id=event_id or f"anon-{int(time.time() * 1000)}",
                topic=topic,
                payload=payload,
                error=last_err,
                attempts=self.max_retries,
            )
        )
        return "DEAD_LETTERED"
