"""Shorten long text."""


def truncate(text: str, limit: int, suffix: str = "...") -> str:
    """Cut text to at most `limit` characters, adding `suffix` when it was cut."""
    if len(text) <= limit:
        return text
    return text[: max(limit - len(suffix), 0)] + suffix
