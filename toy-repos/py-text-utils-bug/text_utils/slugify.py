"""Turn titles into URL-safe slugs."""

import re


def slugify(title: str) -> str:
    """Lowercase, keep letters/digits, join words with '-'."""
    words = re.findall(r"[a-z0-9]+", title.lower())
    return "-".join(words)
