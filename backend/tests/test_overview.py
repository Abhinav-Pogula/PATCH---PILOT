"""Tests for app/github/overview.py (pure functions, no GitHub calls)."""

import json

from app.github.github_client import IssueSummary, RepoSnapshot, RepoUrlError, parse_repo_url
from app.github.overview import (
    architecture_mermaid,
    build_overview,
    detect_tech_stack,
    filter_issues,
    short_description,
)

BADGE = "!" + "[badge](x)"  # a README badge line (built in two parts on purpose)


def make_snap(**changes: object) -> RepoSnapshot:
    base: dict[str, object] = {
        "full_name": "owner/demo",
        "html_url": "https://github.com/owner/demo",
        "description": "A demo repo.",
        "default_branch": "main",
        "commit_sha": "abc123",
        "stars": 5,
        "languages": {"Python": 9000, "Shell": 100},
        "topics": [],
        "readme": "# Demo\n\n" + BADGE + "\n\nThis library parses dates in many formats.\n",
        "paths": ["demo/parse.py", "demo/format.py", "tests/test_parse.py", "README.md"],
        "files": {"requirements.txt": "fastapi>=0.1\npytest\n"},
    }
    base.update(changes)
    return RepoSnapshot.model_validate(base)


def issue(number: int, labels: list[str]) -> IssueSummary:
    return IssueSummary(
        number=number, title=f"Issue {number}", labels=labels, url="u", comments=0, created_at="t"
    )


def test_parse_repo_url_variants() -> None:
    assert parse_repo_url("https://github.com/pallets/flask") == "pallets/flask"
    assert parse_repo_url("https://github.com/pallets/flask.git") == "pallets/flask"
    assert parse_repo_url("github.com/pallets/flask/") == "pallets/flask"


def test_parse_repo_url_rejects_other_sites() -> None:
    try:
        parse_repo_url("https://gitlab.com/a/b")
    except RepoUrlError:
        return
    raise AssertionError("expected RepoUrlError")


def test_short_description_skips_badges_and_headings() -> None:
    lines = short_description(make_snap())
    assert lines == ["A demo repo.", "This library parses dates in many formats."]


def test_tech_stack_python() -> None:
    stack = detect_tech_stack(make_snap())
    assert stack[:2] == ["Python", "Shell"]
    assert "FastAPI" in stack and "pytest" in stack


def test_tech_stack_mern() -> None:
    pkg = {"dependencies": {"express": "^5", "react": "^19"}, "devDependencies": {"jest": "^30"}}
    snap = make_snap(languages={"JavaScript": 100}, files={"package.json": json.dumps(pkg)})
    assert detect_tech_stack(snap) == ["JavaScript", "Express", "React", "Jest"]


def test_supported_checks() -> None:
    assert build_overview(make_snap()).supported is True
    pkg = {"scripts": {"test": "jest"}}
    files = {"package.json": json.dumps(pkg)}
    js = make_snap(languages={"JavaScript": 1}, paths=["a.js"], files=files)
    assert build_overview(js).supported is True
    none = make_snap(languages={"Go": 1}, paths=["main.go"], files={})
    assert build_overview(none).supported is False


def test_mermaid_lists_top_folders() -> None:
    text = architecture_mermaid(["demo/parse.py", "tests/test_parse.py", ".github/x.yml"], "o/d")
    assert text.startswith("graph TD")
    assert '"demo/"' in text and '"tests/"' in text and ".github" not in text


def test_filter_issues_by_label() -> None:
    issues = [
        issue(1, ["good first issue"]),
        issue(2, ["Good-First-Issue", "bug"]),
        issue(3, ["help wanted"]),
        issue(4, ["💎 Bounty"]),
        issue(5, ["bug"]),
    ]
    assert [i.number for i in filter_issues(issues, "good_first_issue")] == [1, 2]
    assert [i.number for i in filter_issues(issues, "help_wanted")] == [3]
    assert [i.number for i in filter_issues(issues, "bounty")] == [4]
    assert len(filter_issues(issues, "all")) == 5