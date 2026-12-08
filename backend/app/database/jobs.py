"""Save and load jobs (one job = one "Solve it" run)."""

from datetime import UTC, datetime
from typing import Any

from app.database.db import get_db, rows
from app.graph.state import JobStatus


def create_job(chat_id: str) -> str:
    """Create a queued job for a chat. Returns the job id."""
    data = {"chat_id": chat_id, "status": "queued"}
    return str(rows(get_db().table("jobs").insert(data).execute().data)[0]["id"])


def update_job(job_id: str, status: JobStatus, state: dict[str, Any] | None = None) -> None:
    """Change a job's status, and optionally save the latest state (as plain JSON)."""
    data: dict[str, Any] = {"status": status, "updated_at": datetime.now(UTC).isoformat()}
    if state is not None:
        data["state"] = state
    get_db().table("jobs").update(data).eq("id", job_id).execute()


def get_job(job_id: str) -> dict[str, Any] | None:
    """Return one job row, or None if it does not exist."""
    found = rows(get_db().table("jobs").select("*").eq("id", job_id).execute().data)
    return found[0] if found else None


def latest_job_for_chat(chat_id: str) -> dict[str, Any] | None:
    """The newest job of a chat (the Explain state lives here until "Solve it")."""
    found = rows(get_db().table("jobs").select("*").eq("chat_id", chat_id).execute().data)
    found.sort(key=lambda row: str(row.get("created_at", "")))
    return found[-1] if found else None
