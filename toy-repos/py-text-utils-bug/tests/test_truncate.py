from text_utils.truncate import truncate


def test_short_text_unchanged() -> None:
    assert truncate("hi", 10) == "hi"


def test_long_text_cut() -> None:
    assert truncate("hello world", 8) == "hello..."
