import pytest

from app.core.config import Settings, validate_runtime_secrets


def test_production_rejects_missing_or_placeholder_secrets():
    missing = Settings(apex_env="production", apex_internal_service_secret="")
    with pytest.raises(RuntimeError, match="APEX_INTERNAL_SERVICE_SECRET must be set"):
        validate_runtime_secrets(missing)

    short = Settings(apex_env="production", apex_internal_service_secret="too-short")
    with pytest.raises(RuntimeError, match="must be >= 32 chars"):
        validate_runtime_secrets(short)

    placeholder = Settings(
        apex_env="production",
        apex_internal_service_secret="apex-dev-internal-hmac-secret-change-me",
    )
    with pytest.raises(RuntimeError, match="forbidden placeholder"):
        validate_runtime_secrets(placeholder)


def test_production_accepts_strong_secrets_and_validates_sandbox_secret():
    strong = Settings(
        apex_env="production",
        apex_internal_service_secret="9f8e7d6c5b4a39281726354453627180abcdef",
        sandbox_orchestrator_url="http://sandbox-orchestrator:8090",
        sandbox_orchestrator_secret="",
    )
    with pytest.raises(RuntimeError, match="SANDBOX_ORCHESTRATOR_SECRET"):
        validate_runtime_secrets(strong)

    valid = Settings(
        apex_env="production",
        apex_internal_service_secret="9f8e7d6c5b4a39281726354453627180abcdef",
        sandbox_orchestrator_url="http://sandbox-orchestrator:8090",
        sandbox_orchestrator_secret="11223344556677889900aabbccddeeff112233",
    )
    validate_runtime_secrets(valid)
