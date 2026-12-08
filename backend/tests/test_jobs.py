"""Tests for the job runner, live updates (SSE) and the Solve-it routes (fake DB/model/Docker)."""

import asyncio
import subprocess
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.agents.tester import ReproTest
from app.database import chats, jobs
from app.graph.state import state_to_json
from app.jobs import runner
from app.jobs.live_updates import job_stream
from tests.conftest import FakeDB
from tests.fakes import FakeLLM
from tests.test_solve_graph import APPROVE, FIX, REPRO, CodeAwareSandbox, coder, explain_state


def ready_chat(tmp_path: Path) -> tuple[str, str]:
    """A chat whose Explain step is finished (phase ready), like after Graph 1."""
    chat_id = chats.create_chat("local://calc", None)
    job_id = jobs.create_job(chat_id)
    state = explain_state(tmp_path)
    state["chat_id"] = chat_id
    jobs.update_job(job_id, "queued", {**state_to_json(state), "phase": "ready"})
    return chat_id, job_id


def good_llm() -> FakeLLM:
    return FakeLLM(structured=[ReproTest(test_code=REPRO, explanation="x"), coder(FIX), APPROVE])


def finish(job_id: str) -> None:
    from app.safety.lock import unlock_for_cleanup

    job = jobs.get_job(job_id)
    assert job is not None
    state, _ = runner.load_state(job)
    unlock_for_cleanup(Path(state["repo"].workdir), state.get("locked_hashes", {}))


def test_solve_runs_to_review_and_posts_message(fake_db: FakeDB, tmp_path: Path) -> None:
    chat_id, job_id = ready_chat(tmp_path)
    assert runner.start_solve(chat_id, good_llm(), CodeAwareSandbox(), wait=True) == job_id
    finish(job_id)
    job = jobs.get_job(job_id)
    assert job is not None and job["status"] == "review"
    messages = [m["content"] for m in chats.list_messages(chat_id)]
    assert "ready for your review" in messages[-1]
    # Live progress lines were posted while it ran, in order.
    assert any("Solve started" in m for m in messages)
    assert any("Repro gate" in m for m in messages)
    assert any("Full test suite" in m for m in messages)


def test_cannot_solve_before_explain_is_ready(fake_db: FakeDB) -> None:
    chat_id = chats.create_chat("local://x", None)
    job_id = jobs.create_job(chat_id)
    jobs.update_job(job_id, "queued", {"phase": "preparing"})
    with pytest.raises(runner.JobError):
        runner.start_solve(chat_id, good_llm(), CodeAwareSandbox(), wait=True)


def test_solve_again_after_a_finished_run(fake_db: FakeDB, tmp_path: Path) -> None:
    chat_id, job_id = ready_chat(tmp_path)
    runner.start_solve(chat_id, good_llm(), CancellingSandbox(job_id), wait=True)
    job = jobs.get_job(job_id)
    assert job is not None and job["status"] == "cancelled"
    # The user presses "Solve again": the run starts clean and reaches review.
    assert runner.start_solve(chat_id, good_llm(), CodeAwareSandbox(), wait=True) == job_id
    finish(job_id)
    job = jobs.get_job(job_id)
    assert job is not None and job["status"] == "review"


class CancellingSandbox(CodeAwareSandbox):
    """Presses Cancel while the first test run is going on."""

    def __init__(self, job_id: str) -> None:
        super().__init__()
        self.job_id = job_id

    def run_tests(self, *args: Any, **kwargs: Any) -> Any:
        runner.cancel(self.job_id)
        return super().run_tests(*args, **kwargs)


def test_cancel_stops_after_the_current_step(fake_db: FakeDB, tmp_path: Path) -> None:
    chat_id, job_id = ready_chat(tmp_path)
    runner.start_solve(chat_id, good_llm(), CancellingSandbox(job_id), wait=True)
    job = jobs.get_job(job_id)
    assert job is not None and job["status"] == "cancelled"
    assert "Stopped" in chats.list_messages(chat_id)[-1]["content"]


def test_sse_stream_sends_events_status_and_end(fake_db: FakeDB, tmp_path: Path) -> None:
    chat_id, job_id = ready_chat(tmp_path)
    runner.start_solve(chat_id, good_llm(), CodeAwareSandbox(), wait=True)
    finish(job_id)

    async def collect() -> list[str]:
        return [chunk async for chunk in job_stream(chat_id, job_id)]

    chunks = asyncio.run(collect())
    assert chunks[0].startswith("event: trace\ndata: ")
    assert any('"tool": "lock"' in c for c in chunks)
    assert chunks[-2] == 'event: status\ndata: {"status": "review"}\n\n'
    assert chunks[-1].startswith("event: end")


def test_routes_review_approve_download(fake_db: FakeDB, tmp_path: Path,
                                        monkeypatch: pytest.MonkeyPatch) -> None:
    from app.main import app

    chat_id, job_id = ready_chat(tmp_path)
    real_start = runner.start_solve
    monkeypatch.setattr(runner, "start_solve", lambda cid: real_start(
        cid, good_llm(), CodeAwareSandbox(), wait=True))
    client = TestClient(app)

    view = client.post("/api/jobs/solve", json={"chat_id": chat_id}).json()
    finish(job_id)
    assert view["job_id"] == job_id and view["status"] == "review"
    assert view["counters"]["coder_runs"] == 1 and "ordered[mid - 1]" in view["patch_diff"]

    # Nothing leaves the system before the human approves.
    assert client.get(f"/api/jobs/{job_id}/patch").status_code == 403
    assert client.post(f"/api/jobs/{job_id}/pull-request").status_code == 403
    assert client.post(f"/api/jobs/{job_id}/approve").json()["approved"] is True

    patch = client.get(f"/api/jobs/{job_id}/patch")
    assert patch.status_code == 200 and "attachment" in patch.headers["content-disposition"]
    assert patch.text.startswith("# Root cause:") and "diff --git" in patch.text

    # The downloaded file applies cleanly to the original code.
    workdir = Path(view["evidence"] and explain_state(tmp_path / "again")["repo"].workdir)
    (tmp_path / "fix.patch").write_text(patch.text, encoding="utf-8", newline="\n")
    subprocess.run(["git", "apply", "--check", str(tmp_path / "fix.patch")], cwd=workdir,
                   check=True)

    # Local toy repos cannot get a pull request.
    assert client.post(f"/api/jobs/{job_id}/pull-request").status_code == 400
    assert client.post(f"/api/jobs/{job_id}/cancel").status_code == 409


def test_escalated_message_shows_reason_and_best_patch() -> None:
    text = runner.final_message({"status": "escalated", "escalation_reason": "No patch passed.",
                                 "patch_diff": "diff --git a/x b/x"})
    assert "could not finish" in text and "diff --git" in text
