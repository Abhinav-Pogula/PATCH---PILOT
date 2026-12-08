"""The repro gate (a pillar): the new test must FAIL, fail TWICE in a row, and fail for
the RIGHT reason (the bug itself, not an import/syntax/setup problem)."""

import re

from pydantic import BaseModel

from app.graph.state import TestRunResult
from app.logs import get_logger

log = get_logger("safety.repro_check")

# Failures that mean "the test is broken", not "the bug is shown".
SETUP_ERRORS = (
    "ModuleNotFoundError", "ImportError", "SyntaxError", "IndentationError",
    "fixture '", "Cannot find module", "is not defined",
    "collection failure", "ERROR collecting", "Test suite failed to run",
)
# Signs of a real assertion failure (pytest, Jest, Vitest, Mocha, Node assert).
ASSERTION_SIGNS = ("AssertionError", "assert ", "expect(", "Expected:", "AssertionError [")
_EXCEPTION = re.compile(r"\b([A-Z][A-Za-z]*(?:Error|Exception))\b")


class ReproCheck(BaseModel):
    ok: bool
    reason: str
    error_log: str = ""  # the failure output the Coder will see


def check_repro(run1: TestRunResult, run2: TestRunResult, bug_report: str) -> ReproCheck:
    """Decide if the repro test really reproduces the bug. Pure function: easy to test."""
    error_log = run1.output_tail[-3000:]
    if run1.timed_out or run2.timed_out:
        return _no("the test timed out", error_log)
    for run in (run1, run2):
        setup = next((s for s in SETUP_ERRORS if s in run.output_tail), None)
        if run.errors or setup:
            detail = setup or "a setup/collection error"
            return _no(f"it does not fail for the right reason: {detail}", error_log)
    if run1.failed == 0 and run2.failed == 0:
        return _no("the test passes, so it does not show the bug", error_log)
    if run1.failed == 0 or run2.failed == 0:
        return _no("it did not fail twice in a row (flaky)", error_log)
    if set(run1.failed_tests) != set(run2.failed_tests):
        return _no("it failed twice but on different tests (flaky)", error_log)
    if not any(sign in run1.output_tail for sign in ASSERTION_SIGNS):
        allowed = set(_EXCEPTION.findall(bug_report))
        raised = [e for e in _EXCEPTION.findall(run1.output_tail) if e != "AssertionError"]
        wrong = [e for e in raised if e not in allowed]
        if wrong or not raised:
            what = wrong[0] if wrong else "no assertion"
            return _no(f"it fails with {what}, which the bug report does not mention", error_log)
    log.info("repro ok: %s", run1.failed_tests)
    return ReproCheck(ok=True, reason="fails twice, for the reason in the bug report",
                      error_log=error_log)


def _no(reason: str, error_log: str) -> ReproCheck:
    log.info("repro rejected: %s", reason)
    return ReproCheck(ok=False, reason=reason, error_log=error_log)
