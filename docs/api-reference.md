# APEX AI — REST API Reference

Interactive OpenAPI 3 / Swagger UI is served at `http://localhost:8080/swagger-ui.html` and raw JSON spec at `/v3/api-docs`.

## Standardized API Envelope & Correlation Headers

Every JSON response from the Control Plane uses a consistent `ApiResponse<T>` envelope:

```json
{
  "success": true,
  "data": {},
  "error": null,
  "traceId": "trace-9c12ab34de56f789"
}
```

On errors (`4xx` / `5xx`):

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "fieldErrors": { "email": "must be a well-formed email address" }
  },
  "traceId": "trace-9c12ab34de56f789"
}
```

- **Correlation / Trace ID**: Clients may pass `X-Trace-Id` or `X-Correlation-Id` (`[A-Za-z0-9\-_]{8,64}`); otherwise a unique trace ID is generated, bound to SLF4J MDC structured JSON logs, forwarded to the AI Engine, and echoed in both the `X-Trace-Id` header and `traceId` body field.
- **Pagination**: Collection endpoints accept `?page=0&size=50` (clamped `1..200`) and return `PageResponse<T>`:
  ```json
  { "items": [], "page": 0, "size": 50, "totalElements": 1, "totalPages": 1, "hasNext": false }
  ```
- **DTO Isolation**: Zero raw JPA entities or encrypted credential payloads are ever serialized directly in HTTP responses.

## Health & Readiness (`/api/v1/health`)
- `GET /api/v1/health` — Liveness + database & AI Engine connectivity snapshot.
- `GET /api/v1/health/ready` — Readiness probe executing `SELECT 1` against the primary database (`200 OK` or `503 Service Unavailable`).

## Authentication & RBAC (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Register user, create Organization (`OWNER`), seed specialist agents & default workflow, return JWT access + rotating refresh token (rate-limited via dedicated auth bucket).
- `POST /api/v1/auth/login` — Authenticate credentials (rate-limited via dedicated auth bucket).
- `POST /api/v1/auth/refresh` — Rotate refresh token (revokes prior token immediately).
- `POST /api/v1/auth/logout` — Revoke refresh token and record audit event.
- `GET /api/v1/auth/me` — Active principal and `OrganizationDto`.
- `GET /api/v1/auth/organization/members` — Organization RBAC roster (`MemberDto`).
- `PATCH /api/v1/auth/organization/settings` — Update organization name/budget (`ADMIN+`).

## Projects, Repositories & Agents
- `GET /api/v1/projects?page=0&size=50`, `POST /api/v1/projects`, `GET /api/v1/projects/{id}`, `DELETE /api/v1/projects/{id}`
- `GET /api/v1/repositories?page=0&size=50`, `POST /api/v1/repositories` (`RepositoryDto` exposes `hasStoredCredential: boolean` only — never encrypted or raw tokens)
- `DELETE /api/v1/repositories/{id}/credential` — Clear stored repository credentials (`ADMIN+`, audited)
- `POST /api/v1/repositories/{id}/index`, `POST /api/v1/repositories/{id}/search`
- `GET /api/v1/agents`, `GET/POST /api/v1/agents/{agentId}/configs` (prompt-versioned agent configs, `ADMIN+`)

## Workflows, Executions & Live SSE
- `GET /api/v1/workflows?projectId=&page=0&size=50`, `POST /api/v1/workflows`, `PUT /api/v1/workflows/{id}`
- `GET /api/v1/executions?page=0&size=50`, `POST /api/v1/executions` (supports `Idempotency-Key` header)
- `GET /api/v1/executions/{id}` (`ExecutionDetailDto` — full execution + tasks, messages, tool calls, tests, security, evals, approvals, deployments, tokens)
- `GET /api/v1/executions/{id}/stream` (`text/event-stream` SSE live updates)
- `POST /api/v1/executions/{id}/cancel`
- `POST /api/v1/internal/events` (HMAC-SHA256 authenticated Control Plane sink from AI Engine)

## Approvals, Verification, Operations & Analytics
- `GET /api/v1/approvals?status=&page=0&size=50`, `POST /api/v1/approvals/{id}/decision` (`REVIEWER+` for PR; `ADMIN+` for staging deploy & recovery)
- `GET /api/v1/tests?page=0&size=50`, `GET /api/v1/security/findings?page=0&size=50`, `GET /api/v1/evaluations?page=0&size=50` (strictly tenant-scoped by organization executions)
- `GET /api/v1/deployments?page=0&size=50`, `POST /api/v1/deployments/{id}/rollback` (`ADMIN+` + verified approval)
- `GET/POST /api/v1/incidents`, `POST /api/v1/incidents/{id}/investigate`, `POST /api/v1/incidents/{id}/resolve`
- `GET /api/v1/analytics/overview`, `GET /api/v1/analytics/costs`, `GET /api/v1/analytics/traces?page=0&size=50`, `GET /api/v1/audit-logs?page=0&size=50`
