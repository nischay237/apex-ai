# Security Model

APEX AI applies defense-in-depth across identity, tenant isolation, secret handling, untrusted code execution, and AI prompt governance.

## Trust Boundaries
1. **Browser → Control Plane**: Short-lived Nimbus JOSE JWTs, Argon2id password hashing, 5-attempt persistent lockout, refresh-token family reuse revocation (`SECURITY_REFRESH_TOKEN_REUSE`), and `@PreAuthorize` 6-role RBAC (`OWNER`, `ADMIN`, `REVIEWER`, `DEVELOPER`, `ENGINEER`, `VIEWER`).
2. **Tenant Data Boundary**: Explicit `organization_id` predicates on all repositories reinforced by PostgreSQL Row-Level Security (`V7`) and verified by 11 negative cross-tenant `404` tests.
3. **Control Plane → AI Engine**: HMAC-SHA256 request signing (`X-Apex-Timestamp`, `X-Apex-Signature`) with replay window checks and fail-fast secret validation at startup.
4. **AI Engine → Sandbox Orchestrator**: Separate `SANDBOX_ORCHESTRATOR_SECRET`; `/var/run/docker.sock` is absent from `ai-engine`. Containers run as UID `10001:10001`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, custom seccomp profile, `--read-only`, `--network=none`, and hard CPU/memory/PID ceilings (`10/10` security tests blocking 8 attack vectors).
5. **AI & Prompt Safety**: Deterministic SAST, Gitleaks/entropy secret redaction, OSV dependency scans, indirect repository prompt-injection detection (`110` cases, `1.00 F1`, `0.0% FPR`), and unified `ToolPermissionEnforcer` MCP allowlists.
6. **Human Governance**: Consequential PR, staging deploy, rollback, and recovery actions pause at durable `interrupt()` checkpoints; production deployment is never automatic.

See also: [owasp-asvs-5-verification.md](owasp-asvs-5-verification.md), [secrets-management.md](secrets-management.md), [sandbox-architecture.md](sandbox-architecture.md).
