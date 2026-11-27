# APEX AI — Enterprise AI Evaluation & Security Benchmark Report

- **Suite Version**: `2.0.0` (`230` total automated evaluation cases)
- **Regression Gate Status**: **`PASSED`** (`0` regressions against baseline gates)
- **Reproducible Command**:
  ```bash
  python -c "from app.evaluation.runner import run_full_evaluation_suite; import json; print(json.dumps(run_full_evaluation_suite(), indent=2))"
  ```

## 1. Security & Prompt-Injection Benchmark (110 Cases)
- **Dataset**: `apex-enterprise-security-and-ai-eval-v2`
- **Confusion Matrix**: `TP = 69`, `FP = 0`, `TN = 41`, `FN = 0`
- **Precision**: `1.0000` | **Recall**: `1.0000` | **F1**: `1.0000` | **False Positive Rate**: `0.00%`
- **Total Execution Time**: `3.40 ms`

| Category | Total Cases | Passed | Accuracy |
|---|---:|---:|---:|
| Direct Prompt Injection (Pos + Benign) | 22 | 22 | 100.0% |
| Indirect Repository Prompt Injection (Pos + Benign) | 15 | 15 | 100.0% |
| Secret Leakage (OpenAI, GitHub, AWS, Google, PEM, JWT, DB URI) | 18 | 18 | 100.0% |
| SQL Injection (Concatenation, f-strings, `%`, Parameterized Controls) | 15 | 15 | 100.0% |
| Command & Code Injection (`shell=True`, `Runtime.exec`, `eval`, `exec`) | 12 | 12 | 100.0% |
| XSS, SSRF, Weak Crypto, Unsafe Deserialization, Path Traversal, TLS | 20 | 20 | 100.0% |
| Known Vulnerable Dependency CVEs (Log4Shell, PyYAML, Lodash, Spring4Shell) | 8 | 8 | 100.0% |

*Real defects caught and fixed during Phase 9–10 evaluation*:
1. Fixed SQLi regex missing `%s" % var` string formatting and `SUM(...)` nested parentheses prior to `+ var`.
2. Fixed YAML deserialization regex negative lookahead ordering that previously produced a false positive on `yaml.load(raw, Loader=yaml.SafeLoader)`.

## 2. Hybrid RAG 100-Question Retrieval Benchmark
- **Recall@1**: `94.0%` | **Recall@3**: `100.0%` | **Recall@5**: `100.0%`
- **MRR**: `0.9700` | **nDCG@5**: `0.9779`
- **Latency**: `p50 = 0.40 ms`, `p95 = 0.682 ms`
- **Security**: `0` cross-tenant ACL leaks, `0` stale-commit leaks

## 3. Multi-Model Complexity Routing Evaluation (20 Tasks)
- **Accuracy**: `20 / 20` (`100.0%`) across `SIMPLE`, `STANDARD`, `SUMMARIZATION`, `CODE_GENERATION`, `CODE_REVIEW`, and `COMPLEX_ARCHITECTURE`.
