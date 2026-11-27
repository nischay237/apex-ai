# Security Policy — APEX AI

## Supported Versions
| Version | Supported |
|---|---|
| `2.x` (`main`) | Yes (Active Enterprise Hardening) |
| `< 1.0` | No |

## Reporting a Vulnerability
Please **do not** open a public GitHub issue for security vulnerabilities, credential exposure, sandbox escapes, or cross-tenant isolation bypasses.

Report vulnerabilities privately via GitHub Security Advisories (`Security -> Advisories -> Report a vulnerability`) or email the repository maintainer directly. Include:
- Affected component (`backend/`, `ai-engine/`, `sandbox-orchestrator/`, `frontend/`, or `infra/`)
- Exact reproduction steps or proof-of-concept payload
- Estimated impact (e.g., cross-tenant data leak, RBAC bypass, prompt injection, container escape)

## Security Architecture References
- [OWASP ASVS 5.0 Verification Matrix](docs/owasp-asvs-5-verification.md)
- [Zero-Trust Sandbox Architecture](docs/sandbox-architecture.md)
- [Secrets Management & Key Rotation](docs/secrets-management.md)
- [Security Threat Model](docs/security-threat-model.md)
