"""Fork + branch + commit + pull request. Used ONLY after the human approved the patch."""

import time

from github import GithubException
from github.Repository import Repository
from pydantic import BaseModel

from app.config import get_settings
from app.github.github_client import get_github, get_repo
from app.logs import get_logger

log = get_logger("github.pull_request")

FORK_WAIT_SECONDS = 60


class PullRequestError(Exception):
    """No token, or GitHub refused a step."""


class PullRequestResult(BaseModel):
    url: str
    branch: str
    fork: str


def open_pull_request(
    repo_url: str, commit_sha: str, new_files: dict[str, str], branch: str, title: str,
    body: str,
) -> PullRequestResult:
    """Fork the repo, make `branch` at commit_sha, commit the new file contents, open a PR."""
    if not get_settings().github_token.get_secret_value():
        raise PullRequestError("Set GITHUB_TOKEN in backend/.env to open pull requests")
    try:
        upstream = get_repo(repo_url)
        fork = _fork(upstream)
        fork.create_git_ref(ref=f"refs/heads/{branch}", sha=commit_sha)
        for path, content in new_files.items():
            current = fork.get_contents(path, ref=branch)
            sha = current[0].sha if isinstance(current, list) else current.sha
            fork.update_file(path, f"PatchPilot: update {path}", content, sha, branch=branch)
        owner = fork.owner.login
        pr = upstream.create_pull(title=title, body=body, head=f"{owner}:{branch}",
                                  base=upstream.default_branch)
    except GithubException as err:
        raise PullRequestError(f"GitHub refused: {err.status} {err.data}") from err
    log.info("pull request opened: %s", pr.html_url)
    return PullRequestResult(url=pr.html_url, branch=branch, fork=fork.full_name)


def _fork(upstream: Repository) -> Repository:
    """Fork into the token owner's account and wait until GitHub has created it."""
    fork = get_github().get_user().create_fork(upstream)  # type: ignore[union-attr]
    deadline = time.time() + FORK_WAIT_SECONDS
    while time.time() < deadline:
        try:
            if fork.get_branches().totalCount >= 0:
                return fork
        except GithubException:
            time.sleep(2)
    raise PullRequestError("The fork was not ready in time. Try again in a minute.")
