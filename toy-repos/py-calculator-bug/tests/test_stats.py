import pytest

from calculator.stats import mean, median, value_range


def test_mean() -> None:
    assert mean([1, 2, 3, 4]) == 2.5


def test_median_odd_length() -> None:
    assert median([3, 1, 2]) == 2.0


def test_median_empty_raises() -> None:
    with pytest.raises(ValueError):
        median([])


def test_value_range() -> None:
    assert value_range([4, 9, 1]) == 8
