"""Work out the distance between dates."""

from datetime import date


def days_between(start: date, end: date) -> int:
    """Return the number of days from start to end (negative if end is earlier)."""
    return (end - start).days
