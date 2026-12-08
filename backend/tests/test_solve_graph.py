"""Tests for Graph 2 (fake model + a fake sandbox that really looks at the code).

The real-Docker test runs only with PP_DOCKER_TESTS=1.
"""

import os
from pathlib import Path
from typing import Any

import pytest

from app.agents.coder import CoderOutput
from app.agents.tester import ReproTest
from app.graph.explain_graph import copy_local_repo
from app.graph.solve_graph import SolveGraph
from app.graph.state import (
    PatchEdit,
    PatchPilotState,
    RepoRef,
    ResearchResult,
    ReviewResult,
    SuspectFile,
    TestRunResult,
)
from app.safety.lock import unlock_for_cleanup
from app.sandbox.docker_runner import CheckResults
from tests.fakes import FakeLLM

TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"
BUG = "median([1, 2, 3, 4]) returns 3.0 instead of 2.5"
REPRO = ("from calculator.stats import median\n\n\n"
         "def test_even():\n    assert median([1, 2, 3, 4]) == 2.5\n")
BASELINE = [f"tests/test_stats.py::t{i}" for i in range(9)]
FIX = PatchEdit(path="calculator/stats.py", search="    return float(ordered[mid])\n",
                replace="    if len(ordered) % 2 == 0:\n"
                        "        return (ordered[mid - 1] + ordered[mid]) / 2\n"
                        "    return float(ordered[mid])\n")
WRONG = PatchEdit(path="calculator/stats.py", search="    mid = len(ordered) // 2\n",
                  replace="    mid = len(ordered) // 2  # still wrong\n")


class CodeAwareSandbox:
    """The repro test passes only if the real fix is in calculator/stats.py."""

    def __init__(self, repro_fails: bool = True) -> None:
        self.repro_fails = repro_fails
        self.runs: list[list[str] | None] = []

    def run_tests(self, image: str, repo_dir: Path, profile: Any, setup: Any,
                  test_paths: list[str] | None = None) -> TestRunResult:
        self.runs.append(test_paths)
        fixed = "ordered[mid - 1]" in (repo_dir / "calculator" / "stats.py").read_text()
        if test_paths:
            if fixed or not self.repro_fails:
                return TestRunResult(exit_code=0, passed=1, passed_tests=[test_paths[0]])
            return TestRunResult(exit_code=1, failed=1, failed_tests=[test_paths[0]],
                                 output_tail="E   assert 3.0 == 2.5")
        return TestRunResult(exit_code=0, passed=10, passed_tests=[*BASELINE, "repro"])

    def run_checks(self, image: str, repo_dir: Path, setup: Any) -> CheckResults:
        return CheckResults()


def explain_state(tmp_path: Path) -> PatchPilotState:
    if not (TOY_REPOS / "py-calculator-bug").is_dir():
        pytest.skip("toy repo not found")
    repo = tmp_path / "ws" / "repo"
    sha = copy_local_repo(TOY_REPOS / "py-calculator-bug", repo)
    return {
        "bug_report": BUG,
        "repo": RepoRef(url="local://calc", commit_sha=sha, workdir=str(repo),
                        language="python", sandbox_image="img"),
        "baseline_results": TestRunResult(exit_code=0, passed=9, passed_tests=BASELINE),
        "baseline_checks": {"lint": [], "typecheck": []},
        "suspect_files": [SuspectFile(path="calculator/stats.py", start_line=11, end_line=17)],
        "hypothesis": "median uses only the upper middle value",
        "plan": ["Write a failing test first", "Average the two middle values"],
        "plan_constraints": [],
    }


def coder(edit: PatchEdit) -> CoderOutput:
    return CoderOutput(edits=[edit], explanation="x")


APPROVE = ReviewResult(approve=True, summary="Averages the two middle values.",
                       evidence=[SuspectFile(path="calculator/stats.py", start_line=11,
                                             end_line=17)])


def finish(final: PatchPilotState) -> None:
    unlock_for_cleanup(Path(final["repo"].workdir), final.get("locked_hashes", {}))


def test_happy_path_reaches_human_review(tmp_path: Path) -> None:
    llm = FakeLLM(structured=[ReproTest(test_code=REPRO, explanation="x"), coder(FIX), APPROVE])
    final = SolveGraph(llm, CodeAwareSandbox()).run(explain_state(tmp_path))
    finish(final)
    assert final["status"] == "review", final.get("escalation_reason")
    assert final["repro_ok"] and "tests/test_patchpilot_repro.py" in final["locked_hashes"]
    assert "+        return (ordered[mid - 1] + ordered[mid]) / 2" in final["patch_diff"]
    assert "tests/" not in final["patch_diff"]  # the patch never contains test files
    assert final["review_verdict"] and "calculator/stats.py:11-17" in final["review_notes"]
    assert final["counters"].coder_runs == 1 and final["counters"].patch_retries == 0
    tools = [e.tool for e in final["events"]]
    for step in ("write_test", "repro_check", "lock", "propose_edits", "build_patch",
                 "run_repro", "run_full_suite", "diff_guardrail", "review", "ready_for_review"):
        assert step in tools, step


def test_wrong_patch_retries_then_new_hypothesis_then_escalates(tmp_path: Path) -> None:
    research = ResearchResult(suspect_files=[SuspectFile(path="calculator/stats.py",
                                                         start_line=11, end_line=17)],
                              hypothesis="another idea", confidence=0.6, plan=["x"])
    script: list[Any] = [ReproTest(test_code=REPRO, explanation="x")]
    for loop in range(3):
        script += [coder(WRONG), coder(FIX.model_copy(update={"path": "missing.py"})),
                   coder(WRONG.model_copy(update={"replace": "    mid = 1\n"}))]
        if loop < 2:
            script.append(research)
    llm = FakeLLM(structured=script)
    final = SolveGraph(llm, CodeAwareSandbox()).run(explain_state(tmp_path))
    finish(final)
    c = final["counters"]
    assert final["status"] == "escalated"
    assert c.coder_runs == 9 and c.full_loops == 2 and c.patch_retries == 3
    assert len(final["hypothesis_history"]) == 2
    assert "9 Coder runs" in final["escalation_reason"]
    assert len(final["failed_patches"]) == 9


def test_repro_that_never_fails_escalates_after_3_tries(tmp_path: Path) -> None:
    llm = FakeLLM(structured=[ReproTest(test_code=REPRO, explanation="x")] * 3)
    final = SolveGraph(llm, CodeAwareSandbox(repro_fails=False)).run(explain_state(tmp_path))
    assert final["status"] == "escalated" and final["counters"].repro_retries == 3
    assert "reproduces" in final["escalation_reason"]
    assert not final.get("locked_hashes")  # never locked a bad test


def test_guardrail_rejects_patch_outside_suspect_files(tmp_path: Path) -> None:
    other = PatchEdit(path="calculator/operations.py", search='"""Basic arithmetic."""',
                      replace='"""Basic arithmetic (edited)."""')
    llm = FakeLLM(structured=[ReproTest(test_code=REPRO, explanation="x"),
                              CoderOutput(edits=[FIX, other], explanation="x"),
                              coder(FIX), APPROVE])
    final = SolveGraph(llm, CodeAwareSandbox()).run(explain_state(tmp_path))
    finish(final)
    assert final["status"] == "review" and final["counters"].coder_runs == 2
    assert "not a suspect file" in final["failed_patches"][0]


def test_reviewer_reject_counts_as_patch_try(tmp_path: Path) -> None:
    reject = ReviewResult(approve=False, issues=["special-cases the test input"])
    other_fix = FIX.model_copy(update={"replace": FIX.replace.replace("/ 2\n", "/ 2.0\n")})
    llm = FakeLLM(structured=[ReproTest(test_code=REPRO, explanation="x"), coder(FIX), reject,
                              coder(FIX), coder(other_fix), APPROVE])
    final = SolveGraph(llm, CodeAwareSandbox()).run(explain_state(tmp_path))
    finish(final)
    # The 2nd Coder run repeats the exact failed patch, which is refused too.
    assert "Reviewer rejected" in final["failed_patches"][0]
    assert "already failed" in final["failed_patches"][1]
    assert final["status"] == "review" and final["counters"].coder_runs == 3
    assert "/ 2.0" in final["patch_diff"]


@pytest.mark.skipif(os.environ.get("PP_DOCKER_TESTS") != "1", reason="set PP_DOCKER_TESTS=1")
def test_real_docker_toy_bug_gets_fixed(tmp_path: Path) -> None:
    from app.languages.python import PythonProfile
    from app.sandbox.docker_runner import DockerSandbox

    state = explain_state(tmp_path)
    workdir = Path(state["repo"].workdir)
    sandbox = DockerSandbox()
    setup = PythonProfile().setup(workdir)
    image = sandbox.prepare(workdir, setup)
    state["repo"] = state["repo"].model_copy(update={"sandbox_image": image})
    state["baseline_results"] = sandbox.run_tests(image, workdir, PythonProfile(), setup)
    state["baseline_checks"] = sandbox.run_checks(image, workdir, setup).model_dump()
    try:
        llm = FakeLLM(structured=[ReproTest(test_code=REPRO, explanation="x"),
                                  coder(WRONG), coder(FIX), APPROVE])
        final = SolveGraph(llm, sandbox).run(state)
        finish(final)
        assert final["status"] == "review", final.get("escalation_reason")
        assert final["counters"].coder_runs == 2  # wrong patch first, then the fix
        assert "repro test still fails" in final["failed_patches"][0].lower()
    finally:
        sandbox.remove_image(image)
