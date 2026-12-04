from __future__ import annotations

import base64
import json
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

from langgraph.checkpoint.memory import MemorySaver


def _encode_safe(value: Any) -> Any:
    """Safely serializes LangGraph MemorySaver structures (tuples, bytes, dicts, primitives) without pickle."""
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, bytes):
        return {"__apex_type__": "bytes", "v": base64.b64encode(value).decode("ascii")}
    if isinstance(value, tuple):
        return {"__apex_type__": "tuple", "v": [_encode_safe(item) for item in value]}
    if isinstance(value, list):
        return [_encode_safe(item) for item in value]
    if isinstance(value, dict):
        return {
            "__apex_type__": "dict",
            "entries": [[_encode_safe(k), _encode_safe(v)] for k, v in value.items()],
        }
    raise TypeError(f"Unsupported checkpoint payload type for safe JSON codec: {type(value).__name__}")


def _decode_safe(value: Any) -> Any:
    """Reconstructs LangGraph MemorySaver structures from safe JSON without code execution risk."""
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, list):
        return [_decode_safe(item) for item in value]
    if isinstance(value, dict):
        marker = value.get("__apex_type__")
        if marker == "bytes":
            return base64.b64decode(value["v"].encode("ascii"))
        if marker == "tuple":
            return tuple(_decode_safe(item) for item in value["v"])
        if marker == "dict":
            return {_decode_safe(k): _decode_safe(v) for k, v in value["entries"]}
        return {k: _decode_safe(v) for k, v in value.items()}
    return value


class DurableSqliteCheckpointer(MemorySaver):
    """
    Durable disk-persisted LangGraph checkpointer backed by SQLite WAL storage using a
    safe JSON + Base64 codec (zero pickle deserialization risk).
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
            raw_bytes = row[0]
            raw_text = raw_bytes.decode("utf-8") if isinstance(raw_bytes, (bytes, bytearray)) else str(raw_bytes)
            data = _decode_safe(json.loads(raw_text))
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
            encoded = _encode_safe(
                {"storage": plain_storage, "writes": plain_writes, "blobs": dict(self.blobs)}
            )
            payload = json.dumps(encoded, separators=(",", ":")).encode("utf-8")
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
