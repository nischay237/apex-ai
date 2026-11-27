from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from app.security.engine import PromptInjectionDetector, SecurityScannerRunner


def run_benchmark_suite(dataset_path: Path | None = None) -> dict[str, Any]:
    """
    Executes the deterministic APEX AI security & prompt-injection regression benchmark
    and computes real Precision, Recall, F1, False Positive Rate, and Latency.
    """
    path = dataset_path or (Path(__file__).parent / "datasets" / "benchmark_cases.json")
    data = json.loads(path.read_text(encoding="utf-8"))

    scanner = SecurityScannerRunner()
    pi_detector = PromptInjectionDetector()

    tp = fp = tn = fn = 0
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

        case_results.append({
            "id": case["id"],
            "category": case["category"],
            "expected": expected,
            "detected": detected,
            "passed": expected == detected,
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
        "cases": case_results,
    }
