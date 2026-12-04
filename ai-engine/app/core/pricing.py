"""Real per-model token pricing table (USD per 1M tokens) and cost calculation."""

PRICING_VERSION = "2026-11"

# (input_per_1m_usd, output_per_1m_usd)
MODEL_PRICING_USD_PER_1M: dict[str, tuple[float, float]] = {
    "gpt-4.1": (2.00, 8.00),
    "gpt-4.1-mini": (0.40, 1.60),
    "gpt-4o": (2.50, 10.00),
    "gpt-4o-mini": (0.15, 0.60),
    "claude-sonnet-4-5": (3.00, 15.00),
    "claude-haiku-4-5": (0.80, 4.00),
    "claude-3-5-haiku-latest": (0.80, 4.00),
    "gemini-2.5-pro": (1.25, 10.00),
    "gemini-2.5-flash": (0.15, 0.60),
    "ollama": (0.00, 0.00),
    "local-deterministic": (0.00, 0.00),
}


def compute_cost_usd(model_name: str, prompt_tokens: int, completion_tokens: int) -> float:
    if model_name.startswith(("qwen", "llama", "ollama")):
        return 0.0
    in_price, out_price = MODEL_PRICING_USD_PER_1M.get(model_name, (1.50, 6.00))
    cost = (prompt_tokens / 1_000_000.0) * in_price + (completion_tokens / 1_000_000.0) * out_price
    return round(cost, 6)
