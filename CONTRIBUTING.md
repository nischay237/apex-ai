# Contributing to APEX AI

Thank you for contributing to **APEX AI — Autonomous Software Engineering & Operations Platform**.

## Engineering Standards
1. **No Fake Telemetry or Mocked Security Results**: Never fabricate passing test runs, fake metrics, or fake security scans. Report unexecuted checks honestly using the 6-state Evidence Center taxonomy.
2. **Zero Hardcoded Secrets**: Never commit API keys, JWT secrets, HMAC keys, or database passwords.
3. **Preserve Isolation Invariants**:
   - Never mount `/var/run/docker.sock` into `ai-engine`.
   - Never execute untrusted generated code directly on the host OS.
   - Never allow the Software Engineering agent to self-approve its own changeset.
   - Never auto-deploy unapproved code to production.

## Local Verification Commands (Required Before Opening a PR)
```bash
# 1. Control Plane (Java 21 + Spring Boot 4.1.3)
cd backend && ./mvnw -B test

# 2. AI Execution Plane + 278-Case Evaluation Regression Gate
cd ai-engine && pytest -v

# 3. Sandbox Orchestrator (11-Vector Container Escape Suite)
cd sandbox-orchestrator && pytest tests/test_sandbox_security.py -v

# 4. Enterprise Frontend (TypeScript + Unit Tests + Vite Build)
cd frontend && npm run typecheck && npm test && npm run build

# 5. Flagship + 9 Failure Demonstrations
python scripts/run_flagship_and_failure_demo.py
```
