"""Metric maths for the eval suite. Pure functions, unit-tested."""

from collections.abc import Sequence


def _ranks(values: Sequence[float]) -> list[float]:
    """Average ranks (1-based), so tied values share a rank."""
    order = sorted(range(len(values)), key=lambda i: values[i])
    ranks = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return ranks


def spearman(xs: Sequence[float], ys: Sequence[float]) -> float | None:
    """Rank correlation in [-1, 1]; None when it is undefined (too few points, or no variation)."""
    if len(xs) != len(ys) or len(xs) < 3:
        return None
    rx, ry = _ranks(xs), _ranks(ys)
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    cov = sum((a - mx) * (b - my) for a, b in zip(rx, ry, strict=True))
    vx = sum((a - mx) ** 2 for a in rx)
    vy = sum((b - my) ** 2 for b in ry)
    if vx == 0 or vy == 0:
        return None
    return cov / (vx**0.5 * vy**0.5)


def recall_at_k(retrieved: Sequence[str], relevant: Sequence[str], k: int) -> float:
    """Share of what could be found in the top k that was found: |hits| / min(|relevant|, k)."""
    if not relevant:
        return 1.0
    top = list(dict.fromkeys(retrieved))[:k]  # one resume can fill several result slots
    hits = len(set(top) & set(relevant))
    return hits / min(len(set(relevant)), k)


def spread(values: Sequence[float]) -> float:
    """Largest minus smallest value: how far repeated runs drift apart."""
    return max(values) - min(values) if values else 0.0


def mean(values: Sequence[float]) -> float:
    return sum(values) / len(values) if values else 0.0
