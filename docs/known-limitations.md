# APEX AI — Known Limitations & Honest Verification Boundaries

This document transparently lists features that depend on external infrastructure or were not executed live on this Windows developer workstation.

| Area | Current Status | Explicit Constraint / Requirement for Production |
|---|---|---|
| **Docker / gVisor Container Runtime** | Implemented (`sandbox-orchestrator/` + `seccomp-sandbox.json` + 13/13 policy & escape tests passed) | Docker Desktop / containerd / gVisor (`runsc`) is **not installed on this Windows host**. Live container spawning (`DOCKER_ORCHESTRATOR_ISOLATED`) and `PostgresFlywayTestcontainersIT` execute on Linux CI / Kubernetes worker nodes. |
| **PostgreSQL 17 RLS & `pgvector` HNSW** | Implemented (`V1`–`V12` Flyway migrations + `build_pgvector_hybrid_sql()`) | Local Maven tests run against H2 PostgreSQL-compatibility mode (`application-test.yml`). Runtime verification of PostgreSQL RLS enforcement (`SET LOCAL apex.current_org_id`) and HNSW index latency requires a live PostgreSQL 17 instance. |
| **External LLM Providers, GitHub Live PRs & Cluster Rollouts** | Implemented (OpenAI, Anthropic, Google Gemini, Ollama adapters + GitHub REST PR client + Approval-Gated Release) | Without live credentials (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`, `GITHUB_TOKEN`, `STAGING_CLUSTER_URL`), the platform runs honestly in `local-deterministic` / `LOCAL_GIT_BRANCH` mode or reports `NOT_CONFIGURED` and never fabricates external results. |
| **k6 & Playwright Full-Stack Runs** | Playwright UI E2E verified locally (**3/3 passed**, 1 live-API smoke skips cleanly offline); `k6` scripts authored (`perf/k6/*.js`) | `k6` CLI binary and a running full Docker Compose stack are not present on this Windows host; local concurrent load performance was verified via `perf/run_live_load_test.py` (`700` ASGI requests, `0%` error rate). |
| **External TLS / mTLS & Vault KMS** | Documented & abstracted (`SecretProvider`, Ingress TLS, HMAC-SHA256 internal signing) | Cluster-level TLS termination, cert-manager / Istio mTLS, and HashiCorp Vault / AWS Secrets Manager bindings must be provisioned in target cloud environments. |
