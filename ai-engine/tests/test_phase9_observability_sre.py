from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient

from app.core.event_client import ControlPlaneEventClient
from app.core.schemas import ApprovalResumeCommand, WorkflowStartCommand
from app.graphs.engineering_workflow import ApexEngineeringWorkflowRunner
from app.main import app
from app.observability.telemetry import JsonLogFormatter


@pytest.mark.asyncio
async def test_phase9_prometheus_metrics_and_structured_json_logging(tmp_path):
    # 1. Verify structured JSON log formatting & secret redaction
    formatter = JsonLogFormatter()
    rec = logging.LogRecord(
        name="apex.ai.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=10,
        msg="Workflow trace with leaked token ghp_1234567890abcdefghijklmnop",
        args=(),
        exc_info=None,
    )
    rec.trace_id = "trace-obs-01"
    rec.execution_id = "exec-obs-01"
    parsed_log = json.loads(formatter.format(rec))
    assert parsed_log["service"] == "apex-ai-engine"
    assert parsed_log["trace_id"] == "trace-obs-01"
    assert "ghp_" not in parsed_log["message"]

    # 2. Execute a workflow to terminal state and verify Prometheus /metrics exports agent latency, tokens, cost & terminal counts
    runner = ApexEngineeringWorkflowRunner(
        event_client=ControlPlaneEventClient(control_plane_url=""),
        checkpoint_db_path=tmp_path / "obs_cp.sqlite3",
    )
    paused = await runner.start(
        WorkflowStartCommand(
            execution_id="exec-obs-01",
            organization_id="org-obs",
            project_id="proj-obs",
            thread_id="thread-obs-01",
            trace_id="trace-obs-01",
            user_request="Build an employee management REST API with Spring Boot and JWT.",
        )
    )
    assert "__interrupt__" in paused
    completed = await runner.resume(
        ApprovalResumeCommand(
            execution_id="exec-obs-01",
            thread_id="thread-obs-01",
            approval_id="appr-obs-01",
            action_type="CREATE_PR",
            decision="APPROVED",
            decided_by="sre@apex.dev",
        )
    )
    assert completed["final_status"] == "SUCCEEDED"

    client = TestClient(app)
    res = client.get("/metrics")
    assert res.status_code == 200
    body = res.text
    assert "apex_agent_stage_duration_seconds" in body
    assert "apex_agent_tokens_total" in body
    assert "apex_agent_cost_usd_total" in body
    assert 'apex_workflow_terminal_total{status="SUCCEEDED"}' in body


def test_phase9_prometheus_alerts_grafana_dashboards_and_k8s_manifests_valid():
    repo_root = Path(__file__).resolve().parents[2]

    # Validate prometheus.yml wires rule_files -> /etc/prometheus/alerts.yml
    prom_cfg = yaml.safe_load((repo_root / "infra/observability/grafana/prometheus.yml").read_text(encoding="utf-8"))
    assert "/etc/prometheus/alerts.yml" in prom_cfg.get("rule_files", [])

    # Validate docker-compose mounts alerts.yml into prometheus
    compose = yaml.safe_load((repo_root / "docker-compose.yml").read_text(encoding="utf-8"))
    prom_vols = compose["services"]["prometheus"]["volumes"]
    assert any("alerts.yml:/etc/prometheus/alerts.yml" in str(v) for v in prom_vols)

    # Validate Prometheus alerts cover SLO burn, outbox/DLQ backlog, agent latency & cost spike
    alerts_cfg = yaml.safe_load((repo_root / "infra/observability/prometheus/alerts.yml").read_text(encoding="utf-8"))
    alert_names = {r["alert"] for g in alerts_cfg["groups"] for r in g["rules"]}
    assert {
        "ApexControlPlaneHighErrorRate",
        "ApexControlPlaneErrorBudgetFastBurn",
        "ApexOutboxBacklogHigh",
        "ApexDeadLetterQueueNonEmpty",
        "ApexAgentStageLatencyHigh",
        "ApexAiCostSpikeWarning",
    }.issubset(alert_names)

    # Validate all Grafana dashboard JSONs parse cleanly
    dash_dir = repo_root / "infra/observability/grafana/dashboards"
    dashboards = list(dash_dir.glob("*.json"))
    assert len(dashboards) >= 6
    for dash in dashboards:
        parsed = json.loads(dash.read_text(encoding="utf-8"))
        assert "panels" in parsed or "title" in parsed

    # Validate Kubernetes manifests (including RollingUpdate, PDB & Canary)
    for k8s_file in (repo_root / "infra/k8s").glob("*.yaml"):
        docs = list(yaml.safe_load_all(k8s_file.read_text(encoding="utf-8")))
        assert len([d for d in docs if d]) >= 1

    # Validate backup/restore/deploy scripts exist
    for script in ("backup-postgres.sh", "restore-postgres.sh", "deploy-and-verify.sh"):
        assert (repo_root / "infra/scripts" / script).exists()
