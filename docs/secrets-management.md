# APEX AI — Secret Management Architecture

## Principles
1. **Zero Hardcoded Production Secrets**: Base `application.yml`, `docker-compose.yml`, and `ai-engine/app/core/config.py` contain **no default production credentials**. Docker Compose uses `${VAR:?error}` fail-fast expansion so missing secrets abort startup immediately.
2. **Fail-Fast Startup Validation**:
   - **Control Plane (Java)**: `SecretStartupValidator` runs via `@PostConstruct` and verifies `APEX_JWT_SIGNING_SECRET`, `APEX_INTERNAL_SERVICE_SECRET`, and `APEX_CREDENTIAL_ENCRYPTION_KEY`:
     - Rejects empty/missing secrets in every environment.
     - Enforces minimum 32-character length.
     - In non-local/non-test environments (`staging`, `production`), rejects known placeholder markers (`change-me`, `replace-with`, `apex-dev-`, `default-secret`, etc.) AND enforces cryptographic separation (all three keys must be distinct).
   - **AI Engine (Python)**: `validate_runtime_secrets()` enforces identical rules for `APEX_INTERNAL_SERVICE_SECRET` and `SANDBOX_ORCHESTRATOR_SECRET` at FastAPI bootstrap.
3. **Envelope-Versioned Encryption at Rest**:
   - Repository PATs and external provider credentials are encrypted with **AES-256-GCM** using a unique 96-bit random IV per write and prefixed with the active key version (`v1:<base64(iv || ct)>`).
   - DTOs (`RepositoryDto`) expose only `hasStoredCredential: boolean` and never return plaintext or ciphertext.
4. **Log & Error Redaction**:
   - `SecretRedactor` strips OpenAI (`sk-...`), GitHub (`ghp_...`/`gho_...`), AWS (`AKIA...`), Bearer tokens, and DB URI passwords before persisting tool calls, messages, stdout tails, or error descriptions.
5. **External Secret Providers**:
   - The `SecretProvider` abstraction (`EnvSecretProvider` default) integrates cleanly with Kubernetes External Secrets Operator, HashiCorp Vault Agent Injector, AWS Secrets Manager, or GCP Secret Manager via environment injection.
6. **SSRF & Credential-in-URL Prevention**:
   - `SsrfUrlValidator` blocks non-HTTPS schemes, embedded URL credentials (`https://user:pass@...`), loopback, RFC-1918 private subnets, and cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`) before storing any repository clone URL.
