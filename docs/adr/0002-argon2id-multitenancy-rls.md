# ADR-0002: Argon2id Password Hashing, Refresh Token Family Reuse Detection & PostgreSQL RLS

- **Status**: Accepted & Implemented (Phase 2)
- **Context**: Multi-tenant enterprise platforms face credential stuffing, refresh-token theft, and cross-tenant IDOR risks.
- **Decision**:
  1. Upgrade password hashing to `Argon2PasswordEncoder` (Argon2id via BouncyCastle) wrapped in `DelegatingPasswordEncoder` while preserving transparent login compatibility for legacy BCrypt hashes.
  2. Enforce 5-attempt persistent account lockout (`15 min`) using `noRollbackFor = ApiException.class` so lockout counters and security audit events commit even when returning `401`.
  3. Track `token_family_id` across rotated refresh tokens; presenting an already-revoked token revokes the entire family and records `SECURITY_REFRESH_TOKEN_REUSE`.
  4. Add direct `organization_id` columns on verification child tables (`test_executions`, `security_findings`, `evaluation_results`) plus PostgreSQL Row-Level Security policies (`V7`) as database-layer defense in depth.
- **Consequences**: Verified via `AuthSecurityIntegrationTest` (4/4) and `CrossTenantIsolationIntegrationTest` (11 negative `404` checks, 0 leaked records).
