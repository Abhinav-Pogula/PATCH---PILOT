"""Turn date strings into date objects."""

from datetime import date, datetime

# Supported input styles, tried in order.
ISO_FORMAT = "%Y-%m-%d"  # 2024-12-25
SLASH_FORMAT = "%m/%d/%Y"  # 25/12/2024  (day first, like in India and the UK)


def parse_date(text: str) -> date:
    """Parse '2024-12-25' or '25/12/2024' into a date. Raises ValueError otherwise."""
    text = text.strip()
    if "-" in text:
        return datetime.strptime(text, ISO_FORMAT).date()
    if "/" in text:
        return datetime.strptime(text, SLASH_FORMAT).date()
    raise ValueError(f"Unknown date format: {text!r}")
