"""Tests for the evaluation harness (fake model + fake sandbox, no Docker or API key)."""

from pathlib import Path
from typing import Any

import pytest

from app.agents.coder import CoderOutput
from app.agents.tester import ReproTest
from app.eval import (
    DEFAULT_TOY_REPOS,
    EvalResult,
    discover_repos,
    evaluate_all,
    evaluate_repo,
    format_table,
    issue_title,
    main,
    summarize_results,
)
from app.graph.state import (
    PatchEdit,
    ResearchResult,
    ReviewResult,
    SuspectFile,
    TestRunResult,
)
from app.sandbox.docker_runner import CheckResults
from tests.fakes import FakeLLM, FakeSandbox

BASELINE = [f"tests/test_stats.py::t{i}" for i in range(9)]
REPRO = (
    "from calculator.stats import median\n\n\n"
    "def test_even():\n    assert median([1, 2, 3, 4]) == 2.5\n"
)
FIX = PatchEdit(
    path="calculator/stats.py",
    search="    return float(ordered[mid])\n",
    replace=(
        "    if len(ordered) % 2 == 0:\n"
        "        return (ordered[mid - 1] + ordered[mid]) / 2\n"
        "    return float(ordered[mid])\n"
    ),
)
RESEARCH = ResearchResult(
    suspect_files=[SuspectFile(path="calculator/stats.py", start_line=11, end_line=17)],
    hypothesis="median returns only the upper middle value for even-length lists",
    confidence=0.95,
    plan=["Add repro test", "Average the two middle values"],
)
APPROVE = ReviewResult(
    approve=True,
    summary="Averages the two middle values.",
    evidence=[SuspectFile(path="calculator/stats.py", start_line=11, end_line=17)],
)


class _SolveSandbox:
    def prepare(self, repo_dir: Path, setup: Any) -> str:
        return "patchpilot-job:fake"

    def run_tests(
        self,
        image: str,
        repo_dir: Path,
        profile: Any,
        setup: Any,
        test_paths: list[str] | None = None,
    ) -> TestRunResult:
        fixed = "ordered[mid - 1]" in (repo_dir / "calculator" / "stats.py").read_text()
        if test_paths:
            if fixed:
                return TestRunResult(exit_code=0, passed=1, passed_tests=[test_paths[0]])
            return TestRunResult(
                exit_code=1,
                failed=1,
                failed_tests=[test_paths[0]],
                output_tail="E   assert 3.0 == 2.5",
            )
        return TestRunResult(exit_code=0, passed=10, passed_tests=[*BASELINE, "repro"])

    def run_checks(self, image: str, repo_dir: Path, setup: Any) -> CheckResults:
        return CheckResults()


def test_discover_repos_lists_all_and_filters() -> None:
    if not DEFAULT_TOY_REPOS.is_dir():
        pytest.skip("toy-repos not found")
    all_repos = discover_repos()
    names = [p.name for p in all_repos]
    assert "py-calculator-bug" in names
    assert len(names) >= 5
    subset = discover_repos(only=["py-calculator-bug"])
    assert [p.name for p in subset] == ["py-calculator-bug"]


def test_discover_repos_errors_on_unknown_and_handles_missing_dir(tmp_path: Path) -> None:
    assert discover_repos(tmp_path / "missing") == []
    with pytest.raises(ValueError, match="Unknown toy repo"):
        discover_repos(only=["no-such-repo"])


def test_issue_title_strips_heading() -> None:
    assert issue_title("\n# Bug: median is wrong\n\ndetails") == "Bug: median is wrong"
    assert issue_title("   \n\n") == ""


def test_summarize_results_computes_aggregates() -> None:
    empty = summarize_results([])
    assert empty.total == 0 and empty.pass_rate == 0.0

    results = [
        EvalResult(
            repo="a",
            status="review",
            passed=True,
            coder_runs=1,
            tokens_used=100,
            duration_seconds=2,
        ),
        EvalResult(
            repo="b",
            status="escalated",
            passed=False,
            coder_runs=3,
            tokens_used=300,
            duration_seconds=4,
        ),
        EvalResult(
            repo="c",
            status="failed",
            passed=False,
            coder_runs=0,
            tokens_used=50,
            duration_seconds=3,
        ),
    ]
    report = summarize_results(results, mode="solve", model="gemini-test")
    assert report.total == 3
    assert report.passed == 1
    assert report.escalated == 1
    assert report.failed == 1
    assert report.pass_rate == pytest.approx(0.3333, abs=1e-4)
    assert report.avg_coder_runs == pytest.approx(1.33, abs=1e-2)
    assert report.avg_duration_seconds == 3.0
    assert report.total_tokens == 450


def test_evaluate_repo_explain_only() -> None:
    repo = DEFAULT_TOY_REPOS / "py-calculator-bug"
    if not repo.is_dir():
        pytest.skip("toy repo not found")
    llm = FakeLLM(structured=[RESEARCH])
    result = evaluate_repo(repo, llm=llm, sandbox=FakeSandbox(passed=9), explain_only=True)
    assert result.passed is True
    assert result.status == "explained"
    assert result.language == "python"
    assert result.baseline_passed == 9
    assert result.hypothesis == RESEARCH.hypothesis


def test_evaluate_repo_and_evaluate_all_solve() -> None:
    if not (DEFAULT_TOY_REPOS / "py-calculator-bug").is_dir():
        pytest.skip("toy repo not found")
    llm = FakeLLM(
        structured=[
            RESEARCH,
            ReproTest(test_code=REPRO, explanation="repro"),
            CoderOutput(edits=[FIX], explanation="fix"),
            APPROVE,
        ]
    )
    report = evaluate_all(
        DEFAULT_TOY_REPOS,
        llm=llm,
        sandbox=_SolveSandbox(),
        only=["py-calculator-bug"],
    )
    assert report.total == 1
    assert report.passed == 1
    row = report.results[0]
    assert row.status == "review"
    assert row.repro_ok is True
    assert row.coder_runs == 1
    assert row.diff_files == 1
    assert row.diff_changed_lines == 2


def test_format_table_contains_repo_and_summary() -> None:
    report = summarize_results(
        [
            EvalResult(
                repo="py-calculator-bug",
                language="python",
                status="review",
                passed=True,
                baseline_passed=9,
                repro_ok=True,
                coder_runs=1,
                diff_files=1,
                diff_changed_lines=2,
                tokens_used=1234,
                duration_seconds=5.5,
            )
        ]
    )
    text = format_table(report)
    assert (
        "| `py-calculator-bug` | python | review | 9 | yes | 1 | 0 | 1f/2l | 1234 | 5.5 |"
        in text
    )
    assert "Summary (solve): 1/1 passed (100%)" in text


def test_main_dry_run_and_unknown_repo(capsys: Any) -> None:
    assert main(["--dry-run"]) == 0
    out = capsys.readouterr().out
    assert "py-calculator-bug" in out

    assert main(["--repos", "does-not-exist"]) == 2
    assert "Unknown toy repo" in capsys.readouterr().out
