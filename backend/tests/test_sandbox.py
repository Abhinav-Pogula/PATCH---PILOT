"""Tests for app/sandbox/. Parsers run always. Docker tests run only with PP_DOCKER_TESTS=1."""

import json
import os
import shutil
from pathlib import Path

import pytest

from app.graph.state import TestRunResult
from app.sandbox.test_results import (
    new_issues,
    newly_failing,
    parse_check_output,
    parse_report,
)

TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"
DOCKER_TESTS = os.environ.get("PP_DOCKER_TESTS") == "1"

JUNIT = """<?xml version="1.0" encoding="utf-8"?>
<testsuites><testsuite name="pytest" errors="0" failures="1" skipped="1" tests="4">
<testcase classname="tests.test_ops" name="test_add" time="0.001"/>
<testcase classname="tests.test_ops.TestDiv" name="test_zero" time="0.001"/>
<testcase classname="tests.test_ops" name="test_mean" time="0.001">
  <failure message="assert 2 == 3">AssertionError</failure></testcase>
<testcase classname="tests.test_ops" name="test_skip" time="0"><skipped message="x"/></testcase>
</testsuite></testsuites>"""

JUNIT_COLLECTION_ERROR = """<?xml version="1.0" encoding="utf-8"?>
<testsuites><testsuite name="pytest" errors="1" failures="0" skipped="0" tests="1">
<testcase classname="" name="tests.test_broken" time="0">
  <error message="collection failure">ImportError</error></testcase>
</testsuite></testsuites>"""

JEST = {
    "testResults": [
        {
            "name": "/work/tests/total.test.js",
            "status": "failed",
            "assertionResults": [
                {"fullName": "subtotal works", "status": "passed"},
                {"fullName": "discount is a percent", "status": "failed"},
                {"fullName": "later", "status": "pending"},
            ],
        },
        {"name": "/work/tests/broken.test.js", "status": "failed", "assertionResults": []},
    ]
}


def test_parse_junit() -> None:
    r = parse_report("pytest", JUNIT, exit_code=1, output="1 failed")
    assert (r.passed, r.failed, r.errors, r.skipped) == (2, 1, 0, 1)
    assert "tests/test_ops.py::test_add" in r.passed_tests
    assert "tests/test_ops.py::TestDiv::test_zero" in r.passed_tests
    assert r.failed_tests == ["tests/test_ops.py::test_mean"]


def test_parse_junit_collection_error() -> None:
    r = parse_report("pytest", JUNIT_COLLECTION_ERROR, exit_code=2, output="ImportError")
    assert r.errors == 1 and r.passed == 0


def test_parse_jest_and_vitest() -> None:
    for runner in ("jest", "vitest"):
        r = parse_report(runner, json.dumps(JEST), exit_code=1, output="")
        assert (r.passed, r.failed, r.errors, r.skipped) == (1, 1, 1, 1)
        assert r.passed_tests == ["tests/total.test.js::subtotal works"]
        assert "tests/broken.test.js" in r.failed_tests


def test_parse_mocha() -> None:
    data = {"passes": [{"fullTitle": "a works"}], "failures": [{"fullTitle": "b"}], "pending": []}
    r = parse_report("mocha", json.dumps(data), exit_code=1, output="")
    assert (r.passed, r.failed) == (1, 1)


def test_no_report_means_error() -> None:
    r = parse_report("pytest", None, exit_code=4, output="x" * 10_000, timed_out=True)
    assert r.errors == 1 and r.timed_out
    assert len(r.output_tail) == 4000


def test_check_output_drops_line_numbers() -> None:
    ruff = "pkg/a.py:3:8: F401 [*] `os` imported but unused\nFound 1 error.\n"
    mypy = "pkg/a.py:10: error: Incompatible return value  [return-value]\n"
    tsc = "src/a.ts(4,7): error TS2322: Type 'string' is not assignable to type 'number'.\n"
    assert parse_check_output("ruff", ruff) == ["pkg/a.py: F401 [*] `os` imported but unused"]
    assert parse_check_output("typecheck", mypy) == [
        "pkg/a.py: error: Incompatible return value  [return-value]"
    ]
    assert parse_check_output("typecheck", tsc)[0].startswith("src/a.ts: error TS2322")
    eslint = json.dumps([{"filePath": "/w/a.js", "messages": [{"ruleId": "no-undef",
                                                                "message": "x"}]}])
    assert parse_check_output("eslint", eslint) == ["/w/a.js: no-undef x"]


def test_new_issues_and_newly_failing() -> None:
    assert new_issues(["a", "b"], ["b", "a", "c", "c"]) == ["c", "c"]
    assert new_issues(["a"], []) == []
    before = TestRunResult(exit_code=0, passed=2, passed_tests=["t1", "t2"])
    after = TestRunResult(exit_code=1, passed=1, failed=1, passed_tests=["t1"])
    assert newly_failing(before, after) == ["t2"]


# ---------- real Docker (slow, needs Docker running + internet for the install stage) ----------

needs_docker = pytest.mark.skipif(not DOCKER_TESTS, reason="set PP_DOCKER_TESTS=1 to run")


@pytest.fixture
def calc_repo(tmp_path: Path) -> Path:
    src = TOY_REPOS / "py-calculator-bug"
    if not src.is_dir():
        pytest.skip("toy repo not found")
    dst = tmp_path / "repo"
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.egg-info"))
    return dst


@needs_docker
def test_docker_baseline_failing_test_and_no_network(calc_repo: Path) -> None:
    from app.languages.detect import detect_language
    from app.sandbox.docker_runner import DockerSandbox

    profile = detect_language(calc_repo)
    setup = profile.setup(calc_repo)
    sandbox = DockerSandbox()
    image = sandbox.prepare(calc_repo, setup)
    try:
        base = sandbox.run_tests(image, calc_repo, profile, setup)
        assert base.passed == 9 and base.failed == 0

        # A new failing test is seen as failed, and only that file runs.
        (calc_repo / "tests" / "test_extra.py").write_text("def test_bad():\n    assert 1 == 2\n")
        run = sandbox.run_tests(image, calc_repo, profile, setup, ["tests/test_extra.py"])
        assert run.failed_tests == ["tests/test_extra.py::test_bad"] and run.passed == 0

        # The test stage has no network.
        probe = "import socket; socket.create_connection(('pypi.org', 443), timeout=3)"
        net = sandbox.run(image, calc_repo, ["python", "-c", probe], timeout=30)
        assert net.exit_code != 0

        # A command that runs too long is stopped.
        slow = sandbox.run(image, calc_repo, ["sleep", "30"], timeout=2)
        assert slow.timed_out
    finally:
        sandbox.remove_image(image)
