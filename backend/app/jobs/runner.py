"""Runs Graph 2 ("Solve it") in a background thread, saves the state after every step,
and stops between steps when the user presses Cancel."""

import threading
from typing import Any

from app.agents.llm import get_chat_model
from app.database import chats, jobs
from app.graph.solve_graph import SolveGraph
from app.graph.state import PatchPilotState, state_from_json, state_to_json
from app.graph.trace import record
from app.logs import get_logger

log = get_logger("jobs.runner")

_CANCEL: dict[str, threading.Event] = {}
FINAL = ("review", "done", "escalated", "failed", "cancelled")


class JobError(Exception):
    """The job cannot start (Explain not finished, already running, ...)."""


def load_state(job: dict[str, Any]) -> tuple[PatchPilotState, str]:
    data = dict(job.get("state") or {})
    phase = str(data.pop("phase", "ready"))
    return state_from_json(data), phase


def start_solve(chat_id: str, llm: Any = None, sandbox: Any = None,
                wait: bool = False) -> str:
    """Start "Solve it" for a chat. Returns the job id. wait=True runs it in this thread."""
    job = jobs.latest_job_for_chat(chat_id)
    if job is None:
        raise JobError("Chat not found")
    state, phase = load_state(job)
    if job["status"] == "running":
        raise JobError("A fix is already running for this chat")
    if phase != "ready" or not state.get("suspect_files"):
        raise JobError("Explain is not finished, or it found no suspect files")
    job_id = str(job["id"])
    state["job_id"] = job_id
    jobs.update_job(job_id, "running", {**state_to_json(state), "phase": "running"})
    _CANCEL[job_id] = threading.Event()
    args = (chat_id, job_id, state, llm, sandbox)
    if wait:
        _run(*args)
    else:
        threading.Thread(target=_run, args=args, daemon=True, name=f"job-{job_id}").start()
    return job_id


def cancel(job_id: str) -> bool:
    """Ask a running job to stop. It stops after the step that is running now."""
    flag = _CANCEL.get(job_id)
    if flag is None:
        return False
    flag.set()
    return True


def _run(chat_id: str, job_id: str, state: PatchPilotState, llm: Any, sandbox: Any) -> None:
    record(chat_id, "system", "solve_started", {}, {}, job_id)
    last: PatchPilotState = state
    try:
        graph = SolveGraph(llm or get_chat_model(), sandbox)
        for snapshot in graph.stream(state):
            last = snapshot
            if _CANCEL[job_id].is_set():
                last = {**last, "status": "cancelled"}
                record(chat_id, "system", "cancelled", {}, {}, job_id)
                break
            jobs.update_job(job_id, "running", {**state_to_json(last), "phase": "running"})
    except Exception as err:  # noqa: BLE001 - a crash is reported in the chat, never hidden
        log.exception("job %s crashed", job_id)
        last = {**last, "status": "failed", "escalation_reason": f"Crashed: {err}"}
        record(chat_id, "system", "crash", {}, {"error": str(err)}, job_id)
    status = last.get("status", "failed")
    if status not in FINAL:
        status = "failed"
    jobs.update_job(job_id, status, {**state_to_json(last), "phase": status})  # type: ignore[arg-type]
    chats.add_message(chat_id, "assistant", final_message(last))
    _CANCEL.pop(job_id, None)


def final_message(state: PatchPilotState) -> str:
    """The chat message when a job ends."""
    status = state.get("status")
    if status == "review":
        return ("**The fix is ready for your review.**\n\n"
                f"{state.get('review_notes', '')}\n\n**Tests:** {state.get('test_output', '')}\n\n"
                "Check the diff, then press **Approve** to download the patch.")
    if status == "escalated":
        diff = state.get("patch_diff", "")
        best = f"\n\nBest patch so far:\n```diff\n{diff}\n```" if diff else ""
        return (f"**I could not finish this fix.** {state.get('escalation_reason', '')}{best}\n\n"
                "Try: add a rule in chat (for example which function to change), then Solve again.")
    if status == "cancelled":
        return "Stopped. Nothing was changed in the repo."
    return f"The fix run failed: {state.get('escalation_reason', 'unknown error')}"
