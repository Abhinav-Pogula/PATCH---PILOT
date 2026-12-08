"""Solve-it endpoints: start, status, live events (SSE), cancel, approve, patch, PR.

Nothing leaves the system (patch file or pull request) before the human approves.
"""

from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel

from app.database import chats, jobs
from app.github.pull_request import PullRequestError, open_pull_request
from app.graph.state import PatchPilotState, SuspectFile, state_to_json
from app.jobs import runner
from app.jobs.live_updates import job_stream
from app.logs import get_logger
from app.safety.diff_rules import parse_diff
from app.safety.patch_builder import apply_to_fresh, remove_worktree

log = get_logger("api.jobs")
router = APIRouter(prefix="/api/jobs", tags=["jobs"])


class SolveRequest(BaseModel):
    chat_id: str


class JobView(BaseModel):
    """What the review screen and the status line need."""

    job_id: str
    chat_id: str
    status: str
    counters: dict[str, int] = {}
    repro_test_path: str = ""
    patch_diff: str = ""
    test_output: str = ""
    review_notes: str = ""
    evidence: list[SuspectFile] = []
    escalation_reason: str = ""
    approved: bool = False


@router.post("/solve", response_model=JobView)
def solve(body: SolveRequest) -> JobView:
    """The user said "Solve it": run Graph 2 in the background."""
    try:
        job_id = runner.start_solve(body.chat_id)
    except runner.JobError as err:
        raise HTTPException(409, str(err)) from err
    return get_status(job_id)


@router.get("/{job_id}", response_model=JobView)
def get_status(job_id: str) -> JobView:
    job, state = _job(job_id)
    counters = state.get("counters")
    return JobView(
        job_id=job_id, chat_id=str(job["chat_id"]), status=str(job["status"]),
        counters=counters.model_dump() if counters else {},
        repro_test_path=state.get("repro_test_path", ""),
        patch_diff=state.get("patch_diff", ""), test_output=state.get("test_output", ""),
        review_notes=state.get("review_notes", ""),
        evidence=state.get("suspect_files", []),
        escalation_reason=state.get("escalation_reason", ""),
        approved=job["status"] == "done",
    )


@router.get("/{job_id}/events")
def live_events(job_id: str, after_id: int = 0) -> StreamingResponse:
    """SSE stream of trace events + status changes, until the job ends."""
    job, _ = _job(job_id)
    return StreamingResponse(job_stream(str(job["chat_id"]), job_id, after_id),
                             media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache"})


@router.post("/{job_id}/cancel", response_model=JobView)
def cancel(job_id: str) -> JobView:
    if not runner.cancel(job_id):
        raise HTTPException(409, "This job is not running")
    return get_status(job_id)


@router.post("/{job_id}/approve", response_model=JobView)
def approve(job_id: str) -> JobView:
    """The human approves the reviewed patch. Only now can it leave the system."""
    job, state = _job(job_id)
    if job["status"] != "review":
        raise HTTPException(409, "Only a patch that is waiting for review can be approved")
    jobs.update_job(job_id, "done", {**state_to_json(state), "phase": "done"})
    chats.add_message(str(job["chat_id"]), "assistant",
                      "Approved. You can download the patch or open a pull request.")
    return get_status(job_id)


@router.get("/{job_id}/patch", response_class=PlainTextResponse)
def download_patch(job_id: str) -> PlainTextResponse:
    """The approved patch as a file. `git apply patchpilot.patch` works on it."""
    _, state = _approved(job_id)
    text = patch_file_text(state)
    name = f"patchpilot-{job_id[:8]}.patch"
    disposition = f'attachment; filename="{name}"'
    return PlainTextResponse(text, headers={"Content-Disposition": disposition})


class PullRequestReply(BaseModel):
    url: str
    branch: str


@router.post("/{job_id}/pull-request", response_model=PullRequestReply)
def pull_request(job_id: str) -> PullRequestReply:
    """Fork + branch + commit + PR. Only after approval, only for GitHub repos."""
    job, state = _approved(job_id)
    repo = state["repo"]
    if not repo.url.startswith("https://github.com/"):
        raise HTTPException(400, "Pull requests work only for GitHub repos (not local toy repos)")
    files = _patched_files(state)
    title = "Fix: " + state.get("bug_report", "").splitlines()[0].lstrip("# ").strip()[:80]
    try:
        result = open_pull_request(repo.url, repo.commit_sha, files,
                                   f"patchpilot/{job_id[:8]}", title, patch_summary(state))
    except PullRequestError as err:
        raise HTTPException(502, str(err)) from err
    chats.add_message(str(job["chat_id"]), "assistant", f"Pull request opened: {result.url}")
    return PullRequestReply(url=result.url, branch=result.branch)


# ---------- helpers ----------

def patch_summary(state: PatchPilotState) -> str:
    """Root cause, evidence and test results (used in the patch file and the PR body)."""
    evidence = "\n".join(f"- {s.path} lines {s.start_line}-{s.end_line}: {s.note}"
                         for s in state.get("suspect_files", []))
    return (f"Root cause: {state.get('hypothesis', '')}\n\n"
            f"Review: {state.get('review_notes', '')}\n\n"
            f"Evidence:\n{evidence}\n\n"
            f"Tests: {state.get('test_output', '')}\n"
            f"Repro test (kept locked, not part of this patch): "
            f"{state.get('repro_test_path', '')}\n\nMade with PatchPilot.")


def patch_file_text(state: PatchPilotState) -> str:
    """Summary lines first (git apply skips text before the first 'diff --git'), then the diff."""
    header = "\n".join(f"# {line}" if line else "#" for line in patch_summary(state).splitlines())
    return f"{header}\n\n{state.get('patch_diff', '')}"


def _patched_files(state: PatchPilotState) -> dict[str, str]:
    """New full content of every file the patch changes (for the PR commits)."""
    repo = state["repo"]
    base = Path(repo.workdir)
    tree = apply_to_fresh(base, repo.commit_sha, state.get("patch_diff", ""), "")
    try:
        return {path: (tree / path).read_text(encoding="utf-8")
                for path in parse_diff(state.get("patch_diff", ""))}
    finally:
        remove_worktree(base, tree)


def _job(job_id: str) -> tuple[dict[str, Any], PatchPilotState]:
    job = jobs.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Job not found")
    state, _ = runner.load_state(job)
    return job, state


def _approved(job_id: str) -> tuple[dict[str, Any], PatchPilotState]:
    job, state = _job(job_id)
    if job["status"] != "done" or not state.get("patch_diff"):
        raise HTTPException(403, "Approve the patch first")
    return job, state
