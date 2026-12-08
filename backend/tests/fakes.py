"""Fake model and fake sandbox, so agent and graph tests need no API key and no Docker."""

from pathlib import Path
from typing import Any

from langchain_core.messages import AIMessage
from pydantic import BaseModel

from app.graph.state import TestRunResult
from app.sandbox.docker_runner import CheckResults


class FakeLLM:
    """Plays back scripted replies. tool_turns: AIMessages for the tool loop.
    structured: objects returned by with_structured_output(...).invoke(), in order."""

    def __init__(self, tool_turns: list[AIMessage] | None = None,
                 structured: list[BaseModel] | None = None) -> None:
        self.tool_turns = list(tool_turns or [])
        self.structured = list(structured or [])
        self.seen: list[Any] = []  # every message list the model was given

    def bind_tools(self, tools: list[Any]) -> "FakeLLM":
        self.tool_names = [t.name for t in tools]
        return self

    def invoke(self, messages: list[Any]) -> AIMessage:
        self.seen.append(messages)
        return self.tool_turns.pop(0) if self.tool_turns else AIMessage(content="done")

    def with_structured_output(self, _model: type, include_raw: bool = False) -> "_Structured":
        return _Structured(self)


class _Structured:
    def __init__(self, llm: FakeLLM) -> None:
        self.llm = llm

    def invoke(self, messages: list[Any]) -> BaseModel:
        self.llm.seen.append(messages)
        return self.llm.structured.pop(0)


def tool_call(name: str, args: dict[str, Any], call_id: str = "c1") -> AIMessage:
    return AIMessage(content="", tool_calls=[{"name": name, "args": args, "id": call_id}])


class FakeSandbox:
    """Pretends to install and run tests."""

    def __init__(self, passed: int = 9) -> None:
        self.passed = passed
        self.prepared: list[Path] = []

    def prepare(self, repo_dir: Path, setup: Any) -> str:
        self.prepared.append(repo_dir)
        return "patchpilot-job:fake"

    def run_tests(self, image: str, repo_dir: Path, profile: Any, setup: Any,
                  test_paths: list[str] | None = None) -> TestRunResult:
        return TestRunResult(exit_code=0, passed=self.passed)

    def run_checks(self, image: str, repo_dir: Path, setup: Any) -> CheckResults:
        return CheckResults(lint=["a.py: F401 unused"], typecheck=[])
