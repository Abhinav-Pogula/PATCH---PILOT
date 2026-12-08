"""Records trace events: logs them, saves them for the trace panel, returns them for the state."""

from typing import Any

from app.database.events import log_event
from app.graph.state import Event
from app.logs import get_logger

log = get_logger("trace")


def record(
    chat_id: str | None,
    agent: str,
    tool: str = "",
    input: dict[str, Any] | None = None,
    output: dict[str, Any] | None = None,
    job_id: str | None = None,
) -> Event:
    """One step: who did what, with what input, and what it saw. A DB error never stops a run."""
    event = Event(agent=agent, tool=tool, input=input or {}, output=output or {})
    log.info("%s %s input=%s output=%s", agent, tool, str(event.input)[:300],
             str(event.output)[:300])
    if chat_id:
        try:
            log_event(chat_id, event, job_id)
        except Exception as err:  # noqa: BLE001 - the trace must never crash the agents
            log.warning("could not save event: %s", err)
    return event
