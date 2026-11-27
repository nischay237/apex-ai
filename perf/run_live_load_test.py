from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import statistics
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ai-engine"))

from app.core.config import get_settings  # noqa: E402
from app.main import app as ai_app  # noqa: E402


async def benchmark_endpoint(
    client: httpx.AsyncClient,
    name: str,
    method: str,
    url: str,
    total_requests: int = 200,
    concurrency: int = 20,
    body: str | None = None,
    headers: dict[str, str] | None = None,
) -> dict:
    sem = asyncio.Semaphore(concurrency)
    latencies_ms: list[float] = []
    errors = 0

    async def one_call() -> None:
        nonlocal errors
        async with sem:
            t0 = time.perf_counter()
            try:
                if method == "GET":
                    resp = await client.get(url, headers=headers)
                else:
                    resp = await client.post(url, content=body, headers=headers)
                if resp.status_code >= 400:
                    errors += 1
            except Exception:
                errors += 1
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)

    t_start = time.perf_counter()
    await asyncio.gather(*(one_call() for _ in range(total_requests)))
    wall_s = max(0.001, time.perf_counter() - t_start)

    s_lat = sorted(latencies_ms)
    return {
        "endpoint": name,
        "requests": total_requests,
        "concurrency": concurrency,
        "wall_seconds": round(wall_s, 3),
        "rps": round(total_requests / wall_s, 1),
        "p50_ms": round(statistics.median(s_lat), 2),
        "p95_ms": round(s_lat[int(0.95 * len(s_lat))], 2),
        "p99_ms": round(s_lat[int(0.99 * len(s_lat))], 2),
        "error_rate_pct": round((errors / total_requests) * 100.0, 2),
    }


async def main() -> None:
    secret = get_settings().effective_internal_secret()
    transport = httpx.ASGITransport(app=ai_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://apex-ai-engine.local") as client:
        # Warmup + index a sample repo so RAG search benchmarks real retrieval
        idx_body = json.dumps({
            "organization_id": "org-perf",
            "repository_id": "repo-perf",
            "full_name": "nischay237/apex-ai",
            "commit_sha": "perf-sha-1",
            "files": {
                "AuthService.java": "public class AuthService { /* Argon2id hashing + refresh token family reuse */ }",
                "OutboxRelay.java": "public class OutboxRelay { /* Kafka exponential backoff and DLQ replay */ }",
                "SandboxPolicy.py": "class SandboxPolicy: # --network=none --cap-drop=ALL seccomp isolation",
            },
        })
        ts = str(int(time.time()))
        sig = hmac.new(secret.encode(), f"{ts}.{idx_body}".encode(), hashlib.sha256).hexdigest()
        await client.post(
            "/api/v1/rag/index",
            content=idx_body,
            headers={"Content-Type": "application/json", "X-Apex-Timestamp": ts, "X-Apex-Signature": sig},
        )

        scan_body = json.dumps({"files": {"Service.java": "public class Service { int x = 1; }"}})
        scan_sig = hmac.new(secret.encode(), f"{ts}.{scan_body}".encode(), hashlib.sha256).hexdigest()

        rag_body = json.dumps({
            "organization_id": "org-perf",
            "repository_id": "repo-perf",
            "query": "Argon2id refresh token reuse Kafka DLQ",
            "top_k": 5,
        })
        rag_sig = hmac.new(secret.encode(), f"{ts}.{rag_body}".encode(), hashlib.sha256).hexdigest()

        results = [
            await benchmark_endpoint(client, "GET /health", "GET", "/health", 250, 25),
            await benchmark_endpoint(
                client, "POST /api/v1/security/scan (HMAC)", "POST", "/api/v1/security/scan", 200, 20,
                body=scan_body,
                headers={"Content-Type": "application/json", "X-Apex-Timestamp": ts, "X-Apex-Signature": scan_sig},
            ),
            await benchmark_endpoint(
                client, "POST /api/v1/rag/search (HMAC)", "POST", "/api/v1/rag/search", 200, 20,
                body=rag_body,
                headers={"Content-Type": "application/json", "X-Apex-Timestamp": ts, "X-Apex-Signature": rag_sig},
            ),
            await benchmark_endpoint(client, "GET /api/v1/evaluations/benchmark (110 cases)", "GET", "/api/v1/evaluations/benchmark", 50, 10),
        ]

    print(json.dumps({"runtime": "FastAPI ASGI live concurrent benchmark", "results": results}, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
