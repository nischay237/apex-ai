# APEX AI — Credential & Encryption Key Rotation Runbook

## 1. Zero-Downtime AES-256-GCM Key Rotation (Stored Repository Credentials)

APEX AI stores encrypted credentials in versioned format `<version>:<base64(iv || ciphertext)>` (`CryptoService`).

### Procedure
1. Generate a fresh 256-bit high-entropy key:
   ```bash
   openssl rand -base64 36
   ```
2. Update environment variables in your secret manager (Vault / AWS SM / GCP SM):
   - Set `APEX_CREDENTIAL_ENCRYPTION_KEY=<NEW_KEY_V2>`
   - Set `APEX_CREDENTIAL_ENCRYPTION_KEY_VERSION=v2`
   - Move the prior key into `APEX_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS=v1=<OLD_KEY_V1>`
3. Roll the Control Plane pods. Existing `v1:` credentials continue decrypting transparently while new writes encrypt under `v2:`.
4. Trigger re-encryption for each organization (requires `OWNER` or `ADMIN` JWT):
   ```bash
   curl -X POST https://api.apex.example/api/v1/repositories/credentials/rotate \
     -H "Authorization: Bearer $ADMIN_JWT"
   ```
   Verify `rotatedCount` and confirm `CREDENTIAL_KEY_ROTATION` appears in `/api/v1/audit-logs`.
5. Once all rows are re-encrypted to `v2:`, remove `v1` from `APEX_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS` and redeploy.

## 2. Internal Service HMAC Secret Rotation (`APEX_INTERNAL_SERVICE_SECRET`)
1. Drain in-flight workflow executions or schedule a short maintenance window.
2. Generate a new >= 32-byte random secret (`openssl rand -hex 32`).
3. Update `APEX_INTERNAL_SERVICE_SECRET` identically across Control Plane and AI Engine (and `SANDBOX_ORCHESTRATOR_SECRET` between AI Engine and Sandbox Orchestrator).
4. Restart services and verify `/api/v1/health/ready` returns `200 OK` and signed event delivery succeeds.

## 3. JWT Signing Secret Rotation (`APEX_JWT_SIGNING_SECRET`)
1. Rotate `APEX_JWT_SIGNING_SECRET` (access tokens have a short 15-minute TTL).
2. Existing refresh tokens remain hashed in PostgreSQL (`refresh_tokens.token_hash`), so active clients silently refresh new access tokens signed with the new key without re-entering passwords.
3. For emergency compromise, truncate active rows in `refresh_tokens` (`UPDATE refresh_tokens SET revoked_at = NOW() WHERE revoked_at IS NULL`) to force full re-authentication.
