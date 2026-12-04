"""Token prices, so usage can be shown as an estimated cost.

Prices are US dollars per million tokens (input, output), as listed by the model providers.
They are kept here, not in the database, so a price change applies to past usage too. A model
that is not listed has no cost: the UI says so instead of guessing.
"""

PRICES_PER_MILLION: dict[str, tuple[float, float]] = {
    "openai/gpt-4o-mini": (0.15, 0.60),
    "openai/gpt-4o": (2.50, 10.00),
    "openai/gpt-4.1-nano": (0.10, 0.40),
    "openai/gpt-4.1-mini": (0.40, 1.60),
    "openai/gpt-4.1": (2.00, 8.00),
}


def has_price(model: str) -> bool:
    """True when calls to this model have a dollar cost the app can estimate."""
    return model in PRICES_PER_MILLION


def cost_usd(model: str, input_tokens: int, output_tokens: int) -> float | None:
    """Estimated cost of one call, or None when the model's price is unknown."""
    if model.startswith("ollama:"):
        return 0.0  # runs on this machine
    price = PRICES_PER_MILLION.get(model)
    if price is None:
        return None
    return (input_tokens * price[0] + output_tokens * price[1]) / 1_000_000
