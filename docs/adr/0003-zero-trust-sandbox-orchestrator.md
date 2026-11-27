# ADR-0003: Zero-Trust Dedicated Sandbox Orchestrator (Eliminating Docker Socket in AI Engine)

- **Status**: Accepted & Implemented (Phase 4)
- **Context**: Mounting `/var/run/docker.sock` into `ai-engine` gave an LLM-driven runtime effective host root privileges if compromised via prompt injection or malicious repo build scripts.
- **Decision**:
  1. Remove `/var/run/docker.sock` completely from `ai-engine` in `docker-compose.yml`.
  2. Introduce an isolated `sandbox-orchestrator` FastAPI service authenticated with a distinct HMAC secret (`SANDBOX_ORCHESTRATOR_SECRET`).
  3. Enforce strict image/executable allowlists, path-traversal/build-script policy scanning, non-root `10001:10001`, `--cap-drop=ALL`, `--read-only`, `--network=none`, default-deny seccomp profile, resource ceilings, optional gVisor (`runsc`), and guaranteed ephemeral workspace cleanup.
- **Consequences**: Verified against all 8 attack vector classes in `sandbox-orchestrator/tests/test_sandbox_security.py` (10/10 passed). Live container execution remains dependent on a running Docker/gVisor host daemon.
