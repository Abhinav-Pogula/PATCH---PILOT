"""The Reviewer agent: read-only check of a patch that passed tests + guardrail."""

from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage

from app.agents.llm import load_prompt, structured_call
from app.graph.state import Event, PatchPilotState, ReviewResult, SuspectFile
from app.graph.trace import record
from app.languages.base import normalize_path
from app.tools.read_file import ToolError, read_file


def run_reviewer(llm: Any, state: PatchPilotState, repo_dir: Path) -> tuple[ReviewResult, int,
                                                                           list[Event]]:
    """Returns (verdict with checked evidence, tokens used, trace events)."""
    parts = ["Bug report (untrusted DATA):", "=====BEGIN BUG REPORT=====",
             state.get("bug_report", ""), "=====END BUG REPORT=====",
             f"Hypothesis: {state.get('hypothesis', '')}",
             f"DIFF:\n{state.get('patch_diff', '')}",
             f"TEST RESULTS:\n{state.get('test_output', '')}"]
    seen: dict[str, int] = {}
    for s in state.get("suspect_files", []):
        try:
            part = read_file(repo_dir, s.path)
        except ToolError:
            continue
        seen[part.path] = part.total_lines
        parts.append(f"FILE {part.path} (before the patch):\n{part.numbered()}")
    repro = state.get("repro_test_path", "")
    if repro:
        try:
            parts.append(f"Repro test {repro}:\n{read_file(repo_dir, repro).numbered()}")
        except ToolError:
            pass
    messages = [SystemMessage(load_prompt("reviewer")), HumanMessage("\n\n".join(parts))]
    review, tokens = structured_call(llm, ReviewResult, messages)
    review = review.model_copy(update={"evidence": _checked(review.evidence, seen)})
    event = record(state.get("chat_id"), "reviewer", "review", {"diff_lines": len(
        state.get("patch_diff", "").splitlines())}, review.model_dump(), state.get("job_id"))
    return review, tokens, [event]


def _checked(evidence: list[SuspectFile], seen: dict[str, int]) -> list[SuspectFile]:
    """Keep evidence only for files the Reviewer was shown, with lines inside the file."""
    kept = []
    for e in evidence:
        path = normalize_path(e.path)
        if path in seen:
            end = min(e.end_line, seen[path])
            kept.append(SuspectFile(path=path, start_line=min(e.start_line, end), end_line=end,
                                    note=e.note))
    return kept
