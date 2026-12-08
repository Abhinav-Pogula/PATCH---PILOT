from datetime import date

from date_parser.format import to_iso, to_long


def test_to_iso() -> None:
    assert to_iso(date(2024, 12, 25)) == "2024-12-25"


def test_to_long() -> None:
    assert to_long(date(2024, 12, 25)) == "25 December 2024"
