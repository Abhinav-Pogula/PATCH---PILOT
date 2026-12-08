"""Turn date objects into friendly strings."""

from datetime import date


def to_iso(value: date) -> str:
    """Return '2024-12-25'."""
    return value.isoformat()


def to_long(value: date) -> str:
    """Return '25 December 2024'."""
    return f"{value.day} {value.strftime('%B')} {value.year}"
