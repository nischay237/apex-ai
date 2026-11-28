# Troubleshooting

| Symptom | Likely cause | Resolution |
| :--- | :--- | :--- |
| Control Plane fails at startup with a secret error | `SecretStartupValidator` rejects missing or placeholder secrets by design | Set `JWT_SECRET`, `INTERNAL_SERVICE_SECRET`, `SANDBOX_ORCHESTRATOR_SECRET`, `CREDENTIAL_ENCRYPTION_KEY` in `.env` (see `.env.example`, `docs/secrets-management.md`) |
| `docker compose up` aborts with `${VAR:?err}` | Required variable unset | Copy `.env.example` to `.env` and fill every required value |
| UI shows "AI Execution Plane: UNREACHABLE" | AI Engine down, or HMAC secret mismatch between services | Check `http://localhost:8000/health`; ensure both services share `INTERNAL_SERVICE_SECRET`; circuit breaker state is visible under Observability |
| Repository graph is empty / `PARTIAL` | Repository not indexed yet, or files in unsupported languages | Use **Re-index RAG** on the repository. Supported: Python (AST), Java, TypeScript/JS. Unsupported files are listed, never guessed |
| Execution stuck at `HUMAN_APPROVAL` | Expected: workflow is suspended at a durable checkpoint | Decide in **Approvals**; requires REVIEWER role or above |
| Sandbox tests report `NOT_EXECUTED` | Docker is not available on the host | Install Docker; Testcontainers and live sandbox runs need it. This is reported honestly, not simulated |
| `mvn` cannot resolve dependencies offline | Local Maven repo not primed | Run once with network access, or pass `-Dmaven.repo.local=<primed repo>` |
| Running `ai-engine` and `sandbox-orchestrator` tests together fails | Both define a top-level `app` package | Run each suite in a separate `pytest` invocation (as CI does) |
| 401 "Session expired" in UI | Access token expired and refresh failed | Sign in again; reuse of a rotated refresh token revokes the whole token family by design |
