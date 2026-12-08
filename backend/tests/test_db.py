"""Tests for app/database/db.py. No real database is used here."""

import pytest

from app.config import Settings
from app.database import db


def test_get_db_without_keys_raises_clear_error(monkeypatch: pytest.MonkeyPatch) -> None:
    """Missing Supabase keys give a clear error, not a confusing crash."""
    monkeypatch.setattr(db, "get_settings", lambda: Settings(supabase_url="", supabase_key=""))
    db.get_db.cache_clear()
    with pytest.raises(db.DatabaseNotConfiguredError):
        db.get_db()
    db.get_db.cache_clear()