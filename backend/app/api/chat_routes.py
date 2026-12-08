"""Explain chat endpoints. No logic here: call agents/, graph/ and database/."""

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException
from github import GithubException
from pydantic import BaseModel, model_validator

from app.agents import chat as chat_agent
from app.agents.llm import LLMNotConfiguredError, get_chat_model
from app.database import chats, jobs
from app.database.events import list_events
from app.github import github_client
from app.github.github_client import RepoUrlError
from app.graph.explain_graph import (
    ExplainGraph,
    copy_local_repo,
    new_explain_state,
    workspace_for,
)
from app.graph.state import JobStatus, PatchPilotState, state_from_json, state_to_json
from app.logs import get_logger

log = get_logger("api.chat")
router = APIRouter(prefix="/api/chat", tags=["chat"])
TOY_REPOS = Path(__file__).resolve().parents[3] / "toy-repos"


class StartChat(BaseModel):
    """Either a GitHub issue (repo_url + issue_number) or, for toy repos, a local folder."""

    repo_url: str = ""
    issue_number: int | None = None
    local_path: str = ""  # DEV ONLY: a toy repo folder with an ISSUE.md

    @model_validator(mode="after")
    def one_source(self) -> "StartChat":
        if not self.local_path and not (self.repo_url and self.issue_number):
            raise ValueError("Give repo_url + issue_number, or local_path")
        return self


class StartReply(BaseModel):
    chat_id: str
    job_id: str
    status: str


class UserMessage(BaseModel):
    content: str


class ChatView(BaseModel):
    """Everything the issue page needs to draw the chat."""

    chat_id: str
    job_id: str
    status: str  # preparing, ready, failed, running, review, done, escalated...
    messages: list[dict[str, Any]]
    hypothesis: str = ""
    confidence: float = 0.0
    plan: list[str] = []
    plan_constraints: list[str] = []
    code_blocks: list[chat_agent.CodeBlock] = []


@router.post("/start", response_model=StartReply)
def start_chat(body: StartChat, background: BackgroundTasks) -> StartReply:
    """Create the chat and start Graph 1 (pre-flight + Researcher) in the background."""
    if body.local_path:
        folder = Path(body.local_path).resolve()
        if folder.parent != TOY_REPOS:
            raise HTTPException(400, "Choose a bundled practice repository.")
        issue_file = folder / "ISSUE.md"
        if not issue_file.is_file():
            raise HTTPException(400, f"No ISSUE.md in {folder}")
        repo_url, bug_report = f"local://{folder.name}", issue_file.read_text(encoding="utf-8")
    else:
        repo_url = body.repo_url
        try:
            issue = github_client.get_issue(body.repo_url, body.issue_number or 0)
        except RepoUrlError as err:
            raise HTTPException(400, str(err)) from err
        except GithubException as err:
            raise HTTPException(404 if err.status == 404 else 502, "Could not read the issue") \
                from err
        bug_report = f"# {issue.title}\n\n{issue.body}"
    chat_id = chats.create_chat(repo_url, body.issue_number)
    job_id = jobs.create_job(chat_id)
    workdir, sha = "", ""
    if body.local_path:
        sha = copy_local_repo(folder, workspace_for(chat_id))
        workdir = str(workspace_for(chat_id))
    state = new_explain_state(chat_id, repo_url, bug_report, workdir, sha)
    state["job_id"] = job_id
    jobs.update_job(job_id, "queued", {**state_to_json(state), "phase": "preparing"})
    background.add_task(run_explain, chat_id, job_id, state)
    log.info("chat %s started for %s", chat_id, repo_url)
    return StartReply(chat_id=chat_id, job_id=job_id, status="preparing")


def _failed_state(state: PatchPilotState, reason: str) -> PatchPilotState:
    """Return a shallow copy of state marked as failed without widening the TypedDict."""
    failed = state.copy()
    failed["status"] = "failed"
    failed["escalation_reason"] = reason
    return failed


def run_explain(chat_id: str, job_id: str, state: PatchPilotState) -> None:
    """Background task: run Graph 1, save the state, post the explain message."""
    final: PatchPilotState
    try:
        final = ExplainGraph(get_chat_model()).run(state)
    except LLMNotConfiguredError as err:
        final = _failed_state(state, str(err))
    except Exception as err:  # noqa: BLE001 - report every crash in the chat, never hide it
        log.exception("explain crashed")
        final = _failed_state(state, f"Explain crashed: {err}")
    phase = "failed" if final.get("status") == "failed" else "ready"
    status: JobStatus = "failed" if phase == "failed" else "queued"
    jobs.update_job(job_id, status, {**state_to_json(final), "phase": phase})
    chats.add_message(chat_id, "assistant", chat_agent.explain_message(final))


@router.get("/{chat_id}", response_model=ChatView)
def get_chat(chat_id: str) -> ChatView:
    """Messages + Researcher result + code blocks read from the repo right now."""
    job, state, phase = _load(chat_id)
    return ChatView(
        chat_id=chat_id, job_id=str(job["id"]), status=phase,
        messages=chats.list_messages(chat_id),
        hypothesis=state.get("hypothesis", ""), confidence=state.get("confidence", 0.0),
        plan=state.get("plan", []), plan_constraints=state.get("plan_constraints", []),
        code_blocks=chat_agent.code_blocks(state) if phase != "preparing" else [],
    )


@router.post("/{chat_id}/message", response_model=chat_agent.ChatReply)
def send_message(chat_id: str, body: UserMessage) -> chat_agent.ChatReply:
    """The user asks something. Rules they add are saved as plan_constraints."""
    job, state, phase = _load(chat_id)
    if phase == "preparing":
        raise HTTPException(409, "Still reading the repo. Try again in a few seconds.")
    history = chats.list_messages(chat_id)
    chats.add_message(chat_id, "user", body.content)
    try:
        reply = chat_agent.answer(get_chat_model(), state, history, body.content, phase)
    except LLMNotConfiguredError as err:
        raise HTTPException(503, str(err)) from err
    if reply.new_constraints:
        state["plan_constraints"] = [*state.get("plan_constraints", []), *reply.new_constraints]
        jobs.update_job(str(job["id"]), job["status"], {**state_to_json(state), "phase": phase})
    chats.add_message(chat_id, "assistant", reply.reply)
    return reply


@router.get("/{chat_id}/events")
def get_events(chat_id: str, after_id: int = 0) -> list[dict[str, Any]]:
    """Trace panel data: every agent step (agent, tool, input, output), oldest first.

    Each row also gets a short text "summary", so the UI never has to draw a raw dict.
    """
    rows = list_events(chat_id, after_id=after_id)
    return [{**row, "summary": event_summary(row)} for row in rows]


def event_summary(row: dict[str, Any], limit: int = 160) -> str:
    """One short line of text for an event: its output as compact JSON, cut to `limit`.

    Never empty: the UI falls back to the raw output object when the summary is "".
    """
    output = row.get("output") or row.get("input")
    if not output:
        return "(no output)"
    if isinstance(output, str):
        text = output
    else:
        text = json.dumps(output, ensure_ascii=False, default=str)
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _load(chat_id: str) -> tuple[dict[str, Any], PatchPilotState, str]:
    job = jobs.latest_job_for_chat(chat_id)
    if job is None:
        raise HTTPException(404, "Chat not found")
    data = dict(job.get("state") or {})
    phase = str(data.pop("phase", "ready"))
    if job["status"] not in ("queued", "failed"):
        phase = str(job["status"])  # a Solve job is running or finished
    return job, state_from_json(data), phase
