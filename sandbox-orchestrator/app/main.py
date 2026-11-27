from __future__ import annotations

import hashlib
import hmac
import os
import time
from typing import Any

from fastapi import FastAPI, Header, HTTPException, Request

from app.policy import (
    ALLOWED_EXECUTABLES,
    ALLOWED_IMAGES,
    MAX_CPU_LIMIT,
    MAX_MEMORY_MB,
    MAX_PIDS_LIMIT,
    MAX_TIMEOUT_SECONDS,
    SandboxExecutionRequest,
    SandboxPolicyEngine,
    SandboxPolicyViolation,
)
from app.worker import SandboxOrchestratorWorker

app = FastAPI(
    title="APEX AI — Isolated Sandbox Orchestrator",
    version="1.0.0",
    description="Dedicated zero-trust container orchestrator isolating untrusted generated code from the AI Engine.",
)

policy_engine = SandboxPolicyEngine()
worker = SandboxOrchestratorWorker(policy_engine)


def _effective_secret() -> str:
    secret = os.environ.get("SANDBOX_ORCHESTRATOR_SECRET", "")
    if secret:
        return secret
    env = os.environ.get("APEX_ENV", "development").strip().lower()
    if env in {"local", "dev", "development", "test"}:
        return "apex-sandbox-local-ephemeral-secret-32bytes"
    raise RuntimeError("SANDBOX_ORCHESTRATOR_SECRET must be set in non-development environments")


def verify_hmac(secret: str, timestamp: str | None, signature: str | None, body: str) -> bool:
    if not secret or not timestamp or not signature:
        return False
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs(int(time.time()) - ts) > 300:
        return False
    expected = hmac.new(secret.encode("utf-8"), f"{timestamp}.{body}".encode("utf-8"), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "service": "apex-sandbox-orchestrator",
        "status": "ok",
        "docker_available": worker.docker_available(),
        "network_mode": "none",
        "seccomp_profile": policy_engine.seccomp_profile_path,
    }


@app.get("/v1/sandbox/policy")
async def describe_policy() -> dict[str, Any]:
    return {
        "allowed_images": sorted(ALLOWED_IMAGES),
        "allowed_executables": sorted(ALLOWED_EXECUTABLES),
        "max_cpu_limit": MAX_CPU_LIMIT,
        "max_memory_mb": MAX_MEMORY_MB,
        "max_pids_limit": MAX_PIDS_LIMIT,
        "max_timeout_seconds": MAX_TIMEOUT_SECONDS,
        "network_mode_enforced": "none",
        "read_only_rootfs_enforced": True,
        "non_root_enforced": True,
    }


@app.post("/v1/sandbox/execute")
async def execute_in_sandbox(
    request: Request,
    x_apex_timestamp: str | None = Header(default=None),
    x_apex_signature: str | None = Header(default=None),
) -> dict[str, Any]:
    raw_bytes = await request.body()
    raw_text = raw_bytes.decode("utf-8")
    if not verify_hmac(_effective_secret(), x_apex_timestamp, x_apex_signature, raw_text):
        raise HTTPException(status_code=401, detail="Invalid or expired sandbox orchestrator HMAC signature")

    try:
        req = SandboxExecutionRequest.model_validate_json(raw_bytes)
        return worker.execute(req)
    except SandboxPolicyViolation as violation:
        raise HTTPException(
            status_code=403,
            detail={"code": violation.code, "message": violation.message},
        ) from violation
