"""Count things in a piece of text."""


def word_count(text: str) -> int:
    """Return how many words are in the text."""
    if not text:
        return 0
    return len(text.split(" "))


def char_count(text: str, ignore_spaces: bool = False) -> int:
    """Return how many characters are in the text."""
    if ignore_spaces:
        return len(text.replace(" ", ""))
    return len(text)


def line_count(text: str) -> int:
    """Return how many lines are in the text."""
    if not text:
        return 0
    return len(text.splitlines())
