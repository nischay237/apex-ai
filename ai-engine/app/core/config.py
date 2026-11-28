from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

_RELAXED_ENVS = {"local", "dev", "development", "test"}
_FORBIDDEN_PLACEHOLDERS = (
    "change-me",
    "replace-with",
    "apex-dev-",
    "apex-local-dev-",
    "default-secret",
    "password123",
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    apex_env: str = "development"
    control_plane_url: str = "http://localhost:8080"
    apex_internal_service_secret: str = ""
    sandbox_orchestrator_url: str = ""
    sandbox_orchestrator_secret: str = ""

    database_url: str = ""
    redis_url: str = ""
    kafka_bootstrap_servers: str = ""

    apex_default_llm_provider: str = "openai"
    apex_default_model: str = "gpt-4.1"
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    google_api_key: str = ""
    ollama_base_url: str = "http://localhost:11434"
    github_token: str = ""

    # Reliability hard limits
    agent_max_tool_calls: int = 30
    agent_max_iterations: int = 20
    agent_max_fix_loops: int = 3
    workflow_max_budget_usd: float = 2.50
    workflow_max_tokens: int = 150000
    workflow_timeout_seconds: int = 900

    # Sandbox resource caps
    sandbox_cpu_limit: str = "1.0"
    sandbox_memory_limit: str = "1024m"
    sandbox_pids_limit: int = 128
    sandbox_timeout_seconds: int = 180
    sandbox_network_mode: str = "none"
    workspace_root: str = "/tmp/apex-workspaces"

    # Observability
    otel_exporter_otlp_endpoint: str = ""
    langfuse_base_url: str = ""
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_mask_sensitive_data: bool = True

    def effective_internal_secret(self) -> str:
        """Returns configured HMAC secret; falls back ONLY in explicit local/dev/test mode."""
        if self.apex_internal_service_secret:
            return self.apex_internal_service_secret
        if self.apex_env.strip().lower() in _RELAXED_ENVS:
            return "apex-local-ephemeral-dev-secret-do-not-use-in-prod"
        return ""


def validate_runtime_secrets(cfg: Settings) -> None:
    """Fail-fast secret validator for staging and production deployments."""
    env = cfg.apex_env.strip().lower()
    if env in _RELAXED_ENVS:
        return

    violations: list[str] = []
    secret = cfg.apex_internal_service_secret
    if not secret:
        violations.append("APEX_INTERNAL_SERVICE_SECRET must be set")
    elif len(secret) < 32:
        violations.append(f"APEX_INTERNAL_SERVICE_SECRET must be >= 32 chars (got {len(secret)})")
    else:
        lower = secret.lower()
        for marker in _FORBIDDEN_PLACEHOLDERS:
            if marker in lower:
                violations.append(f"APEX_INTERNAL_SERVICE_SECRET contains forbidden placeholder '{marker}'")

    if cfg.sandbox_orchestrator_url and len(cfg.sandbox_orchestrator_secret) < 32:
        violations.append("SANDBOX_ORCHESTRATOR_SECRET must be >= 32 chars when SANDBOX_ORCHESTRATOR_URL is set")

    if violations:
        raise RuntimeError(f"APEX AI Engine secret validation failed ({env}): {'; '.join(violations)}")


@lru_cache
def get_settings() -> Settings:
    return Settings()
