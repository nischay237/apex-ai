from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any

from prometheus_client import Counter, Histogram

from app.core.config import get_settings
from app.security.engine import SecretRedactor

_redactor = SecretRedactor()

# Real Prometheus observability metrics exported at GET /metrics
AGENT_STAGE_DURATION_SECONDS = Histogram(
    "apex_agent_stage_duration_seconds",
    "Execution duration of each AI workflow stage in seconds",
    labelnames=("stage", "status"),
    buckets=(0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 15.0, 30.0, 60.0),
)
AGENT_TOKENS_TOTAL = Counter(
    "apex_agent_tokens_total",
    "Total LLM tokens consumed by specialist agent and model",
    labelnames=("agent", "model"),
)
AGENT_COST_USD_TOTAL = Counter(
    "apex_agent_cost_usd_total",
    "Cumulative LLM inference spend in USD by specialist agent and provider",
    labelnames=("agent", "provider"),
)
WORKFLOW_TERMINAL_TOTAL = Counter(
    "apex_workflow_terminal_total",
    "Total workflows reaching a terminal state",
    labelnames=("status",),
)


class JsonLogFormatter(logging.Formatter):
    """Structured JSON log formatter matching Control Plane log schema for unified trace correlation."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "service": "apex-ai-engine",
            "logger": record.name,
            "message": _redactor.redact(record.getMessage()),
            "trace_id": getattr(record, "trace_id", "none"),
            "execution_id": getattr(record, "execution_id", "none"),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, separators=(",", ":"))


def configure_structured_logging() -> None:
    logger = logging.getLogger("apex.ai")
    if not any(isinstance(h.formatter, JsonLogFormatter) for h in logger.handlers):
        handler = logging.StreamHandler()
        handler.setFormatter(JsonLogFormatter())
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False


def observe_stage_latency(stage: str, status: str, duration_seconds: float) -> None:
    AGENT_STAGE_DURATION_SECONDS.labels(stage=stage, status=status).observe(max(0.0, duration_seconds))


def record_llm_metrics(agent_code: str, provider: str, model: str, total_tokens: int, cost_usd: float) -> None:
    if total_tokens > 0:
        AGENT_TOKENS_TOTAL.labels(agent=agent_code, model=model).inc(total_tokens)
    if cost_usd > 0:
        AGENT_COST_USD_TOTAL.labels(agent=agent_code, provider=provider).inc(cost_usd)


def record_workflow_terminal(status: str) -> None:
    WORKFLOW_TERMINAL_TOTAL.labels(status=status).inc()


def configure_observability(app: Any) -> dict[str, bool]:
    """
    Configures structured JSON logging, OpenTelemetry FastAPI instrumentation, and Langfuse
    callback support whenever credentials/endpoints are provided.
    """
    configure_structured_logging()
    settings = get_settings()
    otel_enabled = False
    langfuse_enabled = False

    if settings.otel_exporter_otlp_endpoint:
        try:
            from opentelemetry import trace
            from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
            from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
            from opentelemetry.sdk.resources import Resource
            from opentelemetry.sdk.trace import TracerProvider
            from opentelemetry.sdk.trace.export import BatchSpanProcessor

            provider = TracerProvider(resource=Resource.create({"service.name": "apex-ai-engine"}))
            provider.add_span_processor(
                BatchSpanProcessor(OTLPSpanExporter(endpoint=settings.otel_exporter_otlp_endpoint, insecure=True))
            )
            trace.set_tracer_provider(provider)
            FastAPIInstrumentor.instrument_app(app)
            otel_enabled = True
        except Exception:
            otel_enabled = False

    if settings.langfuse_public_key and settings.langfuse_secret_key:
        try:
            import langfuse  # noqa: F401
            langfuse_enabled = True
        except Exception:
            langfuse_enabled = False

    return {"otel_enabled": otel_enabled, "langfuse_enabled": langfuse_enabled}


def mask_telemetry_payload(value: Any) -> Any:
    if isinstance(value, str):
        return _redactor.redact(value)
    if isinstance(value, dict):
        return {k: mask_telemetry_payload(v) for k, v in value.items()}
    if isinstance(value, list):
        return [mask_telemetry_payload(v) for v in value]
    return value


def build_langgraph_callbacks(trace_id: str, execution_id: str, organization_id: str) -> list[Any]:
    """
    Returns an initialized Langfuse LangChain/LangGraph CallbackHandler when Langfuse keys
    are configured; returns an empty list gracefully when running offline/locally.
    """
    settings = get_settings()
    if not (settings.langfuse_public_key and settings.langfuse_secret_key):
        return []
    try:
        from langfuse.langchain import CallbackHandler  # type: ignore[import-not-found]

        handler = CallbackHandler()
        return [handler]
    except Exception:
        return []
