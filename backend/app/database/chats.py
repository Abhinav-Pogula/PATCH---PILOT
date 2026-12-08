"""Save and load chats and their messages."""

from typing import Any, Literal

from app.database.db import get_db, rows

Role = Literal["user", "assistant"]


def create_chat(repo_url: str, issue_number: int | None) -> str:
    """Start a chat about one issue. Returns the chat id."""
    data = {"repo_url": repo_url, "issue_number": issue_number}
    return str(rows(get_db().table("chats").insert(data).execute().data)[0]["id"])


def add_message(chat_id: str, role: Role, content: str) -> dict[str, Any]:
    """Save one chat message and return the saved row."""
    data = {"chat_id": chat_id, "role": role, "content": content}
    return rows(get_db().table("messages").insert(data).execute().data)[0]


def list_messages(chat_id: str) -> list[dict[str, Any]]:
    """All messages of a chat, oldest first."""
    query = get_db().table("messages").select("*").eq("chat_id", chat_id).order("id")
    return rows(query.execute().data)