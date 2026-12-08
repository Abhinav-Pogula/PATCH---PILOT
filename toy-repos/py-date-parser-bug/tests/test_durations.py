from datetime import date

from date_parser.durations import days_between


def test_days_between() -> None:
    assert days_between(date(2024, 1, 1), date(2024, 1, 31)) == 30


def test_days_between_negative() -> None:
    assert days_between(date(2024, 1, 31), date(2024, 1, 1)) == -30
