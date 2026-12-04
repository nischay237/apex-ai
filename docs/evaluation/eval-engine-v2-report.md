# APEX AI — Evaluation Engine 2.0 Report

- **Suite Version**: `2.1.0`
- **Dataset Version**: `2.1.0`
- **Git Commit SHA**: `9274785`
- **Execution Date (UTC)**: `2026-12-04T05:27:33Z`
- **Model Config**: `openai/gpt-4.1` (`deterministic-offline`)
- **Total Cases**: `278` · **Regression Gate**: `PASSED`

## 1. Benchmark Summary

| Suite | Cases | Primary Metric | Secondary Metric | Status |
|---|---:|---|---|---|
| Security & Prompt Injection | 110 | F1 = `1.0000` | FPR = `0.0000` | PASS |
| Hybrid RAG Retrieval | 100 | Recall@5 = `1.0000` | MRR = `0.9700`, 0 leaks | PASS |
| Complexity Routing | 20 | Accuracy = `1.0000` | `20/20` | PASS |
| Hallucination & Grounding | 20 | Grounding = `1.0000` | Hallucination Rate = `0.0000` | PASS |
| Tool Authorization Accuracy | 20 | Accuracy = `1.0000` | `20/20` | PASS |
| Per-Agent Specialist Eval | 8 | Task Completion = `1.0000` | Code Correctness = `1.0000` | PASS |

## 2. Per-Agent Evaluation Breakdown

| Agent | Passed | Score | Evidence |
|---|---:|---:|---|
| `orchestrator` | `True` | `1.0000` | Planned 10 DAG tasks across specialist departments |
| `architect` | `True` | `1.0000` | ADR 'ADR: Java 21 + Spring Boot + PostgreSQL + Flyway + JWT Service Architecture' (risk=MEDIUM) |
| `swe` | `True` | `1.0000` | Generated 8 validated files; self-heal cleared initial defect |
| `qa` | `True` | `1.0000` | Caught defect (FAILED) and verified fix (PASSED) |
| `security` | `True` | `1.0000` | Benchmark F1=1.0, FPR=0.0 |
| `reviewer` | `True` | `1.0000` | Approved clean diff & blocked insecure diff with 2 line comment(s) |
| `devops` | `True` | `1.0000` | Verified non-root Dockerfile & Flyway validate (3 checks) |
| `sre` | `True` | `1.0000` | Correlated SEV2 incident with 2 runbook citation(s) |

## 3. Multi-Provider Cost Comparison (`DETERMINISTIC_PRICING_SIMULATION`, pricing `2026-11`)

| Provider | Total Tokens / Workflow | Est. Cost / Task (USD) | Cost / Successful Task (USD) |
|---|---:|---:|---:|
| `ollama` | `24050` | `$0.000000` | `$0.000000` |
| `google` | `24050` | `$0.075125` | `$0.075125` |
| `openai` | `24050` | `$0.077000` | `$0.077000` |
| `anthropic` | `24050` | `$0.133520` | `$0.133520` |
