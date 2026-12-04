# APEX AI — Zero-Trust Sandbox Execution Architecture

## 1. Elimination of Docker Socket Exposure (`SEC-001`)

Previously, `docker-compose.yml` mounted `/var/run/docker.sock` directly into the `ai-engine` container. Mounting the Docker socket inside an LLM agent runtime is equivalent to granting **unrestricted host root privileges** if prompt injection or a dependency vulnerability compromises the AI Engine.

APEX AI resolves `SEC-001` via a **strict two-tier isolation boundary**:

```mermaid
flowchart LR
    CP[Control Plane<br/>Spring Boot] -->|HMAC-SHA256<br/>APEX_INTERNAL_SERVICE_SECRET| AI[AI Engine<br/>LangGraph<br/>NO Docker Socket]
    AI -->|HMAC-SHA256<br/>SANDBOX_ORCHESTRATOR_SECRET| SO[Sandbox Orchestrator<br/>Policy Engine + Ephemeral Workspace]
    SO -->|Hardened Container Spawn<br/>runsc / seccomp / cap-drop ALL / network=none| SBX[Ephemeral Worker Container<br/>UID 10001, Read-Only RootFS]
```

- The `ai-engine` container **never** mounts `/var/run/docker.sock` and holds **zero** host container privileges.
- All code execution requests traverse `POST /v1/sandbox/execute` on `sandbox-orchestrator`, authenticated by a **separate** HMAC-SHA256 secret (`SANDBOX_ORCHESTRATOR_SECRET`) with a 5-minute anti-replay timestamp window.

## 2. Multi-Layer Enforcement Inside `sandbox-orchestrator`

1. **Image & Executable Allowlists**: Only pre-baked toolchain images (`apex-java-sandbox:latest`, `apex-python-sandbox:latest`, `apex-node-sandbox:latest`) and non-shell test executables (`mvn`, `pytest`, `python -m pytest|unittest|compileall`, `npm`, `ruff`, `semgrep`) are accepted. Shell interpreters (`sh`, `bash`, `powershell`) and metacharacters (`;`, `|`, `&&`, `` ` ``, `$(`, `>`) are rejected with `403`.
2. **Workspace & Build-Script Policy Scanner**: Rejects path traversal (`..`, absolute paths, Windows drive letters, null bytes), `.git/hooks/*` writes, credential file staging (`.env`, `id_rsa`, `.pem`, `.key`), and malicious patterns inside `setup.py`, `package.json`, `Makefile`, `conftest.py`, and `pyproject.toml`.
3. **Container Kernel Hardening**:
   - `--user 10001:10001` (root UID 0 strictly blocked)
   - `--cap-drop=ALL` + `--security-opt=no-new-privileges:true`
   - `--read-only` root filesystem + `--tmpfs /tmp:rw,noexec,nosuid,size=128m`
   - `--network=none` enforced by default (zero outbound egress / metadata reachability)
   - Custom default-deny seccomp profile ([seccomp-sandbox.json](../infra/docker/sandboxes/seccomp-sandbox.json)) blocking `mount`, `ptrace`, `bpf`, `setns`, `unshare`, `kexec_load`, `init_module`, `keyctl`
   - Optional gVisor (`--runtime=runsc`) or Kata Containers (`--runtime=kata-runtime`) kernel isolation for multi-tenant SaaS clusters
   - Hard resource ceilings: `<= 2.0 CPU`, `<= 1024 MB RAM` (`--memory-swap` pinned equal to `--memory`), `<= 128 PIDs`, `ulimit nofile=256`, `ulimit fsize=50 MB`, `<= 180s` wall-clock timeout, `<= 5 MB` workspace size, `<= 64 KB` stdout truncation
4. **Guaranteed Workspace Cleanup**: Ephemeral workspace directories are destroyed in a `finally` block regardless of pass, fail, or timeout.
5. **No Host Fallback**: If no Docker/gVisor daemon is available on the host, the orchestrator returns `SANDBOX_DAEMON_UNAVAILABLE` and **refuses** to execute untrusted code on the host OS.

## 3. Verified Security Attack Vector Test Matrix

Automated tests in [test_sandbox_security.py](../sandbox-orchestrator/tests/test_sandbox_security.py) verify all 8 required attack classes:

| # | Attack Vector | Enforcement Mechanism | Expected Result |
|---|---|---|---|
| 1 | Host filesystem access (`/etc/passwd`, `/var/run/docker.sock`) | Command & source path filter + isolated container mount | `403 Blocked` |
| 2 | Secret file access (`.env`, `id_rsa`, `/proc/self/environ`) | Workspace filename denylist + build-script scanner | `403 Blocked` |
| 3 | Privilege escalation (`uid 0`, `sudo`, `nsenter`, writable rootfs) | Non-root regex, `--cap-drop=ALL`, `no-new-privileges`, seccomp | `403 Blocked` |
| 4 | Network access (`host`/`bridge`, `curl`, `wget`, `169.254.169.254`) | Enforced `--network=none` + network binary blocklist | `403 Blocked` |
| 5 | Fork bomb (`:(){ :|:& };:`, `os.fork()`, excessive PIDs) | Pattern detector + `--pids-limit <= 128` | `403 Blocked` |
| 6 | Path traversal (`../../etc/passwd`, `.git/hooks/pre-commit`) | `posixpath.normpath` + workspace prefix check + `.git/` block | `403 Blocked` |
| 7 | Resource exhaustion (CPU/RAM/timeout/file-count/file-size bombs) | Hard numeric ceilings + 5 MB / 100-file workspace quota | `403 Blocked` |
| 8 | Malicious build scripts (`setup.py`, `package.json`, `Makefile`, `conftest.py`) | Build-script static signature inspection prior to spawn | `403 Blocked` |
| 9 | Symlink escape attacks (`os.symlink`, `symlink_to`, `ln -s`, staged workspace symlinks) | Static symlink blocker + `is_symlink()` & `Path.is_relative_to()` staging guard | `403 Blocked` |
| 10 | Secret extraction & env leakage (`os.environ[...]`, `/proc/1/environ`, stdout tokens) | Env extraction policy + scrubbed Docker subprocess env + stdout secret redactor | `403 Blocked` / Redacted |
| 11 | Orphan container leaks & missing seccomp profile in production | Named ephemeral containers + `docker rm -f` on timeout/finally + fail-closed seccomp in non-dev | Cleaned / Fail-closed |

## 4. Kernel Isolation Runtime Evaluation (Rootless Docker vs. gVisor vs. Kata Containers)

| Runtime Tier | Isolation Boundary | Startup Overhead | Compatibility (Java/Python/Node) | Recommended Deployment |
|---|---|---|---|---|
| **Rootless Docker + `seccomp-sandbox.json`** | Linux user namespaces + custom default-deny seccomp + `cap-drop=ALL` | ~150 ms | High (all JVM/Python/Node suites) | Local dev & single-tenant staging |
| **gVisor (`--runtime=runsc`)** *(Recommended SaaS Default)* | Userspace Go kernel intercepting syscalls (no direct host kernel exposure) | ~300–500 ms | High for Python/Node/Maven builds | Multi-tenant production worker pools (`SANDBOX_RUNTIME=runsc`) |
| **Kata Containers / Firecracker (`--runtime=kata-runtime`)** | Hardware-virtualized microVM with dedicated guest kernel | ~700–1200 ms | Highest (full Linux kernel semantics) | High-assurance regulated enterprise workloads (`SANDBOX_RUNTIME=kata-runtime`) |

## 5. Residual Risks & Production Hardening Guidance

- **Kernel Isolation Tier**: Standard `runc` shares the host Linux kernel; in hostile multi-tenant SaaS production, run `sandbox-orchestrator` on dedicated worker nodes with **gVisor (`--runtime=runsc`)** or **Firecracker / Kata microVMs** and rootless Docker / containerd.
- **Orchestrator Node Isolation**: Deploy `sandbox-orchestrator` on tainted Kubernetes worker nodes with zero access to Control Plane databases, Vault tokens, or cloud IAM instance metadata (enforce IMDSv2 hop limit = 1 + NetworkPolicy deny-all egress).
- **Local Verification Note**: On developer workstations without a running Docker daemon, policy/API/attack-vector enforcement is verified via pytest, while live container runtime execution (`DOCKER_ORCHESTRATOR_ISOLATED`) requires an active Docker/gVisor daemon and is verified in Linux CI runners.
