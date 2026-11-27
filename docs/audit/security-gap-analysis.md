# APEX AI — Phase 0 Security Gap Analysis (OWASP ASVS 5.0 + AI Threats + Supply Chain)

Every finding below was verified directly in source code at commit `031dba7`.

---

### SEC-001 [P0 — Critical]: Unrestricted Docker Socket Mounted into AI Engine (`docker-compose.yml:130`)
- **Existing behavior**: `docker-compose.yml:130` binds `/var/run/docker.sock:/var/run/docker.sock` directly into the `ai-engine` container.
- **Problem**: Any RCE or supply-chain vulnerability inside `ai-engine` allows mounting the host root filesystem via Docker API (`docker run -v /:/host`). Violates Absolute Rule 11 & OWASP ASVS V14/Container isolation.
- **Root cause**: `DockerSandboxRunner` invoked `docker run` directly from the AI Engine container.
- **Recommended solution**: Strip `/var/run/docker.sock` from `ai-engine`. Route all untrusted execution jobs over an HMAC-authenticated narrow REST API to a dedicated `sandbox-orchestrator` service running with rootless Docker / optional gVisor (`runsc`), seccomp profile, strict command allowlist, dropped capabilities, read-only rootfs, `--network=none`, CPU/RAM/PID/disk caps, and ephemeral workspace cleanup.
- **Files affected**: `docker-compose.yml`, `ai-engine/app/sandbox/runner.py`, new `sandbox-orchestrator/`.
- **Tests required**: Escape-resistance security suite (host FS read, `/etc/shadow`/env secret read, privilege escalation, outbound network probe, fork bomb, path traversal, malicious build script).
- **Verification criteria**: Zero `docker.sock` reference in `ai-engine` Compose/K8s specs; 100% of sandbox isolation tests pass.

---

### SEC-002 [P0 — Critical]: Hardcoded Development Fallback Secrets With No Production Fail-Fast Check
- **Existing behavior**:
  - `backend/src/main/resources/application.yml:10,58,61,65` defines default fallbacks (`apex_local_dev_password`, `apex-dev-internal-hmac-secret-change-me`, `apex-dev-jwt-signing-secret-must-be-32-bytes-minimum`, `apex-dev-aes-256-gcm-key-32bytes!`).
  - `ai-engine/app/core/config.py:10` defaults `apex_internal_service_secret = "apex-dev-internal-hmac-secret-change-me"`.
  - `docker-compose.yml:13,85,90-92,114,118,237` embeds fallback secrets via `${VAR:-default}`.
- **Problem**: Deploying without explicit env vars silently runs production with publicly committed GitHub secrets — enabling complete JWT forgery, internal HMAC bypass, and credential decryption. Violates Absolute Rule 10 & OWASP ASVS V2/V6.
- **Root cause**: Developer convenience defaults were placed in the base production `application.yml` and `config.py`.
- **Recommended solution**: Remove all secret defaults from base `application.yml` and `config.py` (keep dev defaults strictly inside `application-local.yml` / `application-test.yml`), add fail-fast `SecretStartupValidator` in both Java & Python rejecting missing, short (<32 bytes), or placeholder secrets whenever `APEX_ENV != development/test`, and add AES-256-GCM key-versioned rotation (`v1:<ciphertext>`) + credential access auditing.
- **Files affected**: `backend/src/main/resources/application.yml`, `backend/src/main/java/com/apexai/platform/config/SecretStartupValidator.java`, `CryptoService.java`, `ai-engine/app/core/config.py`, `docker-compose.yml`, `docs/secrets-management.md`, `docs/credential-rotation.md`.
- **Tests required**: Startup failure tests with missing/weak/placeholder secrets in prod profile; key rotation decrypt-old / encrypt-new round-trip tests.
- **Verification criteria**: Booting with `APEX_ENV=production` and missing/placeholder secret fails fast with non-zero exit code.

---

### SEC-003 [P0 — Critical]: Cross-Tenant Query Starvation & Missing DB-Level Tenant Isolation (`VerificationController` & `AnalyticsAuditController`)
- **Existing behavior**: `test_executions`, `security_findings`, and `evaluation_results` lack an `organization_id` column. `VerificationController.java` calls global `findTop100ByOrderByCreatedAtDesc()` / `findTop200ByOrderByCreatedAtDesc()` and filters in-memory by `orgExecutionIds`. PostgreSQL Row-Level Security (RLS) is not enabled.
- **Problem**: High activity by Org B pushes Org A's records out of the global top 100/200 query window (noisy-neighbor data loss), performs cross-tenant full table scans, and lacks defense-in-depth PostgreSQL RLS. Zero negative cross-tenant integration tests exist.
- **Root cause**: `organization_id` was omitted from child verification tables during V4 migration design.
- **Recommended solution**: Add Flyway migration adding `organization_id NOT NULL` + composite indexes `(organization_id, created_at DESC)` to `test_executions`, `security_findings`, `evaluation_results`, `workflow_tasks`, `agent_messages`, `tool_calls`; add PostgreSQL RLS policies (`ENABLE ROW LEVEL SECURITY` with `current_setting('app.current_org_id', true)`); replace all global `findTop*` calls with tenant-scoped repository queries; add negative cross-tenant integration tests proving Org A receives `404` (never leaking existence via `403`) on Org B's executions, logs, repos, credentials, approvals, and evidence.
- **Files affected**: New Flyway migration `V6__tenant_isolation_and_rls.sql`, entities & repos, `VerificationController.java`, `AnalyticsAuditController.java`, new `CrossTenantIsolationIntegrationTest.java`.
- **Tests required**: Negative integration tests across every resource type proving Org A cannot read/mutate Org B data.
- **Verification criteria**: Zero cross-tenant repository methods remain; all negative isolation tests pass returning `404`.

---

### SEC-004 [P1 — High]: Authentication Hardening Gaps (BCrypt vs Argon2id, Refresh Token Reuse Detection, Login Lockout)
- **Existing behavior**: `SecurityConfig.java:87` uses `BCryptPasswordEncoder(12)`. `AuthService.java:141` revokes rotated refresh tokens, **but** if an attacker replays an already-revoked refresh token, it simply throws `401` without revoking the entire user's active token family. No per-account failed-login rate limiting or temporary lockout exists. `OrgRole` uses `ENGINEER` rather than `DEVELOPER` (Phase 2 specifies `OWNER`, `ADMIN`, `DEVELOPER`, `REVIEWER`, `VIEWER`).
- **Problem**: BCrypt is weaker against GPU/ASIC cracking than Argon2id (OWASP ASVS 5.0 prefers Argon2id); stolen refresh token replay doesn't auto-invalidate compromised sessions; credential stuffing / brute force is only protected by coarse IP-wide 180 RPM rate limit.
- **Root cause**: Baseline auth implemented standard JWT rotation without reuse-family tracking or lockout counters.
- **Recommended solution**: Upgrade `PasswordEncoder` to `Argon2PasswordEncoder` (with delegating password encoder for backward compatibility with existing BCrypt hashes), add `token_family_id` to `refresh_tokens` and revoke the whole family on revoked-token reuse + emit high-severity security audit event, implement per-email + per-IP login rate limit & exponential account lockout (`failed_login_attempts`, `locked_until`), and support `DEVELOPER` role cleanly (aliasing `ENGINEER` for backward compatibility).
- **Files affected**: `SecurityConfig.java`, `AuthService.java`, `OrgRole.java`, `UserEntity.java`, `RefreshTokenEntity.java`, Flyway migration, `pom.xml` (`bcprov-jdk18on` for Spring Security Argon2).
- **Tests required**: Argon2id hash verification, refresh token reuse family-revocation test, brute-force account lockout & audit log test.
- **Verification criteria**: Reusing a rotated refresh token invalidates all tokens in that family; 5 consecutive failed logins trigger lockout + `AUTH_LOCKOUT` audit event.

---

### SEC-005 [P1 — High]: Entity Serialization Risk & Lack of SSRF / Unified Tool Authorization Policy
- **Existing behavior**: `RepositoryController` manually sets `r.setEncryptedCredentialRef(null)` before returning `RepositoryEntity` (brittle — forgetting one endpoint leaks encrypted credentials). `RepositoryController.connect()` accepts arbitrary `cloneUrl` without SSRF validation (could point to `http://169.254.169.254/...` or `http://localhost:8080/...`). `ApexMcpGateway` validates agent tool allowlist, but does not verify `(org_id, execution_id, resource_owner, operation_risk)` centrally.
- **Problem**: Fragile secret protection via manual entity nulling; potential SSRF via malicious repository clone URLs; incomplete defense-in-depth authorization on MCP tools.
- **Root cause**: Missing DTO boundary and URL/SSRF validator.
- **Recommended solution**: Enforce DTO-only API responses (never include credential fields in DTOs), add strict HTTPS-only GitHub/allowlisted-host SSRF URL validator rejecting private/link-local/loopback IP ranges, and upgrade `ToolPermissionEnforcer` to validate `(agent_code, organization_id, execution_id, tool_name, resource_owner, risk_level, approval_token)`.
- **Files affected**: `RepositoryController.java`, new `SsrfUrlValidator.java`, `ai-engine/app/security/engine.py`, `ai-engine/app/mcp/gateway.py`.
- **Tests required**: SSRF block tests (`169.254.169.254`, `127.0.0.1`, `10.0.0.1`, `file://`), DTO non-leakage tests, unauthorized tool/org mismatch tests.
- **Verification criteria**: All SSRF payloads rejected with `400`; encrypted credential fields structurally absent from all response DTOs.

---

### SEC-006 [P1 — High]: Incomplete Software Supply Chain Security in CI/CD
- **Existing behavior**: `.github/workflows/ci.yml` runs Gitleaks only; no `permissions:` restriction block, no Semgrep SAST, no Trivy filesystem/container CVE scan, no OSV-Scanner, no Syft SBOM generation, no Cosign signing workflow, no Python lockfile.
- **Problem**: Vulnerable third-party dependencies, container OS CVEs, or insecure code changes can merge without automated supply-chain gates; GitHub Actions inherits overly broad default token permissions.
- **Root cause**: Initial CI workflow focused on fast unit build verification.
- **Recommended solution**: Harden `.github/workflows/ci.yml` with explicit least-privilege `permissions:`, add Semgrep SAST, Trivy FS & image scan with `CRITICAL,HIGH` failure gates, OSV-Scanner, Syft CycloneDX/SPDX SBOM generation with artifact upload, optional Cosign keyless signing on release tags, and pinned Python lockfile (`requirements.lock`).
- **Files affected**: `.github/workflows/ci.yml`, `ai-engine/requirements.lock`, `docs/supply-chain-security.md`.
- **Tests required**: Verify YAML schema, run local Bandit/security scan, confirm zero fabricated SLSA claims.
- **Verification criteria**: CI pipeline executes secret, SAST, dependency, container, and SBOM stages with explicit permissions and documented signing prerequisites.
