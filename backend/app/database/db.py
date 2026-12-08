"""The Supabase connection. Only files in database/ may import this."""

from functools import lru_cache
from typing import Any, cast

from supabase import Client, create_client

from app.config import get_settings
from app.logs import get_logger

log = get_logger("database")


class DatabaseNotConfiguredError(RuntimeError):
    """Raised when SUPABASE_URL or SUPABASE_KEY is missing from .env."""


@lru_cache
def get_db() -> Client:
    """Return one shared Supabase client, created on first use."""
    settings = get_settings()
    key = settings.supabase_key.get_secret_value()
    if not settings.supabase_url or not key:
        raise DatabaseNotConfiguredError("Set SUPABASE_URL and SUPABASE_KEY in backend/.env")
    log.info("connecting to Supabase at %s", settings.supabase_url)
    return create_client(settings.supabase_url, key)


def rows(data: Any) -> list[dict[str, Any]]:
    """Give Supabase result rows a clear type (the client types them loosely)."""
    return cast(list[dict[str, Any]], data)


def check_connection() -> str:
    """Save one test chat row, read it back, delete it. Returns the test row id."""
    db = get_db()
    row = rows(db.table("chats").insert({"repo_url": "test://m0-check"}).execute().data)[0]
    found = rows(db.table("chats").select("id").eq("id", row["id"]).execute().data)
    db.table("chats").delete().eq("id", row["id"]).execute()
    if not found:
        raise RuntimeError("Saved a test row but could not read it back")
    log.info("database check ok, test row %s saved, read and deleted", row["id"])
    return str(row["id"])


if __name__ == "__main__":
    from app.logs import setup_logging

    setup_logging()
    print("DB OK, test row id:", check_connection())