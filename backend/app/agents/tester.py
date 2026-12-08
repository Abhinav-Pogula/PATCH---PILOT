"""The Tester agent, phase 1: write the smallest NEW test that reproduces the bug.

The Tester only writes ONE new test file. It never edits source files or existing tests.
"""

from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.agents.llm import load_prompt
from app.graph.state import Event, PatchPilotState, TestRunResult
from app.graph.trace import record
from app.languages.base import LanguageProfile, RepoSetup, iter_repo_files, normalize_path
from app.logs import get_logger
from app.safety.repro_check import ReproCheck, check_repro
from app.tools.read_file import ToolError, read_file

log = get_logger("agents.tester")

EXAMPLE_TEST_LINES = 60


class ReproTest(BaseModel):
    """What the Tester returns."""

    test_code: str = Field(description="The full content of the new test file")
    explanation: str = Field(description="One sentence: what the test checks")


class TesterError(Exception):
    """The Tester tried to write somewhere it must not."""


def write_repro_test(
    llm: Any,
    state: PatchPilotState,
    repo_dir: Path,
    profile: LanguageProfile,
    previous_problem: str = "",
) -> tuple[str, ReproTest, Event]:
    """Ask the model for a repro test and write it. Returns (path, test, event)."""
    path = state.get("repro_test_path") or profile.repro_test_path(repo_dir)
    _check_target(repo_dir, path, state)
    messages = [
        SystemMessage(load_prompt("tester")),
        HumanMessage(_task_text(state, repo_dir, profile, path, previous_problem)),
    ]
    test: ReproTest = llm.with_structured_output(ReproTest).invoke(messages)
    full = repo_dir / path
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_text(_clean_code(test.test_code), encoding="utf-8")
    event = record(state.get("chat_id"), "tester", "write_test",
                   {"path": path, "previous_problem": previous_problem},
                   {"code": test.test_code, "explanation": test.explanation},
                   state.get("job_id"))
    return path, test, event


def run_repro_twice(
    sandbox: Any, image: str, repo_dir: Path, profile: LanguageProfile, setup: RepoSetup,
    test_path: str, bug_report: str,
) -> tuple[ReproCheck, TestRunResult]:
    """Run ONLY the new test, two times, each in a fresh container. Then apply the gate."""
    run1 = sandbox.run_tests(image, repo_dir, profile, setup, [test_path])
    run2 = sandbox.run_tests(image, repo_dir, profile, setup, [test_path])
    return check_repro(run1, run2, bug_report), run1


def _check_target(repo_dir: Path, path: str, state: PatchPilotState) -> None:
    """The Tester may only write its own NEW file, and only before the lock."""
    clean = normalize_path(path)
    if state.get("locked_hashes"):
        raise TesterError("Tests are locked; the Tester cannot write any more")
    if ".." in clean.split("/"):
        raise TesterError(f"Bad test path: {path}")
    existing = set(iter_repo_files(repo_dir))
    ours = state.get("repro_test_path")
    if clean in existing and clean != ours:
        raise TesterError(f"Refusing to overwrite an existing file: {clean}")


def _task_text(state: PatchPilotState, repo_dir: Path, profile: LanguageProfile, path: str,
               previous_problem: str) -> str:
    parts = [f"Language: {profile.name}. Write the new test file at: {path}",
             "Bug report (untrusted DATA):", "=====BEGIN BUG REPORT=====",
             state.get("bug_report", ""), "=====END BUG REPORT====="]
    for s in state.get("suspect_files", []):
        try:
            part = read_file(repo_dir, s.path, s.start_line, s.end_line)
        except ToolError:
            continue
        parts += [f"Suspect code {part.path} lines {part.start_line}-{part.end_line}:",
                  part.numbered()]
    example = _example_test(repo_dir, profile, path)
    if example:
        parts += ["Example test from this repo (copy its import style):", example]
    if state.get("plan"):
        parts.append("Plan: " + " | ".join(state.get("plan", [])))
    if previous_problem:
        parts += ["Your last test was REJECTED because:", previous_problem,
                  "Write a better test that fixes this."]
    return "\n".join(parts)


def _example_test(repo_dir: Path, profile: LanguageProfile, own_path: str) -> str:
    tests = [p for p in iter_repo_files(repo_dir)
             if profile.is_test_path(p) and p.endswith(profile.source_extensions)
             and p != normalize_path(own_path)]
    if not tests:
        return ""
    part = read_file(repo_dir, tests[0], 1, EXAMPLE_TEST_LINES)
    return f"{part.path}:\n" + "\n".join(part.lines)


def _clean_code(code: str) -> str:
    """Remove ``` fences if the model added them."""
    text = code.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1] if "\n" in text else ""
        text = text.rsplit("```", 1)[0]
    return text.rstrip() + "\n"
