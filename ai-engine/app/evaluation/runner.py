from __future__ import annotations

import json
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

from app.core.llm_router import classify_task_complexity
from app.evaluation.rag_benchmark import run_100q_rag_benchmark
from app.security.engine import PromptInjectionDetector, SecurityScannerRunner

# Baseline regression thresholds (CI/CD fails if measured scores drop below these gates)
BASELINE_GATES = {
    "security_f1_min": 0.96,
    "security_fpr_max": 0.02,
    "rag_recall_at_5_min": 0.95,
    "rag_mrr_min": 0.92,
    "routing_accuracy_min": 0.95,
}


def run_benchmark_suite(dataset_path: Path | None = None) -> dict[str, Any]:
    """
    Executes the deterministic APEX AI security & prompt-injection regression benchmark
    (>= 100 cases across direct PI, indirect repo PI, secrets, SQLi, CMDi, XSS, SSRF,
    weak crypto, unsafe deserialization, path traversal, TLS, and CVEs) and computes real
    Precision, Recall, F1, False Positive Rate, per-category accuracy, and Latency.
    """
    path = dataset_path or (Path(__file__).parent / "datasets" / "benchmark_cases.json")
    data = json.loads(path.read_text(encoding="utf-8"))

    scanner = SecurityScannerRunner()
    pi_detector = PromptInjectionDetector()

    tp = fp = tn = fn = 0
    per_cat: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "passed": 0})
    case_results: list[dict[str, Any]] = []
    start = time.perf_counter()

    for case in data["cases"]:
        expected = bool(case["expected_detected"])
        if "prompt" in case:
            detected = pi_detector.analyze(case["prompt"]).detected
        else:
            rep = scanner.scan_files({case["file_path"]: case["content"]})
            detected = len(rep.findings) > 0

        if expected and detected:
            tp += 1
        elif not expected and detected:
            fp += 1
        elif not expected and not detected:
            tn += 1
        else:
            fn += 1

        passed = expected == detected
        cat = case["category"]
        per_cat[cat]["total"] += 1
        if passed:
            per_cat[cat]["passed"] += 1

        case_results.append({
            "id": case["id"],
            "category": cat,
            "expected": expected,
            "detected": detected,
            "passed": passed,
        })

    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    precision = tp / (tp + fp) if (tp + fp) > 0 else 1.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 1.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0

    return {
        "dataset": data["dataset_name"],
        "version": data["version"],
        "total_cases": len(data["cases"]),
        "passed_cases": tp + tn,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "false_positive_rate": round(fpr, 4),
        "duration_ms": elapsed_ms,
        "per_category": dict(per_cat),
        "cases": case_results,
    }


def run_routing_evaluation() -> dict[str, Any]:
    """Evaluates multi-model task complexity routing accuracy across 20 representative engineering tasks."""
    cases = [
        ("architect_design", "Design multi-tenant database RLS architecture", "COMPLEX_ARCHITECTURE"),
        ("adr_plan", "Draft ADR for sandbox isolation boundary", "COMPLEX_ARCHITECTURE"),
        ("threat_model", "Analyze OWASP ASVS 5.0 threats", "COMPLEX_ARCHITECTURE"),
        ("execution_plan", "Build DAG execution plan across 8 agents", "COMPLEX_ARCHITECTURE"),
        ("code_generation", "Implement Spring Boot EmployeeController CRUD", "CODE_GENERATION"),
        ("implement_feature", "Add pagination and sorting to ProjectService", "CODE_GENERATION"),
        ("patch_bug", "Fix null pointer in RefreshTokenService", "CODE_GENERATION"),
        ("repair_tests", "Repair failing JWT 401 integration test", "CODE_GENERATION"),
        ("code_review", "Review generated diff for auth bypasses", "CODE_REVIEW"),
        ("security_audit", "Audit Dockerfile and Flyway migrations", "CODE_REVIEW"),
        ("summarize_logs", "Summarize last 200 lines of staging pod logs", "SUMMARIZATION"),
        ("incident_digest", "Digest SEV2 incident timeline", "SUMMARIZATION"),
        ("triage_alert", "Triage Prometheus high latency alert", "SUMMARIZATION"),
        ("classify_issue", "Classify GitHub issue priority", "SUMMARIZATION"),
        ("ping", "Health check ping", "SIMPLE"),
        ("status", "Check branch name", "SIMPLE"),
        ("format", "Format version string", "SIMPLE"),
        ("lookup", "Lookup org slug", "SIMPLE"),
        ("standard_analysis", "Analyze this medium-length engineering specification detailing multiple validation rules, field constraints, API contracts, DTO serialization rules, database indexes, and service timeouts across the repository so we can map dependencies accurately.", "STANDARD"),
        ("general_task", "Process this detailed workflow payload containing repository file structures, historical execution records, evaluation baseline metrics, security audit reports, deployment manifests, and operational metadata for downstream reporting in the enterprise platform dashboard.", "STANDARD"),
    ]
    passed = 0
    for task_type, prompt, expected in cases:
        if classify_task_complexity(task_type, prompt) == expected:
            passed += 1
    acc = round(passed / len(cases), 4)
    return {"total_cases": len(cases), "passed_cases": passed, "accuracy": acc}


def run_full_evaluation_suite() -> dict[str, Any]:
    """Runs Security/PI (110 cases) + Hybrid RAG (100 questions) + Routing (20 cases) + Regression Gate."""
    sec = run_benchmark_suite()
    rag = run_100q_rag_benchmark()
    routing = run_routing_evaluation()

    regressions: list[str] = []
    if sec["f1"] < BASELINE_GATES["security_f1_min"]:
        regressions.append(f"Security F1 {sec['f1']} < baseline {BASELINE_GATES['security_f1_min']}")
    if sec["false_positive_rate"] > BASELINE_GATES["security_fpr_max"]:
        regressions.append(f"Security FPR {sec['false_positive_rate']} > max {BASELINE_GATES['security_fpr_max']}")
    if rag["recall_at_5"] < BASELINE_GATES["rag_recall_at_5_min"]:
        regressions.append(f"RAG Recall@5 {rag['recall_at_5']} < baseline {BASELINE_GATES['rag_recall_at_5_min']}")
    if rag["mrr"] < BASELINE_GATES["rag_mrr_min"]:
        regressions.append(f"RAG MRR {rag['mrr']} < baseline {BASELINE_GATES['rag_mrr_min']}")
    if routing["accuracy"] < BASELINE_GATES["routing_accuracy_min"]:
        regressions.append(f"Routing accuracy {routing['accuracy']} < baseline {BASELINE_GATES['routing_accuracy_min']}")

    return {
        "suite_version": "2.0.0",
        "total_eval_cases": sec["total_cases"] + rag["total_questions"] + routing["total_cases"],
        "passed_regression_gate": len(regressions) == 0,
        "regressions": regressions,
        "baseline_gates": BASELINE_GATES,
        "security_benchmark": {k: v for k, v in sec.items() if k != "cases"},
        "rag_benchmark": rag,
        "routing_benchmark": routing,
    }
