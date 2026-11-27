from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    apex_env: str = "development"
    control_plane_url: str = "http://localhost:8080"
    apex_internal_service_secret: str = "apex-dev-internal-hmac-secret-change-me"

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
    agent_max_tool_calls: int = 25
    agent_max_iterations: int = 12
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


@lru_cache
def get_settings() -> Settings:
    return Settings()
