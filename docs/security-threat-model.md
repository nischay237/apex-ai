# APEX AI — Security Architecture & Threat Model

## 1. Threat Model (STRIDE + OWASP Top 10 for LLM Applications)

| Threat ID | Category | Attack Vector | Concrete Mitigation in APEX AI |
| :--- | :--- | :--- | :--- |
| **T-01** | Arbitrary Code Execution (RCE) | Malicious or hallucinated build/test code runs on host machine | Zero host execution. All generated code compiles/tests inside ephemeral Docker containers: `--user 10001:10001`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--read-only`, `--tmpfs /tmp:rw,noexec,nosuid,size=256m`, `--network=none`, `--cpus=1.0`, `--memory=1024m`, `--pids-limit=128`, hard wall-clock kill timeout. |
| **T-02** | Indirect Prompt Injection (LLM01) | Malicious instructions embedded inside a GitHub issue, PR comment, or source file instruct an agent to exfiltrate secrets or open unauthorized PRs | Untrusted repo/issue data wrapped in explicit data-only delimiters; deterministic prompt-injection detector screens inputs before planning/tool dispatch; tool execution gated by static RBAC allowlist + Pydantic schema validation; consequential mutations require human approval outside the LLM loop. |
| **T-03** | Excessive Agency (LLM08) | Compromised or looping agent triggers PR spam, destructive git push, or production deploy | Hard least-privilege tool allowlists per department; branch protection prevents pushing to `main`/`master`; Control Plane enforces human approval gate + idempotency key verification before PR creation, staging deployment, or SRE recovery. |
| **T-04** | Sensitive Information Disclosure (LLM06) | API keys, DB credentials, or JWTs leak into prompts, generated code, logs, or Langfuse traces | Secrets stored encrypted at rest (AES-256-GCM envelope) and never injected into LLM prompts; pre-persistence and pre-telemetry redaction filter scrubs secret patterns + high-entropy tokens; Gitleaks runs deterministically on every diff before PR creation. |
| **T-05** | Cross-Tenant Data Leakage (RAG) | Embeddings from Org A retrieved during Org B's workflow | Mandatory `organization_id` + `repository_id` predicate injected at the SQL/retriever layer (not via prompt instructions); PostgreSQL queries parameterized and audited. |
| **T-06** | Denial of Wallet / Infinite Loops | Recursive fix loops or runaway tool calls exhaust LLM API budget | Reliability Engine enforces hard caps on `max_iterations`, `max_tool_calls`, `token_budget`, `budget_usd`, and `timeout_seconds` per execution + per-organization monthly budget limits + Redis API rate limiting. |
| **T-07** | Supply Chain & Vulnerable Dependencies | Generated code introduces CVEs or insecure patterns (SQLi, hardcoded JWT secret, weak hashing) | Deterministic scanner suite inside isolated scanner container: **Semgrep** / **Bandit** (SAST), **Gitleaks** (secrets), **Trivy** / **OSV-Scanner** (Maven/Python/npm CVEs). Critical findings automatically fail the security gate. |
| **T-08** | Forged Internal Requests / Approval Bypass | Attacker calls AI Engine directly to bypass Control Plane RBAC or forge an approval | AI Engine binds on private Docker network only; all Control Plane <-> AI Engine REST calls require HMAC-SHA256 service authentication + timestamp replay window; approval decisions are signed by Control Plane and verified against PostgreSQL before mutating GitHub/staging. |

---

## 2. Role-Based Access Control (RBAC) Matrix

| Permission | `VIEWER` | `ENGINEER` | `REVIEWER` | `ADMIN` | `OWNER` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| View dashboards, traces, reports, audit logs | Yes | Yes | Yes | Yes | Yes |
| Create/run workflows on authorized projects | No | Yes | Yes | Yes | Yes |
| Manage repositories & agent configurations | No | No | No | Yes | Yes |
| Approve `CREATE_PR` requests | No | No | Yes | Yes | Yes |
| Approve `DEPLOY_STAGING` & `EXECUTE_RECOVERY` | No | No | No | Yes | Yes |
| Manage organization members, budgets & credentials | No | No | No | No | Yes |

---

## 3. Least-Privilege Agent Tool Allowlist

| Agent Department | Allowed Tools (MCP / Internal) | Explicitly Forbidden |
| :--- | :--- | :--- |
| **Orchestrator** | `rag.search`, `workflow.plan`, `task.delegate` | Any file write, shell/sandbox exec, GitHub write, deploy |
| **Software Engineering** | `rag.search`, `workspace.read_file`, `workspace.write_file`, `workspace.git_diff`, `github.create_pr` *(approval-gated)* | Container deploy, host shell, direct push to `main`, approval mutation |
| **QA & Testing** | `workspace.read_file`, `workspace.write_test_file`, `sandbox.run_tests`, `sandbox.read_coverage` | Modifying production app files directly without SWE handoff, GitHub write, deploy |
| **Security** | `workspace.read_file`, `scanner.semgrep`, `scanner.gitleaks`, `scanner.trivy`, `scanner.bandit` | Any write to workspace, GitHub write, deploy |
| **DevOps** | `workspace.read_file`, `sandbox.docker_build`, `deploy.validate_config`, `deploy.staging` *(approval-gated)*, `deploy.rollback` *(approval-gated)* | Modifying app business logic, auto-deploying to production |
| **SRE** | `telemetry.query_logs`, `telemetry.query_metrics`, `rag.search_runbooks`, `recovery.execute` *(approval-gated)* | Source code edits, unapproved restarts/rollbacks |
| **Evaluation** | `workspace.read_file`, `eval.run_deterministic`, `eval.run_deepeval`, `eval.compare_baseline` | Any external write or mutation |
