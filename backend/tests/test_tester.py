"""Tests for app/agents/tester.py (fake model). The Docker test runs with PP_DOCKER_TESTS=1."""

import os
from pathlib import Path

import pytest

from app.agents.tester import ReproTest, TesterError, run_repro_twice, write_repro_test
from app.graph.explain_graph import copy_local_repo
from app.graph.state import PatchPilotState, SuspectFile, TestRunResult
from app.languages.python import PythonProfile
from tests.fakes import FakeLLM

TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"
BUG = "median([1, 2, 3, 4]) returns 3.0 instead of 2.5"
GOOD_TEST = (
    "from calculator.stats import median\n\n\n"
    "def test_median_even_length():\n    assert median([1, 2, 3, 4]) == 2.5\n"
)


def calc(tmp_path: Path) -> Path:
    if not (TOY_REPOS / "py-calculator-bug").is_dir():
        pytest.skip("toy repo not found")
    copy_local_repo(TOY_REPOS / "py-calculator-bug", tmp_path / "repo")
    return tmp_path / "repo"


def state() -> PatchPilotState:
    return {"bug_report": BUG, "plan": ["Write a failing test first"],
            "suspect_files": [SuspectFile(path="calculator/stats.py", start_line=11, end_line=17)]}


def test_writes_new_test_file_with_real_context(tmp_path: Path) -> None:
    repo = calc(tmp_path)
    llm = FakeLLM(structured=[ReproTest(test_code="```python\n" + GOOD_TEST + "```",
                                        explanation="even list median")])
    path, _, event = write_repro_test(llm, state(), repo, PythonProfile())
    assert path == "tests/test_patchpilot_repro.py"
    assert (repo / path).read_text() == GOOD_TEST  # ``` fences removed
    prompt = llm.seen[0][1].content
    assert "def median" in prompt  # real suspect code
    assert "tests/test_" in prompt  # an example test for import style
    assert event.agent == "tester" and event.tool == "write_test"


def test_refuses_existing_file_and_after_lock(tmp_path: Path) -> None:
    repo = calc(tmp_path)
    llm = FakeLLM(structured=[ReproTest(test_code="x", explanation="x")])
    with pytest.raises(TesterError):
        write_repro_test(llm, state(), repo, _OverwritingProfile())
    with pytest.raises(TesterError):
        write_repro_test(llm, {**state(), "locked_hashes": {"a": "b"}}, repo, PythonProfile())


class _OverwritingProfile(PythonProfile):
    def repro_test_path(self, repo_dir: Path) -> str:
        return "tests/test_stats.py"  # an EXISTING test: must be refused


class _ScriptedSandbox:
    def __init__(self, runs: list[TestRunResult]) -> None:
        self.runs = runs
        self.paths: list[list[str] | None] = []

    def run_tests(self, image: str, repo_dir: Path, profile: object, setup: object,
                  test_paths: list[str] | None = None) -> TestRunResult:
        self.paths.append(test_paths)
        return self.runs.pop(0)


def test_run_repro_twice_runs_only_the_new_test(tmp_path: Path) -> None:
    fail = TestRunResult(exit_code=1, failed=1, failed_tests=["t"],
                         output_tail="E  assert 3.0 == 2.5")
    sandbox = _ScriptedSandbox([fail, fail])
    check, _ = run_repro_twice(sandbox, "img", tmp_path, PythonProfile(), None,  # type: ignore[arg-type]
                               "tests/test_patchpilot_repro.py", BUG)
    assert check.ok and sandbox.paths == [["tests/test_patchpilot_repro.py"]] * 2


@pytest.mark.skipif(os.environ.get("PP_DOCKER_TESTS") != "1", reason="set PP_DOCKER_TESTS=1")
def test_real_docker_repro_fails_for_right_reason(tmp_path: Path) -> None:
    from app.safety.lock import apply_lock, unlock_for_cleanup
    from app.sandbox.docker_runner import DockerSandbox

    repo = calc(tmp_path)
    profile = PythonProfile()
    setup = profile.setup(repo)
    sandbox = DockerSandbox()
    image = sandbox.prepare(repo, setup)
    try:
        llm = FakeLLM(structured=[ReproTest(test_code=GOOD_TEST, explanation="x")])
        path, _, _ = write_repro_test(llm, state(), repo, profile)
        check, _ = run_repro_twice(sandbox, image, repo, profile, setup, path, BUG)
        assert check.ok, check.reason
        assert "2.5" in check.error_log
        hashes = apply_lock(repo, profile, path)
        assert path in hashes
        unlock_for_cleanup(repo, hashes)
    finally:
        sandbox.remove_image(image)
