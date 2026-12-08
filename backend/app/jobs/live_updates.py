"""SSE (Server-Sent Events): pushes new trace events and status changes to the browser."""

import asyncio
import json
from collections.abc import AsyncIterator

from app.database import jobs
from app.database.events import list_events
from app.jobs.runner import FINAL

POLL_SECONDS = 1.0


def sse(kind: str, data: object) -> str:
    """One SSE message: 'event: <kind>' + 'data: <json>' + a blank line."""
    return f"event: {kind}\ndata: {json.dumps(data, default=str)}\n\n"


async def job_stream(chat_id: str, job_id: str, after_id: int = 0) -> AsyncIterator[str]:
    """Yield new events and status until the job ends (then one last 'end' message)."""
    last_status = ""
    while True:
        events = await asyncio.to_thread(list_events, chat_id, job_id, after_id)
        for event in events:
            after_id = max(after_id, int(event["id"]))
            yield sse("trace", event)
        job = await asyncio.to_thread(jobs.get_job, job_id)
        status = str(job["status"]) if job else "failed"
        if status != last_status:
            last_status = status
            yield sse("status", {"status": status})
        if status in FINAL and not events:  # finished, and every event was sent
            yield sse("end", {"status": status})
            return
        await asyncio.sleep(POLL_SECONDS)
