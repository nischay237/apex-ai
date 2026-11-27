# APEX AI — Flagship Demonstration & Local Walkthrough Guide

## Flagship End-to-End Scenario

**Prompt**:
> *"Build an employee management REST API using Spring Boot, PostgreSQL and JWT authentication."*

### Step-by-Step Verification Flow

1. **Bootstrap & Auth**: Sign up on the APEX AI Dashboard (`POST /api/v1/auth/register`). Spring Security 7 + Nimbus JOSE issues a short-lived access JWT and a rotating refresh token, initializes the Organization (`OWNER` role), seeds all **7 specialist agent departments** with versioned prompts and least-privilege MCP tool allowlists, and creates the default 14-stage Autonomous SWE workflow.
2. **Submit Engineering Task**: In **Execution Monitor**, submit the prompt with an explicit `Idempotency-Key` header (`POST /api/v1/executions`). Submitting the same key twice safely returns the existing execution without duplicating agent runs.
3. **Stages 1–4 (Planning & RAG)**:
   - Central Orchestrator decomposes requirements (`RequirementSpec`) and constructs a DAG `ExecutionPlan`.
   - Software Engineering Agent queries the **Hybrid RAG Engine** (`pgvector` HNSW + PostgreSQL `tsvector` with `organization_id` + `repository_id` ACL predicates) and builds a typed `ImplementationPlan`.
4. **Stages 5–6 (Isolated Generation & Self-Healing Sandbox Tests)**:
   - SWE Agent generates the Employee Management Spring Boot service (`pom.xml`, non-root `Dockerfile`, `V1__create_employees.sql`, `Employee.java`, `JwtSecurityConfig.java`, `EmployeeController.java`, `EmployeeControllerTest.java`) inside an isolated workspace directory with path-traversal guards.
   - QA Agent executes verification via `DockerSandboxRunner` (non-root `10001:10001`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--read-only`, `--network=none`). On test failure, QA diagnoses root cause and LangGraph routes back to SWE for bounded self-healing repair (`fix_attempts <= 3`).
5. **Stages 7–8 (Security Scanners & Quality Evaluation)**:
   - Security Agent runs deterministic secret scanning (Gitleaks rules), SAST (Semgrep/Bandit), CVE dependency checks, and prompt-injection checks. Any `CRITICAL` finding blocks progression.
   - Evaluation Agent scores `test_pass_rate`, `security_gate_compliance`, and `requirement_artifact_completeness` against regression baselines.
6. **Stage 9 (Human-in-the-Loop Approval)**:
   - LangGraph pauses at a persistent checkpoint using `interrupt()`.
   - Reviewer inspects the unified diff in **Code Review**, test logs in **Test Results**, security scan in **Security Center**, and approves in **Approval Center** (`POST /api/v1/approvals/{id}/decision`).
7. **Stages 10–14 (Guarded PR, Staging Deploy, Health & SRE)**:
   - Control Plane sends an HMAC-SHA256 signed resume command to the AI Engine.
   - SWE opens an idempotent Pull Request via MCP (`github.create_pr`).
   - DevOps validates Dockerfile non-root/Flyway config and deploys staging.
   - SRE monitors health probes; if an anomaly occurs, it correlates the deployment commit SHA, retrieves matched operational runbooks via RAG, and requests `ADMIN`-approved `EXECUTE_RECOVERY` rollback.

---

## Running Locally

### Option A: Full Docker Stack (Recommended)
```bash
cp .env.example .env
# Core stack (PostgreSQL+pgvector, Redis, Kafka KRaft, Backend, AI Engine, Frontend)
docker compose up -d --build

# Optional: add Langfuse v3 + OpenTelemetry Collector + Prometheus + Grafana
docker compose --profile observability up -d
```

### Option B: Local Dev Without Docker
```bash
# 1. Start AI Engine (Python 3.13)
cd ai-engine && python -m venv .venv && .venv/Scripts/activate
pip install -e ".[dev]"
uvicorn app.main:app --port 8000

# 2. Start Control Plane (Java 21 + Spring Boot 4.1.3 local H2 profile)
cd backend && mvn spring-boot:run -Dspring-boot.run.profiles=local

# 3. Start Enterprise Dashboard (React 19 + Vite + Tailwind v4)
cd frontend && npm install --legacy-peer-deps && npm run dev
```

Open `http://localhost:5173` (Dashboard) and `http://localhost:8080/swagger-ui.html` (OpenAPI 3 Docs).
