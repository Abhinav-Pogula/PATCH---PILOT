"""Tests for app/api/repo_routes.py. GitHub is replaced with fakes."""

import pytest
from fastapi.testclient import TestClient

from app.github import github_client
from app.main import app
from tests.test_overview import issue, make_snap

client = TestClient(app)


def test_overview_route(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(github_client, "get_snapshot", lambda url: make_snap())
    res = client.get("/api/repo/overview", params={"url": "https://github.com/owner/demo"})
    assert res.status_code == 200
    body = res.json()
    assert body["full_name"] == "owner/demo"
    assert body["supported"] is True
    assert body["architecture_mermaid"].startswith("graph TD")


def test_overview_bad_url_is_400() -> None:
    res = client.get("/api/repo/overview", params={"url": "https://example.com/x"})
    assert res.status_code == 400


def test_issues_route_filters(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = [issue(1, ["good first issue"]), issue(2, ["bug"])]
    monkeypatch.setattr(github_client, "list_open_issues", lambda url: fake)
    res = client.get(
        "/api/repo/issues",
        params={"url": "https://github.com/owner/demo", "filter": "good_first_issue"},
    )
    assert res.status_code == 200
    assert [i["number"] for i in res.json()] == [1]