"""Runs Graph 2 ("Solve it") in a background thread, saves the state after every step,
and stops between steps when the user presses Cancel."""

import threading
from pathlib import Path
from typing import Any

from app.agents.llm import get_chat_model
from app.database import chats, jobs
from app.graph.solve_graph import SolveGraph
from app.graph.state import PatchPilotState, state_from_json, state_to_json
from app.graph.trace import record
from app.jobs.progress import progress_line
from app.logs import get_logger
from app.safety.lock import unlock_for_cleanup

log = get_logger("jobs.runner")

_CANCEL: dict[str, threading.Event] = {}
FINAL = ("review", "done", "escalated", "failed", "cancelled")
SOLVE_AGAIN = ("escalated", "failed", "cancelled")  # a finished run the user may start again
# Fields of the last Solve run. A new run starts without them (fresh repro test, no patch).
SOLVE_FIELDS = ("repro_test_path", "repro_error_log", "repro_ok", "locked_hashes", "patch_edits",
                "patch_diff", "test_output", "checks_ok", "review_verdict", "review_notes",
                "escalation_reason")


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
    if phase not in ("ready", *SOLVE_AGAIN) or not state.get("suspect_files"):
        raise JobError("Explain is not finished, or it found no suspect files")
    if phase != "ready":
        state = reset_for_new_solve(state)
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


def reset_for_new_solve(state: PatchPilotState) -> PatchPilotState:
    """Clear the last run so "Solve again" starts clean. Keeps the Explain result and the
    user's rules (plan_constraints). The old repro test is unlocked and deleted, because the
    Tester writes a new one."""
    repo = state.get("repo")
    old_test = state.get("repro_test_path", "")
    if repo is not None and repo.workdir:
        workdir = Path(repo.workdir)
        unlock_for_cleanup(workdir, state.get("locked_hashes", {}))
        if old_test and (workdir / old_test).is_file():
            (workdir / old_test).unlink()
    clean = {k: v for k, v in state.items() if k not in SOLVE_FIELDS}
    log.info("solve again: cleared last run (old repro test %s)", old_test or "none")
    return clean  # type: ignore[return-value]


def cancel(job_id: str) -> bool:
    """Ask a running job to stop. It stops after the step that is running now."""
    flag = _CANCEL.get(job_id)
    if flag is None:
        return False
    flag.set()
    return True


def _run(chat_id: str, job_id: str, state: PatchPilotState, llm: Any, sandbox: Any) -> None:
    record(chat_id, "system", "solve_started", {}, {}, job_id)
    chats.add_message(chat_id, "assistant", "▶️ Solve started. I'll post each step here.")
    last: PatchPilotState = state
    seen = 0  # events already turned into chat progress lines
    try:
        graph = SolveGraph(llm or get_chat_model(), sandbox)
        for snapshot in graph.stream(state):
            last = snapshot
            seen = post_progress(chat_id, snapshot.get("events", []), seen)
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


def post_progress(chat_id: str, events: list[Any], seen: int) -> int:
    """Post one chat line per new event that matters. Returns the new count of seen events."""
    for event in events[seen:]:
        line = progress_line(event)
        if line:
            chats.add_message(chat_id, "assistant", line)
    return len(events)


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
