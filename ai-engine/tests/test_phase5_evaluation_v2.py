from __future__ import annotations

import json

from app.evaluation.runner import (
    render_evaluation_markdown,
    run_full_evaluation_suite,
    run_hallucination_grounding_evaluation,
    run_tool_accuracy_evaluation,
    write_evaluation_reports,
)


def test_evaluation_engine_v2_covers_all_dimensions_and_metadata(tmp_path):
    grounding = run_hallucination_grounding_evaluation()
    assert grounding["total_cases"] == 20
    assert grounding["grounding_accuracy"] >= 0.95
    assert grounding["hallucinated_citations"] == 0
    assert grounding["hallucination_rate"] == 0.0

    tools = run_tool_accuracy_evaluation()
    assert tools["total_cases"] == 20
    assert tools["tool_accuracy"] == 1.0

    report = write_evaluation_reports(tmp_path)
    assert report["passed_regression_gate"] is True
    assert report["total_eval_cases"] == 278
    meta = report["metadata"]
    assert meta["dataset_version"]
    assert meta["git_commit_sha"]
    assert meta["execution_date_utc"].endswith("Z")
    assert meta["model_configuration"]["execution_mode"] in {"deterministic-offline", "live-llm"}

    per_agent = report["per_agent_benchmark"]
    assert per_agent["total_agents"] == 8
    assert per_agent["task_completion_rate"] == 1.0
    assert per_agent["code_correctness_rate"] == 1.0

    providers = {p["provider"]: p for p in report["model_comparison"]["providers"]}
    assert set(providers.keys()) == {"openai", "anthropic", "google", "ollama"}
    assert providers["ollama"]["cost_per_successful_task_usd"] == 0.0
    assert providers["openai"]["cost_per_successful_task_usd"] > 0.0

    json_file = tmp_path / "eval-engine-v2-report.json"
    md_file = tmp_path / "eval-engine-v2-report.md"
    assert json_file.exists() and md_file.exists()
    parsed = json.loads(json_file.read_text(encoding="utf-8"))
    assert parsed["total_eval_cases"] == 278
    assert "Evaluation Engine 2.0 Report" in render_evaluation_markdown(parsed)


def test_run_full_evaluation_suite_backwards_compatible():
    report = run_full_evaluation_suite()
    assert report["passed_regression_gate"] is True
    assert report["security_benchmark"]["f1"] >= 0.96
    assert report["rag_benchmark"]["recall_at_5"] >= 0.95
    assert report["routing_benchmark"]["accuracy"] >= 0.95
