from datetime import date

import pytest

from date_parser.parse import parse_date


def test_parse_iso() -> None:
    assert parse_date("2024-01-05") == date(2024, 1, 5)


def test_parse_strips_spaces() -> None:
    assert parse_date("  2024-03-09 ") == date(2024, 3, 9)


def test_unknown_format_raises() -> None:
    with pytest.raises(ValueError):
        parse_date("5 Jan 2024")
