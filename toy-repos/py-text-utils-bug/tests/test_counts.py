from text_utils.counts import char_count, line_count, word_count


def test_word_count_simple() -> None:
    assert word_count("hello world") == 2


def test_word_count_empty() -> None:
    assert word_count("") == 0


def test_char_count() -> None:
    assert char_count("a b c") == 5
    assert char_count("a b c", ignore_spaces=True) == 3


def test_line_count() -> None:
    assert line_count("one\ntwo\nthree") == 3
