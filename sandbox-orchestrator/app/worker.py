from __future__ import annotations

import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

from app.policy import MAX_STDOUT_BYTES, SandboxExecutionRequest, SandboxPolicyEngine


class SandboxOrchestratorWorker:
    """
    Executes policy-approved commands inside ephemeral isolated Docker/gVisor containers.
    Zero-trust invariant: NEVER executes untrusted workspace code on the host OS.
    Always cleans up ephemeral workspace directories in a guaranteed `finally` block.
    """

    def __init__(self, policy: SandboxPolicyEngine | None = None) -> None:
        self.policy = policy or SandboxPolicyEngine()

    def docker_available(self) -> bool:
        if not shutil.which("docker"):
            return False
        try:
            proc = subprocess.run(["docker", "info"], capture_output=True, timeout=4)
            return proc.returncode == 0
        except Exception:
            return False

    def execute(self, req: SandboxExecutionRequest) -> dict[str, Any]:
        # Validate policy FIRST — raises SandboxPolicyViolation on any violation
        command_argv = self.policy.validate_request(req)
        start = time.perf_counter()
        job_id = f"sbx-{uuid.uuid4().hex[:12]}"
        workspace_dir = Path(tempfile.mkdtemp(prefix=f"apex-{job_id}-"))

        try:
            # Stage validated workspace files strictly beneath ephemeral workspace_dir
            base_resolved = workspace_dir.resolve()
            for rel_path, content in req.files.items():
                target = (base_resolved / rel_path.replace("\\", "/")).resolve()
                if not str(target).startswith(str(base_resolved)):
                    raise ValueError(f"Resolved path escapes workspace root: {rel_path}")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(content, encoding="utf-8")

            docker_argv = self.policy.build_hardened_docker_argv(base_resolved, req, command_argv)

            if not self.docker_available():
                duration_ms = int((time.perf_counter() - start) * 1000)
                return {
                    "job_id": job_id,
                    "status": "SANDBOX_DAEMON_UNAVAILABLE",
                    "sandbox_mode": "ORCHESTRATOR_POLICY_VERIFIED_NO_DOCKER",
                    "exit_code": None,
                    "duration_ms": duration_ms,
                    "command_argv": command_argv,
                    "docker_command": " ".join(docker_argv),
                    "stdout_tail": (
                        "[APEX SANDBOX ORCHESTRATOR] All policy, path, resource, and build-script checks PASSED. "
                        "Host execution refused because Docker/gVisor daemon is not running on this host."
                    ),
                    "workspace_cleaned": True,
                }

            try:
                proc = subprocess.run(
                    docker_argv,
                    capture_output=True,
                    text=True,
                    timeout=req.timeout_seconds,
                )
                duration_ms = int((time.perf_counter() - start) * 1000)
                combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
                truncated = combined[-MAX_STDOUT_BYTES:]
                return {
                    "job_id": job_id,
                    "status": "PASSED" if proc.returncode == 0 else "FAILED",
                    "sandbox_mode": "DOCKER_ORCHESTRATOR_ISOLATED",
                    "exit_code": proc.returncode,
                    "duration_ms": duration_ms,
                    "command_argv": command_argv,
                    "docker_command": " ".join(docker_argv),
                    "stdout_tail": truncated,
                    "workspace_cleaned": True,
                }
            except subprocess.TimeoutExpired:
                return {
                    "job_id": job_id,
                    "status": "TIMED_OUT",
                    "sandbox_mode": "DOCKER_ORCHESTRATOR_ISOLATED",
                    "exit_code": 124,
                    "duration_ms": req.timeout_seconds * 1000,
                    "command_argv": command_argv,
                    "docker_command": " ".join(docker_argv),
                    "stdout_tail": f"Sandbox execution killed after hard timeout ({req.timeout_seconds}s).",
                    "workspace_cleaned": True,
                }
        finally:
            shutil.rmtree(workspace_dir, ignore_errors=True)
