from __future__ import annotations

import pickle
import sqlite3
import threading
import time
from pathlib import Path

from langgraph.checkpoint.memory import MemorySaver


class DurableSqliteCheckpointer(MemorySaver):
    """
    Durable disk-persisted LangGraph checkpointer backed by SQLite WAL storage.
    Survives full worker restarts & crashes so `interrupt()` human-approval workflows
    resume cleanly from the exact checkpointed graph state even in a brand-new process.
    """

    def __init__(self, db_path: str | Path) -> None:
        super().__init__()
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()
        self._load_state()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0)
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        return conn

    def _init_schema(self) -> None:
        conn = self._connect()
        try:
            with conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS langgraph_snapshot (
                        id INTEGER PRIMARY KEY CHECK (id = 1),
                        payload BLOB NOT NULL,
                        updated_at REAL NOT NULL
                    )
                    """
                )
        finally:
            conn.close()

    def _load_state(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT payload FROM langgraph_snapshot WHERE id = 1").fetchone()
            finally:
                conn.close()
            if not row:
                return
            data = pickle.loads(row[0])
            # Restore MemorySaver internal maps preserving defaultdict factories
            self.storage.clear()
            for thread_id, ns_map in data.get("storage", {}).items():
                for ns, cp_map in ns_map.items():
                    self.storage[thread_id][ns].update(cp_map)
            self.writes.clear()
            for key, write_map in data.get("writes", {}).items():
                self.writes[key].update(write_map)
            self.blobs.clear()
            self.blobs.update(data.get("blobs", {}))

    def _flush_state(self) -> None:
        with self._lock:
            plain_storage = {
                tid: {ns: dict(cp_map) for ns, cp_map in ns_map.items()}
                for tid, ns_map in self.storage.items()
            }
            plain_writes = {k: dict(v) for k, v in self.writes.items()}
            payload = pickle.dumps(
                {"storage": plain_storage, "writes": plain_writes, "blobs": dict(self.blobs)},
                protocol=pickle.HIGHEST_PROTOCOL,
            )
            conn = self._connect()
            try:
                with conn:
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO langgraph_snapshot(id, payload, updated_at)
                        VALUES (1, ?, ?)
                        """,
                        (payload, time.time()),
                    )
            finally:
                conn.close()

    def put(self, config, checkpoint, metadata, new_versions):
        res = super().put(config, checkpoint, metadata, new_versions)
        self._flush_state()
        return res

    def put_writes(self, config, writes, task_id, task_path=""):
        super().put_writes(config, writes, task_id, task_path)
        self._flush_state()

    async def aput(self, config, checkpoint, metadata, new_versions):
        res = await super().aput(config, checkpoint, metadata, new_versions)
        self._flush_state()
        return res

    async def aput_writes(self, config, writes, task_id, task_path=""):
        await super().aput_writes(config, writes, task_id, task_path)
        self._flush_state()
