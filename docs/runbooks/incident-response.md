# APEX AI — SRE Operational Runbooks

## Runbook 1: High API Latency & HikariCP Pool Exhaustion
- **Symptoms**: HTTP 503/504, p95 latency > 1500ms, `HikariPool - Connection is not available` after a staging or production rollout.
- **Correlation Steps**:
  1. Compare `deployment_records.commit_sha` against the timestamp of latency onset.
  2. Inspect Flyway schema migrations in the release for missing indexes or long table locks.
- **Authorized Remediation**:
  - Request `ADMIN` approval for `EXECUTE_RECOVERY` in APEX Approval Center, then execute `POST /api/v1/deployments/{id}/rollback`.

## Runbook 2: JWT Authentication 401/500 Spike
- **Symptoms**: Sudden spike in `401 Unauthorized` or `500 Internal Server Error` on protected endpoints after environment update.
- **Correlation Steps**:
  1. Verify `APEX_JWT_SIGNING_SECRET` length (>= 32 bytes) and `APEX_JWT_ISSUER` claim parity.
  2. Check `audit_events` for failed token refresh or signature mismatch spikes.
- **Authorized Remediation**:
  - Roll back environment secret mount or deployment digest after explicit `ADMIN` authorization.

## Runbook 3: Container OOMKilled (Exit Code 137)
- **Symptoms**: Repeated container restarts with exit code `137` under load.
- **Correlation Steps**:
  1. Inspect JVM `-XX:MaxRAMPercentage` setting and Kubernetes memory limits.
  2. Verify no unbounded in-memory caching was introduced in the correlated commit.
- **Authorized Remediation**:
  - Roll back to last healthy image tag and raise memory limit via approved manifest PR.
