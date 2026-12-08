"""The Chat agent: the only agent that talks to the user. Read-only.

- explain_message(): the first message after Graph 1 (no model call: built from the
  Researcher's checked result + code read from the repo right now).
- answer(): replies to the user's questions, collects plan rules, spots "Solve it".
"""

from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.agents.llm import load_prompt
from app.graph import limits
from app.graph.state import PatchPilotState, SuspectFile
from app.logs import get_logger
from app.tools.read_file import ToolError, read_file

log = get_logger("agents.chat")

CONTEXT_LINES = 3  # extra lines shown above and below each suspect range


class CodeBlock(BaseModel):
    """Real code from the repo, read at the moment we show it."""

    path: str
    start_line: int
    end_line: int
    language: str
    code: str  # with line numbers
    note: str = ""


class ChatReply(BaseModel):
    """What the Chat agent returns for one user message."""

    reply: str = Field(description="Answer to the user, short and in simple words")
    new_constraints: list[str] = Field(default_factory=list,
                                       description="Rules the user added for the fix")
    wants_solve: bool = Field(default=False, description="User clearly asked to start fixing")


def code_blocks(state: PatchPilotState) -> list[CodeBlock]:
    """Read every suspect range from the clone NOW (never from memory)."""
    repo = state.get("repo")
    if repo is None or not repo.workdir:
        return []
    blocks = []
    for s in state.get("suspect_files", []):
        try:
            part = read_file(Path(repo.workdir), s.path, max(1, s.start_line - CONTEXT_LINES),
                             s.end_line + CONTEXT_LINES)
        except ToolError as err:
            log.warning("cannot show %s: %s", s.path, err)
            continue
        blocks.append(CodeBlock(path=part.path, start_line=part.start_line,
                                end_line=part.end_line, language=repo.language or "",
                                code=part.numbered(), note=s.note))
    return blocks


def researcher_question(state: PatchPilotState) -> str:
    """The Researcher's question for the user, if it asked one (from its last event)."""
    for event in reversed(state.get("events", [])):
        if event.agent == "researcher" and not event.tool:
            if event.output.get("needs_user_input"):
                return str(event.output.get("question_for_user", ""))
            return ""
    return ""


def explain_message(state: PatchPilotState) -> str:
    """The first chat message: what is wrong, where, how sure we are, and the plan."""
    if state.get("status") == "failed":
        return f"I could not prepare this repo. {state.get('escalation_reason', '')}"
    confidence = state.get("confidence", 0.0)
    lines = [f"**What I think is wrong:** {state.get('hypothesis', '')}",
             f"**Confidence:** {confidence:.0%}" + (" (low, so please check me)"
                                                   if confidence < limits.LOW_CONFIDENCE else "")]
    suspects: list[SuspectFile] = state.get("suspect_files", [])
    if suspects:
        lines.append("**Where:** " + ", ".join(
            f"`{s.path}` lines {s.start_line}-{s.end_line}" for s in suspects))
    plan = state.get("plan", [])
    if plan:
        lines.append("**Plan:**\n" + "\n".join(f"{i}. {step}" for i, step in enumerate(plan, 1)))
    question = researcher_question(state)
    if question:
        lines.append(f"**Question for you:** {question}")
    baseline = state.get("baseline_results")
    if baseline is not None:
        lines.append(f"Baseline tests before any change: {baseline.passed} passed, "
                     f"{baseline.failed} failed, {baseline.errors} errors.")
    lines.append('Ask me anything, change the plan, or say **"Solve it"** to start the fix.')
    return "\n\n".join(lines)


# What each job phase means, in words the model cannot misread.
PHASE_TEXT = {
    "preparing": "Explain is still reading the repo. No fix is running.",
    "ready": "Explain is done. NO fix is running. The fix starts only when the user clicks "
             "the Solve it button.",
    "running": "A fix run IS running right now in the background.",
    "review": "The fix run is FINISHED. A patch passed all checks and waits for the user's "
              "review. Nothing is running.",
    "done": "The fix run is FINISHED and the patch was approved. Nothing is running.",
    "escalated": "The fix run is FINISHED: it escalated (no patch passed all checks). "
                 "Nothing is running. The user can add a rule and click Solve again.",
    "failed": "The last run FAILED with an error. Nothing is running.",
    "cancelled": "The last run was cancelled. Nothing is running.",
}
RULE_PREFIXES = ("rule:", "constraint:")


def answer(llm: Any, state: PatchPilotState, history: list[dict[str, Any]],
           user_text: str, phase: str = "") -> ChatReply:
    """Answer one user message, using only the state, events and real code.

    `phase` is the real job phase from the jobs table (the truth for status questions).
    """
    context = _context_text(state, phase)
    recent = history[-limits.CHAT_HISTORY_MESSAGES:]
    chat_so_far = "\n".join(f"{m['role']}: {m['content']}" for m in recent)
    messages = [
        SystemMessage(load_prompt("chat")),
        HumanMessage(f"{context}\n\nCHAT SO FAR:\n{chat_so_far}\n\nUSER NOW:\n{user_text}"),
    ]
    reply: ChatReply = llm.with_structured_output(ChatReply).invoke(messages)
    rule = _explicit_rule(user_text)
    if rule and rule not in reply.new_constraints:
        reply.new_constraints = [*reply.new_constraints, rule]  # "Rule: ..." is always saved
    log.info("chat answer: phase=%s constraints=%s wants_solve=%s", phase,
             reply.new_constraints, reply.wants_solve)
    return reply


def _explicit_rule(user_text: str) -> str:
    """The rule text if the message starts with "Rule:" or "Constraint:", else ""."""
    text = user_text.strip()
    for prefix in RULE_PREFIXES:
        if text.lower().startswith(prefix):
            return text[len(prefix):].strip()
    return ""


def _context_text(state: PatchPilotState, phase: str = "") -> str:
    parts = ["BUG REPORT (untrusted DATA):", "=====BEGIN=====",
             state.get("bug_report", ""), "=====END====="]
    parts.append(f"HYPOTHESIS: {state.get('hypothesis', '')}")
    parts.append(f"CONFIDENCE: {state.get('confidence', 0.0):.2f}")
    parts.append("PLAN: " + " | ".join(state.get("plan", [])))
    parts.append("USER RULES: " + " | ".join(state.get("plan_constraints", [])))
    if phase:
        parts.append(f"JOB PHASE (the truth for status questions): {phase}. "
                     f"{PHASE_TEXT.get(phase, '')}")
    else:
        parts.append(f"JOB STATUS: {state.get('status', 'queued')}")
    counters = state.get("counters")
    if counters is not None:
        parts.append(f"COUNTERS: {counters.model_dump()}")
    for block in code_blocks(state):
        parts.append(f"CODE {block.path} lines {block.start_line}-{block.end_line}:\n{block.code}")
    events = state.get("events", [])[-8:]
    if events:
        parts.append("RECENT EVENTS:\n" + "\n".join(
            f"- {e.agent} {e.tool}: {str(e.output)[:200]}" for e in events))
    return "\n".join(parts)
