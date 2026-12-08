"""Repo page endpoints. No logic here: call github/ and return the result."""

from fastapi import APIRouter, HTTPException
from github import GithubException

from app.github import github_client
from app.github.github_client import IssueSummary, RepoUrlError
from app.github.overview import IssueFilter, Overview, build_overview, filter_issues
from app.logs import get_logger

log = get_logger("api.repo")
router = APIRouter(prefix="/api/repo", tags=["repo"])


@router.get("/overview", response_model=Overview)
def repo_overview(url: str) -> Overview:
    """Description, tech stack, architecture diagram and support check for a repo link."""
    log.info("overview requested for %s", url)
    try:
        return build_overview(github_client.get_snapshot(url))
    except RepoUrlError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err
    except GithubException as err:
        raise HTTPException(status_code=_status(err), detail=_message(err)) from err


@router.get("/issues", response_model=list[IssueSummary])
def repo_issues(url: str, filter: IssueFilter = "all") -> list[IssueSummary]:
    """Open issues, optionally filtered: good_first_issue, help_wanted, bounty."""
    try:
        return filter_issues(github_client.list_open_issues(url), filter)
    except RepoUrlError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err
    except GithubException as err:
        raise HTTPException(status_code=_status(err), detail=_message(err)) from err


@router.get("/issues/{number}", response_model=IssueSummary)
def repo_issue(url: str, number: int) -> IssueSummary:
    """One issue with its full text."""
    try:
        return github_client.get_issue(url, number)
    except RepoUrlError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err
    except GithubException as err:
        raise HTTPException(status_code=_status(err), detail=_message(err)) from err


def _status(err: GithubException) -> int:
    return 404 if err.status == 404 else 502


def _message(err: GithubException) -> str:
    if err.status == 404:
        return "Repo or issue not found (is it public?)"
    if err.status == 403:
        return "GitHub rate limit or access problem. Check GITHUB_TOKEN."
    return f"GitHub error {err.status}"