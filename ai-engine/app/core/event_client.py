from __future__ import annotations

import json
import time
from typing import Any

import httpx

from app.core.auth import sign_payload
from app.core.config import get_settings


class ControlPlaneEventClient:
    """Pushes HMAC-SHA256 authenticated execution events back to the Spring Boot Control Plane."""

    def __init__(self, control_plane_url: str | None = None, secret: str | None = None) -> None:
        settings = get_settings()
        raw_url = settings.control_plane_url if control_plane_url is None else control_plane_url
        self.base_url = raw_url.rstrip("/")
        self.secret = secret if secret is not None else settings.apex_internal_service_secret
        self.recorded_events: list[dict[str, Any]] = []

    async def emit(self, event: dict[str, Any]) -> bool:
        self.recorded_events.append(event)
        if not self.base_url:
            return False
        body = json.dumps(event, default=str)
        ts = str(int(time.time()))
        sig = sign_payload(self.secret, ts, body)
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.post(
                    f"{self.base_url}/api/v1/internal/events",
                    content=body,
                    headers={
                        "Content-Type": "application/json",
                        "X-Apex-Timestamp": ts,
                        "X-Apex-Signature": sig,
                    },
                )
                return resp.status_code in (200, 202)
        except Exception:
            return False
