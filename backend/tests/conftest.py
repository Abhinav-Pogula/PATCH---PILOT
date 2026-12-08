"""Shared test helpers. FakeDB stands in for Supabase so tests need no network."""

import itertools
from typing import Any

import pytest

from app.database import db


class FakeQuery:
    """Copies the small part of the Supabase query API we use."""

    def __init__(self, store: "FakeDB", table: str) -> None:
        self.store, self.table = store, table
        self.action = "select"
        self.payload: dict[str, Any] = {}
        self.filters: list[tuple[str, str, Any]] = []
        self.order_by: str | None = None

    def insert(self, data: dict[str, Any]) -> "FakeQuery":
        self.action, self.payload = "insert", data
        return self

    def update(self, data: dict[str, Any]) -> "FakeQuery":
        self.action, self.payload = "update", data
        return self

    def select(self, _cols: str = "*") -> "FakeQuery":
        return self

    def eq(self, col: str, val: Any) -> "FakeQuery":
        self.filters.append(("eq", col, val))
        return self

    def gt(self, col: str, val: Any) -> "FakeQuery":
        self.filters.append(("gt", col, val))
        return self

    def order(self, col: str) -> "FakeQuery":
        self.order_by = col
        return self

    def execute(self) -> Any:
        table = self.store.tables.setdefault(self.table, [])
        if self.action == "insert":
            row = {"id": next(self.store.ids), **self.payload}
            table.append(row)
            return _Result([row])
        found = [r for r in table if all(_match(r, f) for f in self.filters)]
        if self.action == "update":
            for r in found:
                r.update(self.payload)
        if self.order_by:
            found.sort(key=lambda r: r[self.order_by])
        return _Result(found)


class _Result:
    def __init__(self, data: list[dict[str, Any]]) -> None:
        self.data = data


def _match(row: dict[str, Any], f: tuple[str, str, Any]) -> bool:
    op, col, val = f
    if op == "eq":
        return str(row.get(col)) == str(val)  # Supabase compares ids as text too
    return bool(row.get(col, 0) > val)


class FakeDB:
    def __init__(self) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = {}
        self.ids = itertools.count(1)

    def table(self, name: str) -> FakeQuery:
        return FakeQuery(self, name)


@pytest.fixture
def fake_db(monkeypatch: pytest.MonkeyPatch) -> FakeDB:
    """Replace Supabase with an in-memory FakeDB for one test."""
    fake = FakeDB()
    monkeypatch.setattr(db, "get_db", lambda: fake)
    for module in ("chats", "jobs", "events"):
        monkeypatch.setattr(f"app.database.{module}.get_db", lambda: fake)
    return fake