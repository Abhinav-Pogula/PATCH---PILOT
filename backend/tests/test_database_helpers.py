"""Tests for app/database/chats.py, jobs.py and events.py, using FakeDB."""

from app.database import chats, events, jobs
from app.graph.state import Event
from tests.conftest import FakeDB


def test_chat_and_messages(fake_db: FakeDB) -> None:
    chat_id = chats.create_chat("https://github.com/a/b", 7)
    chats.add_message(chat_id, "user", "explain this")
    chats.add_message(chat_id, "assistant", "here is why")
    msgs = chats.list_messages(chat_id)
    assert [m["role"] for m in msgs] == ["user", "assistant"]


def test_job_lifecycle(fake_db: FakeDB) -> None:
    job_id = jobs.create_job("chat-1")
    jobs.update_job(job_id, "running", {"counters": {"patch_retries": 1}})
    job = jobs.get_job(job_id)
    assert job is not None
    assert job["status"] == "running"
    assert job["state"]["counters"]["patch_retries"] == 1
    assert jobs.get_job("missing") is None


def test_events_order_and_after_id(fake_db: FakeDB) -> None:
    first = events.log_event("c1", Event(agent="researcher", tool="search_code"))
    events.log_event("c1", Event(agent="coder", tool="apply_edit"), job_id="j1")
    events.log_event("c2", Event(agent="other"))
    assert [e["agent"] for e in events.list_events("c1")] == ["researcher", "coder"]
    assert [e["agent"] for e in events.list_events("c1", after_id=first["id"])] == ["coder"]
    assert [e["agent"] for e in events.list_events("c1", job_id="j1")] == ["coder"]


def test_huge_event_output_is_cut(fake_db: FakeDB) -> None:
    row = events.log_event("c1", Event(agent="tester", output={"log": "x" * 100_000}))
    assert row["output"]["truncated"] is True
    assert len(row["output"]["text"]) == events.MAX_FIELD_CHARS