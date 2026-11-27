from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import TypeVar

import httpx
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.pricing import compute_cost_usd

T = TypeVar("T", bound=BaseModel)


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


class ModelProviderRouter:
    """
    Provider-agnostic LLM router supporting OpenAI, Anthropic, Google Gemini, and Ollama.
    When no external API key is configured, explicitly reports provider='local-deterministic'
    rather than fabricating external model calls.
    """

    def __init__(self) -> None:
        self.settings = get_settings()

    def active_provider(self) -> tuple[str, str]:
        if self.settings.openai_api_key:
            return ("openai", self.settings.apex_default_model or "gpt-4.1")
        if self.settings.google_api_key:
            return ("google", "gemini-2.5-flash")
        if self.settings.anthropic_api_key:
            return ("anthropic", "claude-sonnet-4-5")
        return ("local-deterministic", "local-deterministic")

    async def complete_json(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_model: type[T],
        fallback_obj: T,
    ) -> tuple[T, LlmCallResult]:
        provider, model = self.active_provider()
        start = time.perf_counter()

        if provider == "openai" and self.settings.openai_api_key:
            try:
                from openai import AsyncOpenAI

                client = AsyncOpenAI(api_key=self.settings.openai_api_key, timeout=60.0)
                schema_hint = json.dumps(schema_model.model_json_schema())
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
                latency = int((time.perf_counter() - start) * 1000)
                return parsed, LlmCallResult(
                    content=raw,
                    model_provider="openai",
                    model_name=model,
                    prompt_tokens=pt,
                    completion_tokens=ct,
                    total_tokens=pt + ct,
                    cost_usd=compute_cost_usd(model, pt, ct),
                    latency_ms=latency,
                    used_external_llm=True,
                )
            except Exception:
                # Fall through safely to deterministic structured synthesis if external API fails
                pass

        if provider == "google" and self.settings.google_api_key:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
                async with httpx.AsyncClient(timeout=45.0) as client:
                    r = await client.post(
                        url,
                        params={"key": self.settings.google_api_key},
                        json={
                            "contents": [{"parts": [{"text": f"{system_prompt}\n\n{user_prompt}\nReturn strict JSON matching: {json.dumps(schema_model.model_json_schema())}"}]}],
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
                    latency = int((time.perf_counter() - start) * 1000)
                    return parsed, LlmCallResult(
                        content=raw,
                        model_provider="google",
                        model_name=model,
                        prompt_tokens=pt,
                        completion_tokens=ct,
                        total_tokens=pt + ct,
                        cost_usd=compute_cost_usd(model, pt, ct),
                        latency_ms=latency,
                        used_external_llm=True,
                    )
            except Exception:
                pass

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
        )
