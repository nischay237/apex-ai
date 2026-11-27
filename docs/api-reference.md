# APEX AI — REST API Reference

Interactive OpenAPI 3 / Swagger UI is served at `http://localhost:8080/swagger-ui.html` and raw JSON spec at `/v3/api-docs`.

## Authentication & RBAC (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Register user, create Organization (`OWNER`), seed 7 specialist agents & default 14-stage workflow, return JWT access + rotating refresh token.
- `POST /api/v1/auth/login` — Authenticate with BCrypt-verified credentials.
- `POST /api/v1/auth/refresh` — Rotate refresh token (revokes prior token immediately).
- `POST /api/v1/auth/logout` — Revoke refresh token and record audit event.
- `GET /api/v1/auth/me` — Active principal and organization details.
- `GET /api/v1/auth/organization/members` — Organization RBAC roster.
- `PATCH /api/v1/auth/organization/settings` — Update organization name/budget (`ADMIN+`).

## Projects, Repositories & Agents
- `GET/POST /api/v1/projects`, `GET/DELETE /api/v1/projects/{id}`
- `GET/POST /api/v1/repositories`, `POST /api/v1/repositories/{id}/index`, `POST /api/v1/repositories/{id}/search`
- `GET /api/v1/agents`, `GET/POST /api/v1/agents/{agentId}/configs` (prompt-versioned agent configs, `ADMIN+`)

## Workflows, Executions & Live SSE
- `GET/POST /api/v1/workflows`, `PUT /api/v1/workflows/{id}`
- `GET/POST /api/v1/executions` (supports `Idempotency-Key` header)
- `GET /api/v1/executions/{id}` (full execution + tasks, messages, tool calls, tests, security, evals, approvals, deployments, tokens)
- `GET /api/v1/executions/{id}/stream` (`text/event-stream` SSE live updates)
- `POST /api/v1/executions/{id}/cancel`
- `POST /api/v1/internal/events` (HMAC-SHA256 authenticated Control Plane sink from AI Engine)

## Approvals, Verification, Operations & Analytics
- `GET /api/v1/approvals`, `POST /api/v1/approvals/{id}/decision` (`REVIEWER+` for PR; `ADMIN+` for staging deploy & recovery)
- `GET /api/v1/tests`, `GET /api/v1/security/findings`, `GET /api/v1/evaluations`
- `GET /api/v1/deployments`, `POST /api/v1/deployments/{id}/rollback` (`ADMIN+` + verified approval)
- `GET/POST /api/v1/incidents`, `POST /api/v1/incidents/{id}/investigate`, `POST /api/v1/incidents/{id}/resolve`
- `GET /api/v1/analytics/overview`, `GET /api/v1/analytics/costs`, `GET /api/v1/analytics/traces`, `GET /api/v1/audit-logs`
