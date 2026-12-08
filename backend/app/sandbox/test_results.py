"""Turns any test or check output into the same shape (TestRunResult / list of issues)."""

import json
import re
import xml.etree.ElementTree as ET
from typing import Any

from app.graph.state import TestRunResult

OUTPUT_TAIL_CHARS = 4000


def parse_report(
    runner: str,
    report_text: str | None,
    exit_code: int,
    output: str,
    duration: float = 0.0,
    timed_out: bool = False,
) -> TestRunResult:
    """Read a pytest/jest/vitest/mocha report. No report means the run crashed early."""
    result = TestRunResult(
        exit_code=exit_code,
        output_tail=output[-OUTPUT_TAIL_CHARS:],
        duration_seconds=round(duration, 2),
        timed_out=timed_out,
    )
    if not report_text:
        # Import error, syntax error, missing tool, timeout...: count it as one error.
        result.errors = 0 if exit_code == 0 else 1
        return result
    if runner == "pytest":
        _fill_from_junit(result, report_text)
    elif runner == "mocha":
        _fill_from_mocha(result, json.loads(report_text))
    else:  # jest and vitest write the same JSON shape
        _fill_from_jest(result, json.loads(report_text))
    return result


def _fill_from_junit(result: TestRunResult, xml_text: str) -> None:
    """pytest --junitxml output."""
    root = ET.fromstring(xml_text)
    for case in root.iter("testcase"):
        name = _junit_name(case)
        if case.find("failure") is not None:
            result.failed += 1
            result.failed_tests.append(name)
        elif case.find("error") is not None:
            result.errors += 1
            result.failed_tests.append(name)
        elif case.find("skipped") is not None:
            result.skipped += 1
        else:
            result.passed += 1
            result.passed_tests.append(name)
    # Collection errors (broken import in a test file) appear only as a count on the suite.
    suite_errors = sum(int(s.get("errors", 0)) for s in root.iter("testsuite"))
    result.errors = max(result.errors, suite_errors)


def _junit_name(case: ET.Element) -> str:
    """tests.test_ops.TestAdd + test_x -> tests/test_ops.py::TestAdd::test_x (best effort)."""
    classname = case.get("classname", "")
    name = case.get("name", "")
    parts = classname.split(".")
    # Walk back until the module part (test_*.py / *_test.py) is found.
    for i in range(len(parts), 0, -1):
        module = parts[i - 1]
        if module.startswith("test") or module.endswith("_test"):
            path = "/".join(parts[:i]) + ".py"
            rest = parts[i:]
            return "::".join([path, *rest, name])
    return f"{classname}::{name}" if classname else name


def _fill_from_jest(result: TestRunResult, data: dict[str, Any]) -> None:
    """jest --json and vitest --reporter=json output."""
    for suite in data.get("testResults", []):
        file = str(suite.get("name", "")).removeprefix("/work/")
        assertions = suite.get("assertionResults", [])
        if not assertions and suite.get("status") == "failed":
            result.errors += 1  # the test file itself failed to load
            result.failed_tests.append(file)
        for test in assertions:
            name = f"{file}::{test.get('fullName') or test.get('title', '')}"
            status = test.get("status")
            if status == "passed":
                result.passed += 1
                result.passed_tests.append(name)
            elif status == "failed":
                result.failed += 1
                result.failed_tests.append(name)
            else:
                result.skipped += 1


def _fill_from_mocha(result: TestRunResult, data: dict[str, Any]) -> None:
    """mocha --reporter json output."""
    result.passed_tests = [t.get("fullTitle", "") for t in data.get("passes", [])]
    result.failed_tests = [t.get("fullTitle", "") for t in data.get("failures", [])]
    result.passed = len(result.passed_tests)
    result.failed = len(result.failed_tests)
    result.skipped = len(data.get("pending", []))


# ---------- lint / type-check output ----------

# "path:12:5: F401 msg" / "path:12: error: msg" / "path(12,5): error TS1: msg"
_LINE_NUMBERS = re.compile(r"(:\d+)+(?=:)|\(\d+,\d+\)")


def parse_check_output(tool: str, text: str) -> list[str]:
    """One string per issue, WITHOUT line numbers (lines move when code changes)."""
    if tool == "eslint":
        return _eslint_issues(text)
    issues = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("Found ", "Success", "All checks")):
            continue
        if "error" in line or re.match(r"^\S+:\d+:\d+: [A-Z]+\d+", line):
            issues.append(_LINE_NUMBERS.sub("", line))
    return sorted(issues)


def _eslint_issues(text: str) -> list[str]:
    try:
        files = json.loads(text or "[]")
    except json.JSONDecodeError:
        return []
    issues = []
    for file in files:
        for msg in file.get("messages", []):
            issues.append(f"{file.get('filePath', '')}: {msg.get('ruleId')} {msg.get('message')}")
    return sorted(issues)


def new_issues(baseline: list[str], after: list[str]) -> list[str]:
    """Issues in `after` that were not in the baseline (counts duplicates)."""
    remaining = list(baseline)
    extra = []
    for issue in after:
        if issue in remaining:
            remaining.remove(issue)
        else:
            extra.append(issue)
    return extra


def newly_failing(baseline: TestRunResult, after: TestRunResult) -> list[str]:
    """Tests that passed in the baseline but do not pass now (the "nothing breaks" rule)."""
    now_passing = set(after.passed_tests)
    return [t for t in baseline.passed_tests if t not in now_passing]
