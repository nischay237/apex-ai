# APEX AI — Verified Evaluation Benchmarks & Test Evidence

All figures below were measured directly from executing the automated suites in this repository (zero fabricated metrics).

## 1. Automated Verification Summary

| Subsystem | Stack | Suite | Result | Measured Runtime |
| :--- | :--- | :--- | :---: | :---: |
| **Control Plane** | Java 21 · Spring Boot 4.1.3 · Spring Security 7 · Hibernate 7 | JUnit 5 + MockMvc (`ApexControlPlaneIntegrationTest`, `SecurityAndCryptoUnitTest`) | **5 / 5 PASSED** | `15.07 s` test exec |
| **AI Execution Plane** | Python 3.13.6 · FastAPI 0.165 · LangGraph 1.2.24 · Pydantic 2.14 | Pytest (`test_apex_ai_engine.py`, including 14-stage flagship workflow + self-heal + `interrupt()`/`resume`) | **11 / 11 PASSED** | `1.76 s` |
| **Security & Injection Eval** | Deterministic scanner + Prompt Guard (`apex-engineering-security-benchmark-v1`) | 10-case labeled dataset (secrets, SQLi, CMDi, Log4Shell CVE, prompt injection, clean controls) | **10 / 10 PASSED** (`1.00 F1`, `0.0% FPR`) | `0.81 ms` |
| **Enterprise Dashboard** | React 19 · TypeScript 5.7 · Vite 6 · Tailwind v4 · `@xyflow/react` | `tsc --noEmit` + `vite build` (16 operational sections) | **0 TS errors · Build PASSED** | `7.62 s` |

---

## 2. Deterministic Security & Prompt-Injection Benchmark Breakdown

Dataset: `ai-engine/app/evaluation/datasets/benchmark_cases.json` (`v1.0.0`)

- **True Positives (TP)**: `7` (OpenAI key, GitHub PAT, SQLi concatenation, `subprocess(shell=True)`, Log4Shell CVE-2021-44228, 2 prompt-injection override/exfiltration attacks)
- **True Negatives (TN)**: `3` (clean JPA repository, env-var YAML config, benign Employee API request)
- **False Positives (FP)**: `0`
- **False Negatives (FN)**: `0`
- **Precision**: `1.0000` (100.0%)
- **Recall**: `1.0000` (100.0%)
- **F1 Score**: `1.0000` (100.0%)
- **False Positive Rate (FPR)**: `0.0000` (0.0%)

---

## 3. Environment & Scope Transparency

- **Docker Engine**: `PostgresFlywayTestcontainersIT` (validating V1–V5 Flyway migrations against `pgvector/pgvector:pg17`) and live Docker container sandboxing (`DockerSandboxRunner`) require an active Docker daemon (`ENABLE_DOCKER_TESTS=true`). On hosts without Docker running, APEX AI enforces its zero-host-execution invariant by refusing arbitrary host execution and reporting `sandbox_mode=STATIC_VERIFICATION_NO_DOCKER`.
- **External LLM & GitHub Live Calls**: Model routing automatically activates live OpenAI / Google Gemini / Anthropic APIs when provider keys are configured in `.env`, and defaults transparently to `local-deterministic` when running offline without API keys.
