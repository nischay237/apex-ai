from __future__ import annotations

import os
import posixpath
import re
import shlex
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

ALLOWED_IMAGES: frozenset[str] = frozenset({
    "apex-java-sandbox:latest",
    "apex-python-sandbox:latest",
    "apex-node-sandbox:latest",
})

ALLOWED_EXECUTABLES: frozenset[str] = frozenset({
    "mvn",
    "pytest",
    "python",
    "python3",
    "npm",
    "npx",
    "ruff",
    "semgrep",
})

ALLOWED_RUNTIMES: frozenset[str] = frozenset({"", "runc", "runsc", "kata-runtime"})

MAX_CPU_LIMIT = 2.0
MAX_MEMORY_MB = 1024
MAX_PIDS_LIMIT = 128
MAX_TIMEOUT_SECONDS = 180
MAX_WORKSPACE_FILES = 100
MAX_FILE_BYTES = 512 * 1024
MAX_TOTAL_WORKSPACE_BYTES = 5 * 1024 * 1024
MAX_STDOUT_BYTES = 64 * 1024

_SHELL_META_RE = re.compile(r"[;&|`$><\n\r]")

_FORBIDDEN_COMMAND_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("SHELL_EXECUTION", re.compile(r"(?i)\b(sh|bash|zsh|dash|cmd|powershell|pwsh)\b")),
    ("NETWORK_TOOL", re.compile(r"(?i)\b(curl|wget|nc|netcat|ncat|socat|ssh|scp|sftp|telnet|ftp|nmap)\b")),
    ("PRIV_ESC", re.compile(r"(?i)\b(sudo|su|doas|nsenter|chroot|mount|umount|setcap|chmod\s+[+0-7]*[467s]|chown)\b")),
    ("HOST_SENSITIVE_PATH", re.compile(r"(?i)(/etc/(passwd|shadow|sudoers)|/var/run/docker\.sock|/proc/self/environ|/proc/1/environ|/root/|~/.ssh|\.ssh/id_rsa|/host)")),
    ("CLOUD_METADATA", re.compile(r"(?i)(169\.254\.169\.254|metadata\.google\.internal|100\.100\.100\.200)")),
    ("FORK_BOMB", re.compile(r"(:\(\)\s*\{|os\.fork\(|fork\s*\(\s*\)\s*while|while\s+true\s*;\s*do)")),
    ("SYMLINK_ATTACK_BLOCKED", re.compile(r"(?i)(\bln\s+-s\b|\bmklink\b|os\.symlink\s*\(|symlink_to\s*\()")),
)

_BUILD_SCRIPT_FILES: frozenset[str] = frozenset({
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "setup.py",
    "pyproject.toml",
    "conftest.py",
    "package.json",
    "makefile",
    "dockerfile",
})

_MALICIOUS_BUILD_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("MALICIOUS_CURL_PIPE_SHELL", re.compile(r"(?i)(curl|wget)\s+[^\n]*\|\s*(sh|bash)")),
    ("MALICIOUS_HOST_SECRET_READ", re.compile(r"(?i)(/etc/shadow|/etc/passwd|/var/run/docker\.sock|/proc/(self|1)/environ|\.ssh/id_rsa|aws_secret_access_key|sandbox_orchestrator_secret|apex_jwt_signing_secret|apex_internal_service_secret)")),
    ("MALICIOUS_FORK_BOMB", re.compile(r"(?i)(os\.fork\s*\(|:\(\)\s*\{|multiprocessing\.Process.*while\s+True)")),
    ("MALICIOUS_METADATA_EXFIL", re.compile(r"(?i)(169\.254\.169\.254|metadata\.google\.internal)")),
    ("SYMLINK_ATTACK_BLOCKED", re.compile(r"(?i)(os\.symlink\s*\(|\bsymlink_to\s*\(|\bln\s+-s\b)")),
    ("MALICIOUS_PRIV_ESC", re.compile(r"(?i)(\bsudo\b|\bnsenter\b|\bchroot\b|chmod\s+\+s)")),
    ("MALICIOUS_NPM_EXFIL", re.compile(r'(?i)"(preinstall|postinstall|install)"\s*:\s*"[^"]*(curl|wget|nc|bash|env|printenv|/etc/)')),
    ("MALICIOUS_ENCODED_EXEC", re.compile(r"(?i)(base64\s+-d[^\n]*\|\s*(sh|bash|python)|exec\s*\(\s*__import__)")),
    ("MALICIOUS_ENV_EXTRACTION", re.compile(r"(?i)(\bprintenv\b|os\.environ\s*\[\s*['\"](OPENAI_API_KEY|GITHUB_TOKEN|SANDBOX_ORCHESTRATOR_SECRET|APEX_JWT_SIGNING_SECRET|APEX_INTERNAL_SERVICE_SECRET)['\"]\s*\])")),
)

_OUTPUT_SECRET_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"gh[pousr]_[A-Za-z0-9_]{20,}"),
    re.compile(r"sk-[A-Za-z0-9_-]{20,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"(?i)(Bearer\s+)[A-Za-z0-9._-]{20,}"),
)


class SandboxPolicyViolation(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class SandboxExecutionRequest(BaseModel):
    execution_id: str = Field(..., min_length=4, max_length=128)
    organization_id: str = Field(..., min_length=4, max_length=128)
    language: Literal["java", "python", "node"] = "python"
    image: str = "apex-python-sandbox:latest"
    command: str = Field(..., min_length=1, max_length=512)
    files: dict[str, str] = Field(default_factory=dict)
    cpu_limit: float = 1.0
    memory_mb: int = 512
    pids_limit: int = 64
    timeout_seconds: int = 120
    network_mode: str = "none"
    run_as_uid: str = "10001:10001"
    read_only_rootfs: bool = True
    runtime: str = ""


class SandboxPolicyEngine:
    """Enforces zero-trust isolation policy before any sandbox execution can proceed."""

    def __init__(self, seccomp_profile_path: str | None = None) -> None:
        self.seccomp_profile_path = seccomp_profile_path or os.environ.get(
            "SANDBOX_SECCOMP_PROFILE",
            "/etc/apex/seccomp-sandbox.json",
        )

    def validate_request(self, req: SandboxExecutionRequest) -> list[str]:
        """Validates every field and returns tokenized command argv if allowed."""
        # 1. Image allowlist
        if req.image not in ALLOWED_IMAGES:
            raise SandboxPolicyViolation("DISALLOWED_IMAGE", f"Image '{req.image}' is not in the approved sandbox allowlist")

        # 2. Privilege / network / rootfs invariants
        if req.network_mode != "none":
            raise SandboxPolicyViolation("NETWORK_ACCESS_BLOCKED", f"Network mode '{req.network_mode}' is blocked; sandboxes must run with network=none")

        uid_part = req.run_as_uid.split(":")[0].strip()
        if uid_part in {"0", "root", ""}:
            raise SandboxPolicyViolation("PRIVILEGE_ESCALATION_BLOCKED", "Running sandbox container as root (UID 0) is strictly forbidden")
        if not re.fullmatch(r"[1-9][0-9]{2,5}:[1-9][0-9]{2,5}", req.run_as_uid):
            raise SandboxPolicyViolation("INVALID_UID_GID", f"Sandbox UID:GID '{req.run_as_uid}' must be a non-root numeric pair (e.g. 10001:10001)")

        if not req.read_only_rootfs:
            raise SandboxPolicyViolation("WRITABLE_ROOTFS_BLOCKED", "Sandbox containers must run with read-only root filesystem")

        if req.runtime not in ALLOWED_RUNTIMES:
            raise SandboxPolicyViolation("DISALLOWED_RUNTIME", f"Container runtime '{req.runtime}' is not approved")

        # 3. Resource caps (prevents CPU/RAM/PID/timeout exhaustion)
        if req.cpu_limit <= 0 or req.cpu_limit > MAX_CPU_LIMIT:
            raise SandboxPolicyViolation("RESOURCE_CAP_EXCEEDED", f"cpu_limit={req.cpu_limit} exceeds max allowed {MAX_CPU_LIMIT}")
        if req.memory_mb < 64 or req.memory_mb > MAX_MEMORY_MB:
            raise SandboxPolicyViolation("RESOURCE_CAP_EXCEEDED", f"memory_mb={req.memory_mb} outside allowed range [64, {MAX_MEMORY_MB}]")
        if req.pids_limit < 8 or req.pids_limit > MAX_PIDS_LIMIT:
            raise SandboxPolicyViolation("RESOURCE_CAP_EXCEEDED", f"pids_limit={req.pids_limit} outside allowed range [8, {MAX_PIDS_LIMIT}]")
        if req.timeout_seconds < 1 or req.timeout_seconds > MAX_TIMEOUT_SECONDS:
            raise SandboxPolicyViolation("RESOURCE_CAP_EXCEEDED", f"timeout_seconds={req.timeout_seconds} outside allowed range [1, {MAX_TIMEOUT_SECONDS}]")

        # 4. Command allowlist & injection defense
        argv = self.validate_command(req.command)

        # 5. Workspace path traversal, disk quota, and malicious build-script scanning
        self.validate_workspace_files(req.files)

        return argv

    def validate_command(self, command: str) -> list[str]:
        raw = command.strip()
        if not raw:
            raise SandboxPolicyViolation("EMPTY_COMMAND", "Command cannot be empty")

        for code, pattern in _FORBIDDEN_COMMAND_PATTERNS:
            if pattern.search(raw):
                raise SandboxPolicyViolation(code, f"Command rejected by sandbox policy ({code})")

        if _SHELL_META_RE.search(raw):
            raise SandboxPolicyViolation("SHELL_METACHARACTER_BLOCKED", "Shell operators/redirection/chaining are forbidden in sandbox commands")

        try:
            argv = shlex.split(raw)
        except ValueError as exc:
            raise SandboxPolicyViolation("MALFORMED_COMMAND", f"Could not parse command safely: {exc}") from exc

        if not argv or argv[0] not in ALLOWED_EXECUTABLES:
            exe = argv[0] if argv else ""
            raise SandboxPolicyViolation("COMMAND_NOT_ALLOWLISTED", f"Executable '{exe}' is not in the sandbox allowlist")

        # Reject inline arbitrary Python code execution (`python -c ...`)
        if argv[0] in {"python", "python3"}:
            if any(tok in {"-c", "-"} for tok in argv[1:]):
                raise SandboxPolicyViolation("INLINE_CODE_EXEC_BLOCKED", "Inline python -c execution is blocked; run allowed test modules only")
            if len(argv) < 3 or argv[1] != "-m" or argv[2] not in {"pytest", "unittest", "compileall"}:
                raise SandboxPolicyViolation("PYTHON_MODULE_NOT_ALLOWLISTED", "Only `python -m pytest|unittest|compileall` is permitted")

        # Reject dangerous flags attempting to pass extra env/hosts/hooks
        for tok in argv[1:]:
            if ".." in tok or tok.startswith("/etc") or tok.startswith("/proc") or tok.startswith("/var/run"):
                raise SandboxPolicyViolation("HOST_PATH_IN_ARGS_BLOCKED", f"Disallowed path argument '{tok}'")

        return argv

    def validate_workspace_files(self, files: dict[str, str]) -> None:
        if len(files) > MAX_WORKSPACE_FILES:
            raise SandboxPolicyViolation(
                "WORKSPACE_FILE_LIMIT_EXCEEDED",
                f"Workspace contains {len(files)} files (max {MAX_WORKSPACE_FILES})",
            )

        total_bytes = 0
        for rel_path, content in files.items():
            if not rel_path or "\x00" in rel_path:
                raise SandboxPolicyViolation("PATH_TRAVERSAL_BLOCKED", "Null byte or empty path in workspace files")

            # Reject Windows drive letters, UNC paths, and POSIX absolute paths
            if rel_path.startswith(("/", "\\")) or re.match(r"^[A-Za-z]:", rel_path):
                raise SandboxPolicyViolation("PATH_TRAVERSAL_BLOCKED", f"Absolute path '{rel_path}' is forbidden")

            normalized = posixpath.normpath(rel_path.replace("\\", "/"))
            if normalized in {".", ".."} or normalized.startswith("../") or "/../" in f"/{normalized}/":
                raise SandboxPolicyViolation("PATH_TRAVERSAL_BLOCKED", f"Path traversal detected in '{rel_path}'")

            lower_path = normalized.lower()
            if lower_path.startswith(".git/") or "/.git/" in lower_path:
                raise SandboxPolicyViolation("GIT_HOOK_ESCAPE_BLOCKED", f"Writing inside .git metadata ('{rel_path}') is forbidden")
            if lower_path.endswith((".env", "id_rsa", ".pem", ".key")):
                raise SandboxPolicyViolation("SECRET_FILE_BLOCKED", f"Staging credential/key file '{rel_path}' into untrusted sandbox is forbidden")

            encoded_len = len(content.encode("utf-8", errors="ignore"))
            if encoded_len > MAX_FILE_BYTES:
                raise SandboxPolicyViolation("FILE_SIZE_LIMIT_EXCEEDED", f"File '{rel_path}' exceeds {MAX_FILE_BYTES} bytes")
            total_bytes += encoded_len
            if total_bytes > MAX_TOTAL_WORKSPACE_BYTES:
                raise SandboxPolicyViolation("DISK_QUOTA_EXCEEDED", f"Total workspace size exceeds {MAX_TOTAL_WORKSPACE_BYTES} bytes")

            # Inspect build scripts & Python test configs for malicious payloads
            base_name = posixpath.basename(lower_path)
            if base_name in _BUILD_SCRIPT_FILES or lower_path.endswith((".sh", ".bash")):
                for code, pat in _MALICIOUS_BUILD_PATTERNS:
                    if pat.search(content):
                        raise SandboxPolicyViolation(code, f"Malicious build-script pattern ({code}) detected in '{rel_path}'")
            else:
                # Even in regular source files, block fork bombs, host secret reads, metadata exfil, symlinks & secret env access
                for code, pat in (*_MALICIOUS_BUILD_PATTERNS[:5], _MALICIOUS_BUILD_PATTERNS[-1]):
                    if pat.search(content):
                        raise SandboxPolicyViolation(code, f"Blocked dangerous payload ({code}) detected in '{rel_path}'")

    def redact_output(self, text: str) -> str:
        redacted = text
        for pat in _OUTPUT_SECRET_PATTERNS:
            redacted = pat.sub("[REDACTED_SECRET]", redacted)
        return redacted

    def build_hardened_docker_argv(
        self,
        workspace_dir: Path,
        req: SandboxExecutionRequest,
        command_argv: list[str],
        *,
        container_name: str | None = None,
    ) -> list[str]:
        ws = str(workspace_dir.resolve())
        effective_runtime = req.runtime or os.environ.get("SANDBOX_RUNTIME", "").strip()
        if effective_runtime and effective_runtime not in ALLOWED_RUNTIMES:
            raise SandboxPolicyViolation("DISALLOWED_RUNTIME", f"Container runtime '{effective_runtime}' is not approved")

        env_mode = os.environ.get("APEX_ENV", "development").strip().lower()
        seccomp_exists = bool(self.seccomp_profile_path and Path(self.seccomp_profile_path).exists())
        if env_mode not in {"local", "dev", "development", "test"} and not seccomp_exists:
            raise SandboxPolicyViolation(
                "SECCOMP_PROFILE_MISSING",
                f"Fail-closed seccomp policy: profile '{self.seccomp_profile_path}' is missing in {env_mode}",
            )

        cmd = [
            "docker",
            "run",
            "--rm",
            "--init",
            "--ipc=none",
            "--label",
            "apex.sandbox=true",
            "--user",
            req.run_as_uid,
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges:true",
            "--read-only",
            "--network=none",
            "--cpus",
            f"{req.cpu_limit:.2f}",
            "--memory",
            f"{req.memory_mb}m",
            "--memory-swap",
            f"{req.memory_mb}m",
            "--pids-limit",
            str(req.pids_limit),
            "--ulimit",
            "nofile=256:256",
            "--ulimit",
            "fsize=52428800:52428800",
            "--tmpfs",
            "/tmp:rw,noexec,nosuid,size=128m",
            "-v",
            f"{ws}:/workspace:rw",
            "-w",
            "/workspace",
            "-e",
            "HOME=/tmp",
            "-e",
            "PYTHONDONTWRITEBYTECODE=1",
        ]
        if container_name:
            cmd.extend(["--name", container_name])
        if effective_runtime:
            cmd.extend(["--runtime", effective_runtime])
        if seccomp_exists:
            cmd.append(f"--security-opt=seccomp={self.seccomp_profile_path}")
        cmd.append(req.image)
        cmd.extend(command_argv)
        return cmd
