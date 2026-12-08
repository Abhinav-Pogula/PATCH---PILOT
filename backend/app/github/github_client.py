"""Everything that talks to GitHub. Read-only parts now; fork + pull request come in M6."""

import re
from functools import lru_cache

from github import Auth, Github
from github.Repository import Repository
from pydantic import BaseModel

from app.config import get_settings
from app.logs import get_logger

log = get_logger("github")

_REPO_URL = re.compile(r"github\.com[/:]([\w.-]+)/([\w.-]+?)(?:\.git)?/?$")
MAX_ISSUES = 100
MAX_TREE_PATHS = 2000


class RepoUrlError(ValueError):
    """The link is not a GitHub repo link."""


class IssueSummary(BaseModel):
    number: int
    title: str
    labels: list[str]
    url: str
    comments: int
    created_at: str
    body: str = ""


class RepoSnapshot(BaseModel):
    """Raw facts about a repo, straight from the GitHub API."""

    full_name: str
    html_url: str
    description: str
    default_branch: str
    commit_sha: str
    stars: int
    languages: dict[str, int]
    topics: list[str]
    readme: str
    paths: list[str]  # file paths in the repo (capped)
    files: dict[str, str]  # small config files we read for the tech stack


# Config files that tell us the tech stack. Read only if present.
STACK_FILES = ("requirements.txt", "pyproject.toml", "setup.py", "package.json", "Dockerfile")


def parse_repo_url(url: str) -> str:
    """Turn 'https://github.com/owner/name' into 'owner/name'."""
    match = _REPO_URL.search(url.strip())
    if not match:
        raise RepoUrlError(f"Not a GitHub repo link: {url!r}")
    return f"{match.group(1)}/{match.group(2)}"


@lru_cache
def get_github() -> Github:
    """One shared GitHub client. Works without a token, but with a lower rate limit."""
    token = get_settings().github_token.get_secret_value()
    if token:
        return Github(auth=Auth.Token(token))
    log.warning("GITHUB_TOKEN is empty: using anonymous GitHub access (60 requests/hour)")
    return Github()


def get_repo(url: str) -> Repository:
    """Return the PyGithub repo object for a repo link."""
    return get_github().get_repo(parse_repo_url(url))


def get_snapshot(url: str) -> RepoSnapshot:
    """Read description, languages, README, file list and stack files of a repo."""
    repo = get_repo(url)
    log.info("reading repo %s", repo.full_name)
    sha = repo.get_branch(repo.default_branch).commit.sha
    tree = repo.get_git_tree(sha, recursive=True)
    paths = [item.path for item in tree.tree if item.type == "blob"][:MAX_TREE_PATHS]
    files = {name: _read_text(repo, name, sha) for name in STACK_FILES if name in paths}
    return RepoSnapshot(
        full_name=repo.full_name,
        html_url=repo.html_url,
        description=repo.description or "",
        default_branch=repo.default_branch,
        commit_sha=sha,
        stars=repo.stargazers_count,
        languages=_languages(repo),
        topics=[t for t in repo.get_topics() if isinstance(t, str)],
        readme=_read_readme(repo),
        paths=paths,
        files=files,
    )


def list_open_issues(url: str) -> list[IssueSummary]:
    """Return open issues (pull requests left out), newest first, capped at MAX_ISSUES."""
    repo = get_repo(url)
    issues: list[IssueSummary] = []
    for issue in repo.get_issues(state="open", sort="created", direction="desc"):
        if issue.pull_request is not None:
            continue
        issues.append(
            IssueSummary(
                number=issue.number,
                title=issue.title,
                labels=[label.name for label in issue.labels],
                url=issue.html_url,
                comments=issue.comments,
                created_at=issue.created_at.isoformat(),
                body=issue.body or "",
            )
        )
        if len(issues) >= MAX_ISSUES:
            break
    log.info("found %d open issues in %s", len(issues), repo.full_name)
    return issues


def get_issue(url: str, number: int) -> IssueSummary:
    """Return one issue with its full text."""
    issue = get_repo(url).get_issue(number)
    return IssueSummary(
        number=issue.number,
        title=issue.title,
        labels=[label.name for label in issue.labels],
        url=issue.html_url,
        comments=issue.comments,
        created_at=issue.created_at.isoformat(),
        body=issue.body or "",
    )


def _languages(repo: Repository) -> dict[str, int]:
    """Language -> bytes. Newer PyGithub also returns a 'url' key with a string; drop it."""
    raw = repo.get_languages()
    return {name: size for name, size in dict(raw).items()
            if isinstance(size, int) and not isinstance(size, bool)}


def _read_readme(repo: Repository) -> str:
    try:
        return repo.get_readme().decoded_content.decode("utf-8", errors="replace")
    except Exception:  # repo has no README
        return ""


def _read_text(repo: Repository, path: str, sha: str) -> str:
    try:
        content = repo.get_contents(path, ref=sha)
        if isinstance(content, list):
            return ""
        return content.decoded_content.decode("utf-8", errors="replace")
    except Exception:
        return ""
