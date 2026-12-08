from text_utils.slugify import slugify


def test_slugify_basic() -> None:
    assert slugify("Hello World") == "hello-world"


def test_slugify_strips_symbols() -> None:
    assert slugify("C++ & Python: 101!") == "c-python-101"
