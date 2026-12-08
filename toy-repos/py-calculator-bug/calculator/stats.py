"""Simple statistics over a list of numbers."""


def mean(values: list[float]) -> float:
    """Return the average. Raises ValueError on an empty list."""
    if not values:
        raise ValueError("mean() needs at least one value")
    return sum(values) / len(values)


def median(values: list[float]) -> float:
    """Return the middle value of the sorted list. Raises ValueError on an empty list."""
    if not values:
        raise ValueError("median() needs at least one value")
    ordered = sorted(values)
    mid = len(ordered) // 2
    return float(ordered[mid])


def value_range(values: list[float]) -> float:
    """Return max - min. Raises ValueError on an empty list."""
    if not values:
        raise ValueError("value_range() needs at least one value")
    return max(values) - min(values)
