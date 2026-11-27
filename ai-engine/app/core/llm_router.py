from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import Literal, TypeVar

import httpx
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.pricing import compute_cost_usd

T = TypeVar("T", bound=BaseModel)

TaskComplexityTier = Literal[
    "SIMPLE",
    "STANDARD",
    "COMPLEX_ARCHITECTURE",
    "CODE_GENERATION",
    "CODE_REVIEW",
    "SUMMARIZATION",
]

# Cost-optimized model routing table per provider and task complexity tier
ROUTING_TABLE: dict[str, dict[TaskComplexityTier, str]] = {
    "openai": {
        "SIMPLE": "gpt-4.1-mini",
        "SUMMARIZATION": "gpt-4.1-mini",
        "STANDARD": "gpt-4.1-mini",
        "CODE_GENERATION": "gpt-4.1",
        "CODE_REVIEW": "gpt-4.1",
        "COMPLEX_ARCHITECTURE": "gpt-4.1",
    },
    "anthropic": {
        "SIMPLE": "claude-3-5-haiku-latest",
        "SUMMARIZATION": "claude-3-5-haiku-latest",
        "STANDARD": "claude-sonnet-4-5",
        "CODE_GENERATION": "claude-sonnet-4-5",
        "CODE_REVIEW": "claude-sonnet-4-5",
        "COMPLEX_ARCHITECTURE": "claude-sonnet-4-5",
    },
    "google": {
        "SIMPLE": "gemini-2.5-flash",
        "SUMMARIZATION": "gemini-2.5-flash",
        "STANDARD": "gemini-2.5-flash",
        "CODE_GENERATION": "gemini-2.5-pro",
        "CODE_REVIEW": "gemini-2.5-pro",
        "COMPLEX_ARCHITECTURE": "gemini-2.5-pro",
    },
    "ollama": {
        "SIMPLE": "qwen2.5-coder:7b",
        "SUMMARIZATION": "llama3.2:3b",
        "STANDARD": "qwen2.5-coder:14b",
        "CODE_GENERATION": "qwen2.5-coder:14b",
        "CODE_REVIEW": "qwen2.5-coder:14b",
        "COMPLEX_ARCHITECTURE": "qwen2.5-coder:32b",
    },
}


class BudgetExceededRoutingError(RuntimeError):
    """Raised when remaining execution budget cannot accommodate external LLM invocation."""


@dataclass
class LlmCallResult:
    content: str
    model_provider: str
    model_name: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    cost_usd: float
    latency_ms: int
    used_external_llm: bool
    routing_tier: TaskComplexityTier = "STANDARD"
    fallback_used: bool = False


def classify_task_complexity(task_type: str, prompt_text: str) -> TaskComplexityTier:
    """Classifies incoming agent task into a cost/quality routing tier."""
    key = task_type.strip().lower()
    if any(tok in key for tok in ("architect", "design", "threat", "adr", "plan")):
        return "COMPLEX_ARCHITECTURE"
    if any(tok in key for tok in ("review", "audit", "security")):
        return "CODE_REVIEW"
    if any(tok in key for tok in ("code", "implement", "patch", "repair", "fix")):
        return "CODE_GENERATION"
    if any(tok in key for tok in ("summar", "digest", "triage", "classify")):
        return "SUMMARIZATION"
    if len(prompt_text) < 220:
        return "SIMPLE"
    return "STANDARD"


class ModelProviderRouter:
    """
    Complexity-aware multi-model LLM router supporting OpenAI, Anthropic, Google Gemini,
    Ollama local inference, and deterministic offline synthesis with ordered fallback
    and hard per-execution cost budget enforcement.
    """

    def __init__(self) -> None:
        self.settings = get_settings()

    def configured_provider_chain(self) -> list[str]:
        chain: list[str] = []
        preferred = (self.settings.apex_default_llm_provider or "openai").strip().lower()
        available: dict[str, bool] = {
            "openai": bool(self.settings.openai_api_key),
            "anthropic": bool(self.settings.anthropic_api_key),
            "google": bool(self.settings.google_api_key),
            "ollama": bool(self.settings.ollama_base_url) and preferred == "ollama",
        }
        if preferred in available and available[preferred]:
            chain.append(preferred)
        for prov in ("openai", "anthropic", "google", "ollama"):
            if available.get(prov) and prov not in chain:
                chain.append(prov)
        return chain

    def select_route(self, task_type: str = "standard", prompt_text: str = "") -> tuple[str, str, TaskComplexityTier]:
        tier = classify_task_complexity(task_type, prompt_text)
        chain = self.configured_provider_chain()
        if not chain:
            return ("local-deterministic", "local-deterministic", tier)
        provider = chain[0]
        model = ROUTING_TABLE.get(provider, {}).get(tier, self.settings.apex_default_model or "gpt-4.1")
        return (provider, model, tier)

    def active_provider(self) -> tuple[str, str]:
        prov, model, _ = self.select_route("standard", "")
        return (prov, model)

    async def complete_json(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_model: type[T],
        fallback_obj: T,
        task_type: str = "standard",
        remaining_budget_usd: float | None = None,
    ) -> tuple[T, LlmCallResult]:
        tier = classify_task_complexity(task_type, user_prompt)
        chain = self.configured_provider_chain()
        start = time.perf_counter()

        if remaining_budget_usd is not None and remaining_budget_usd <= 0.0:
            raise BudgetExceededRoutingError("Execution LLM cost budget exhausted (remaining_budget_usd <= 0)")

        fallback_used = False
        for idx, provider in enumerate(chain):
            model = ROUTING_TABLE.get(provider, {}).get(tier, self.settings.apex_default_model or "gpt-4.1")
            try:
                result = await self._invoke_provider(provider, model, system_prompt, user_prompt, schema_model, tier, start)
                if result is not None:
                    parsed, meta = result
                    meta.fallback_used = idx > 0
                    return parsed, meta
            except Exception:
                fallback_used = True
                continue

        # Deterministic offline structured synthesis (honestly labeled as local-deterministic)
        raw_fallback = fallback_obj.model_dump_json()
        pt = max(16, (len(system_prompt) + len(user_prompt)) // 4)
        ct = max(16, len(raw_fallback) // 4)
        latency = max(1, int((time.perf_counter() - start) * 1000))
        return fallback_obj, LlmCallResult(
            content=raw_fallback,
            model_provider="local-deterministic",
            model_name="local-deterministic",
            prompt_tokens=pt,
            completion_tokens=ct,
            total_tokens=pt + ct,
            cost_usd=0.0,
            latency_ms=latency,
            used_external_llm=False,
            routing_tier=tier,
            fallback_used=fallback_used,
        )

    async def _invoke_provider(
        self,
        provider: str,
        model: str,
        system_prompt: str,
        user_prompt: str,
        schema_model: type[T],
        tier: TaskComplexityTier,
        start: float,
    ) -> tuple[T, LlmCallResult] | None:
        schema_hint = json.dumps(schema_model.model_json_schema())

        if provider == "openai" and self.settings.openai_api_key:
            from openai import AsyncOpenAI

            client = AsyncOpenAI(api_key=self.settings.openai_api_key, timeout=60.0)
            resp = await client.chat.completions.create(
                model=model,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": f"{system_prompt}\nRespond strictly with JSON matching schema: {schema_hint}"},
                    {"role": "user", "content": user_prompt},
                ],
            )
            raw = resp.choices[0].message.content or "{}"
            parsed = schema_model.model_validate_json(raw)
            pt = resp.usage.prompt_tokens if resp.usage else max(1, len(user_prompt) // 4)
            ct = resp.usage.completion_tokens if resp.usage else max(1, len(raw) // 4)
            return parsed, LlmCallResult(
                content=raw,
                model_provider="openai",
                model_name=model,
                prompt_tokens=pt,
                completion_tokens=ct,
                total_tokens=pt + ct,
                cost_usd=compute_cost_usd(model, pt, ct),
                latency_ms=int((time.perf_counter() - start) * 1000),
                used_external_llm=True,
                routing_tier=tier,
            )

        if provider == "anthropic" and self.settings.anthropic_api_key:
            async with httpx.AsyncClient(timeout=60.0) as client:
                r = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": self.settings.anthropic_api_key,
                        "anthropic-version": "2023-06-01",
                        "content-type": "application/json",
                    },
                    json={
                        "model": model,
                        "max_tokens": 4096,
                        "temperature": 0.1,
                        "system": f"{system_prompt}\nReturn ONLY valid JSON matching schema: {schema_hint}",
                        "messages": [{"role": "user", "content": user_prompt}],
                    },
                )
                r.raise_for_status()
                data = r.json()
                raw = data["content"][0]["text"]
                parsed = schema_model.model_validate_json(raw)
                usage = data.get("usage", {})
                pt = int(usage.get("input_tokens", max(1, len(user_prompt) // 4)))
                ct = int(usage.get("output_tokens", max(1, len(raw) // 4)))
                return parsed, LlmCallResult(
                    content=raw,
                    model_provider="anthropic",
                    model_name=model,
                    prompt_tokens=pt,
                    completion_tokens=ct,
                    total_tokens=pt + ct,
                    cost_usd=compute_cost_usd(model, pt, ct),
                    latency_ms=int((time.perf_counter() - start) * 1000),
                    used_external_llm=True,
                    routing_tier=tier,
                )

        if provider == "google" and self.settings.google_api_key:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            async with httpx.AsyncClient(timeout=45.0) as client:
                r = await client.post(
                    url,
                    params={"key": self.settings.google_api_key},
                    json={
                        "contents": [{"parts": [{"text": f"{system_prompt}\n\n{user_prompt}\nReturn strict JSON matching: {schema_hint}"}]}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
                    },
                )
                r.raise_for_status()
                data = r.json()
                raw = data["candidates"][0]["content"]["parts"][0]["text"]
                parsed = schema_model.model_validate_json(raw)
                usage = data.get("usageMetadata", {})
                pt = int(usage.get("promptTokenCount", max(1, len(user_prompt) // 4)))
                ct = int(usage.get("candidatesTokenCount", max(1, len(raw) // 4)))
                return parsed, LlmCallResult(
                    content=raw,
                    model_provider="google",
                    model_name=model,
                    prompt_tokens=pt,
                    completion_tokens=ct,
                    total_tokens=pt + ct,
                    cost_usd=compute_cost_usd(model, pt, ct),
                    latency_ms=int((time.perf_counter() - start) * 1000),
                    used_external_llm=True,
                    routing_tier=tier,
                )

        if provider == "ollama" and self.settings.ollama_base_url:
            async with httpx.AsyncClient(timeout=60.0) as client:
                r = await client.post(
                    f"{self.settings.ollama_base_url.rstrip('/')}/api/chat",
                    json={
                        "model": model,
                        "format": "json",
                        "stream": False,
                        "messages": [
                            {"role": "system", "content": f"{system_prompt}\nReturn strict JSON matching: {schema_hint}"},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                r.raise_for_status()
                data = r.json()
                raw = data["message"]["content"]
                parsed = schema_model.model_validate_json(raw)
                pt = int(data.get("prompt_eval_count", max(1, len(user_prompt) // 4)))
                ct = int(data.get("eval_count", max(1, len(raw) // 4)))
                return parsed, LlmCallResult(
                    content=raw,
                    model_provider="ollama",
                    model_name=model,
                    prompt_tokens=pt,
                    completion_tokens=ct,
                    total_tokens=pt + ct,
                    cost_usd=0.0,
                    latency_ms=int((time.perf_counter() - start) * 1000),
                    used_external_llm=True,
                    routing_tier=tier,
                )

        return None
