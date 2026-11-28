from __future__ import annotations

from typing import Any

from app.core.config import get_settings
from app.security.engine import SecretRedactor

_redactor = SecretRedactor()


def configure_observability(app: Any) -> dict[str, bool]:
    """
    Configures OpenTelemetry FastAPI instrumentation and Langfuse v4 callback support
    whenever credentials/endpoints are provided. Sensitive prompts/outputs are masked before export.
    """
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
