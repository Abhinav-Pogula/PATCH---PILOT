"""Tests FIRST for app/safety/repro_check.py: fail, twice, for the RIGHT reason."""

from app.graph.state import TestRunResult
from app.safety.repro_check import check_repro

BUG = "median([1, 2, 3, 4]) returns 3.0, expected 2.5"
BUG_WITH_TRACE = "parse_date('25/12/2024') crashes:\nValueError: time data does not match"
TEST = "tests/test_patchpilot_repro.py::test_median_even"


def run(failed: int = 1, errors: int = 0, passed: int = 0, tail: str = "", names: list[str]
        | None = None, timed_out: bool = False) -> TestRunResult:
    return TestRunResult(exit_code=1 if failed or errors else 0, failed=failed, errors=errors,
                         passed=passed, output_tail=tail, timed_out=timed_out,
                         failed_tests=names if names is not None else ([TEST] if failed else []))


ASSERT_TAIL = "E   assert 3.0 == 2.5\nAssertionError"


def test_ok_when_it_fails_twice_on_an_assertion() -> None:
    result = check_repro(run(tail=ASSERT_TAIL), run(tail=ASSERT_TAIL), BUG)
    assert result.ok, result.reason
    assert "assert 3.0 == 2.5" in result.error_log


def test_passing_test_is_rejected() -> None:
    result = check_repro(run(failed=0, passed=1), run(failed=0, passed=1), BUG)
    assert not result.ok and "passes" in result.reason


def test_must_fail_twice_in_a_row() -> None:
    result = check_repro(run(tail=ASSERT_TAIL), run(failed=0, passed=1), BUG)
    assert not result.ok and "twice" in result.reason


def test_flaky_different_failures_rejected() -> None:
    other = run(tail=ASSERT_TAIL, names=["tests/test_patchpilot_repro.py::test_other"])
    assert not check_repro(run(tail=ASSERT_TAIL), other, BUG).ok


def test_import_or_syntax_error_is_wrong_reason() -> None:
    for tail in ("ModuleNotFoundError: No module named 'calc'",
                 "SyntaxError: invalid syntax",
                 "Cannot find module '../src/cart' from 'tests/x.test.js'",
                 "fixture 'client' not found"):
        bad = run(failed=0, errors=1, tail=tail, names=[])
        result = check_repro(bad, bad, BUG)
        assert not result.ok and "right reason" in result.reason, tail


def test_unrelated_exception_is_wrong_reason() -> None:
    tail = "E   TypeError: median() takes 1 positional argument but 2 were given"
    result = check_repro(run(tail=tail), run(tail=tail), BUG)
    assert not result.ok and "TypeError" in result.reason


def test_exception_named_in_bug_report_is_right_reason() -> None:
    tail = "E   ValueError: time data '25/12/2024' does not match format '%m/%d/%Y'"
    assert check_repro(run(tail=tail), run(tail=tail), BUG_WITH_TRACE).ok


def test_jest_expect_counts_as_assertion() -> None:
    tail = "expect(received).toBe(expected) // Object.is equality\nExpected: 220\nReceived: 230"
    assert check_repro(run(tail=tail), run(tail=tail), "cartTotal returns 230").ok


def test_timeout_is_rejected() -> None:
    slow = run(timed_out=True, tail="")
    assert not check_repro(slow, slow, BUG).ok
