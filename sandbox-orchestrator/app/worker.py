from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

from app.policy import (
    MAX_STDOUT_BYTES,
    SandboxExecutionRequest,
    SandboxPolicyEngine,
    SandboxPolicyViolation,
)


class SandboxOrchestratorWorker:
    """
    Executes policy-approved commands inside ephemeral isolated Docker/gVisor containers.
    Zero-trust invariants:
      - NEVER executes untrusted workspace code on the host OS.
      - NEVER leaks host orchestrator secrets into child subprocess environments.
      - Rejects symlink escapes and prefix collisions during workspace staging.
      - Force-kills & removes timed-out/orphaned containers and destroys ephemeral workspaces in `finally`.
    """

    def __init__(self, policy: SandboxPolicyEngine | None = None) -> None:
        self.policy = policy or SandboxPolicyEngine()

    def _minimal_subprocess_env(self) -> dict[str, str]:
        """Minimal environment for Docker CLI: excludes all API keys and HMAC secrets."""
        env = {"PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin")}
        if os.environ.get("DOCKER_HOST"):
            env["DOCKER_HOST"] = os.environ["DOCKER_HOST"]
        return env

    def docker_available(self) -> bool:
        if not shutil.which("docker"):
            return False
        try:
            proc = subprocess.run(["docker", "info"], capture_output=True, timeout=4, env=self._minimal_subprocess_env())
            return proc.returncode == 0
        except Exception:
            return False

    def image_available(self, image: str) -> bool:
        if not shutil.which("docker"):
            return False
        try:
            proc = subprocess.run(
                ["docker", "image", "inspect", image],
                capture_output=True,
                timeout=4,
                env=self._minimal_subprocess_env(),
            )
            return proc.returncode == 0
        except Exception:
            return False

    def _force_cleanup_container(self, container_name: str) -> None:
        if not shutil.which("docker"):
            return
        try:
            subprocess.run(
                ["docker", "rm", "-f", container_name],
                capture_output=True,
                timeout=10,
                env=self._minimal_subprocess_env(),
            )
        except Exception:
            pass

    def _stage_workspace_files(self, base_resolved: Path, files: dict[str, str]) -> None:
        """Stages files strictly beneath base_resolved, rejecting symlinks and path escapes."""
        for rel_path, content in files.items():
            clean_rel = rel_path.replace("\\", "/")
            candidate = base_resolved / clean_rel
            # Reject symlinks anywhere along the parent chain or final file
            current = base_resolved
            for part in Path(clean_rel).parts:
                current = current / part
                if current.exists() and current.is_symlink():
                    raise SandboxPolicyViolation("SYMLINK_ATTACK_BLOCKED", f"Symlink detected in workspace path '{rel_path}'")

            target = candidate.resolve()
            if not target.is_relative_to(base_resolved):
                raise SandboxPolicyViolation("PATH_TRAVERSAL_BLOCKED", f"Resolved path escapes workspace root: {rel_path}")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")

    def execute(self, req: SandboxExecutionRequest) -> dict[str, Any]:
        # Validate policy FIRST — raises SandboxPolicyViolation on any violation
        command_argv = self.policy.validate_request(req)
        start = time.perf_counter()
        job_id = f"sbx-{uuid.uuid4().hex[:12]}"
        container_name = f"apex-{job_id}"
        workspace_dir = Path(tempfile.mkdtemp(prefix=f"apex-{job_id}-"))
        container_started = False

        try:
            base_resolved = workspace_dir.resolve()
            self._stage_workspace_files(base_resolved, req.files)

            docker_argv = self.policy.build_hardened_docker_argv(
                base_resolved,
                req,
                command_argv,
                container_name=container_name,
            )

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
                        "[APEX SANDBOX ORCHESTRATOR] All policy, path, symlink, resource, and build-script checks PASSED. "
                        "Host execution refused because Docker/gVisor daemon is not running on this host."
                    ),
                    "workspace_cleaned": True,
                }

            if not self.image_available(req.image):
                duration_ms = int((time.perf_counter() - start) * 1000)
                return {
                    "job_id": job_id,
                    "status": "SANDBOX_IMAGE_NOT_BUILT",
                    "sandbox_mode": "ORCHESTRATOR_POLICY_VERIFIED_IMAGE_MISSING",
                    "exit_code": None,
                    "duration_ms": duration_ms,
                    "command_argv": command_argv,
                    "docker_command": " ".join(docker_argv),
                    "stdout_tail": (
                        f"[APEX SANDBOX ORCHESTRATOR] Policy verified, but pinned sandbox image '{req.image}' "
                        "is not built locally; refusing implicit registry pull and refusing host execution."
                    ),
                    "workspace_cleaned": True,
                }

            try:
                container_started = True
                proc = subprocess.run(  # nosemgrep: python.lang.security.audit.dangerous-subprocess-use-tainted-env-args.dangerous-subprocess-use-tainted-env-args, python.lang.security.dangerous-subprocess-use.dangerous-subprocess-use
                    ["docker", *docker_argv[1:]],
                    shell=False,
                    capture_output=True,
                    text=True,
                    timeout=req.timeout_seconds,
                    env=self._minimal_subprocess_env(),
                )
                duration_ms = int((time.perf_counter() - start) * 1000)
                combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
                truncated = self.policy.redact_output(combined[-MAX_STDOUT_BYTES:])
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
                self._force_cleanup_container(container_name)
                return {
                    "job_id": job_id,
                    "status": "TIMED_OUT",
                    "sandbox_mode": "DOCKER_ORCHESTRATOR_ISOLATED",
                    "exit_code": 124,
                    "duration_ms": req.timeout_seconds * 1000,
                    "command_argv": command_argv,
                    "docker_command": " ".join(docker_argv),
                    "stdout_tail": f"Sandbox execution killed and container '{container_name}' force-removed after hard timeout ({req.timeout_seconds}s).",
                    "workspace_cleaned": True,
                }
        finally:
            if container_started:
                self._force_cleanup_container(container_name)
            shutil.rmtree(workspace_dir, ignore_errors=True)
