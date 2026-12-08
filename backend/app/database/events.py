"""Save and load the event log. This is the data behind the trace panel."""

import json
from typing import Any

from app.database.db import get_db, rows
from app.graph.state import Event

MAX_FIELD_CHARS = 50_000  # very large tool outputs are cut so one row stays small


def log_event(chat_id: str, event: Event, job_id: str | None = None) -> dict[str, Any]:
    """Save one event (agent, tool, input, output) and return the saved row."""
    data = {
        "chat_id": chat_id,
        "job_id": job_id,
        "agent": event.agent,
        "tool": event.tool or None,
        "input": _limit(event.input),
        "output": _limit(event.output),
    }
    return rows(get_db().table("events").insert(data).execute().data)[0]


def list_events(
    chat_id: str, job_id: str | None = None, after_id: int = 0
) -> list[dict[str, Any]]:
    """Events of a chat (or one job), oldest first. after_id lets the UI fetch only new ones."""
    query = get_db().table("events").select("*").eq("chat_id", chat_id).gt("id", after_id)
    if job_id is not None:
        query = query.eq("job_id", job_id)
    return rows(query.order("id").execute().data)


def _limit(value: dict[str, Any]) -> dict[str, Any]:
    """Keep the JSON under MAX_FIELD_CHARS. If too big, store a cut text version instead."""
    text = json.dumps(value, default=str)
    if len(text) <= MAX_FIELD_CHARS:
        return value
    return {"truncated": True, "text": text[:MAX_FIELD_CHARS]}