"""Tools: clone at a fixed commit, git log, git blame.

Git runs on the host; repo code never does.
"""

import os
import subprocess
from pathlib import Path

from pydantic import BaseModel

from app.logs import get_logger
from app.tools.read_file import ToolError, safe_path

log = get_logger("tools.git")

GIT_TIMEOUT_SECONDS = 120
# Never run hooks, never ask for a password, keep line endings exactly as in the repo.
SAFE_GIT = ["git", "-c", f"core.hooksPath={os.devnull}", "-c", "credential.helper=",
            "-c", "core.autocrlf=false"]


class CommitInfo(BaseModel):
    sha: str
    author: str
    date: str
    message: str


class BlameLine(BaseModel):
    line: int
    sha: str
    author: str
    summary: str
    text: str


def _git(args: list[str], cwd: Path | None = None) -> str:
    """Run one git command and return its output. Raise ToolError on failure."""
    try:
        done = subprocess.run(
            [*SAFE_GIT, *args], cwd=cwd, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=GIT_TIMEOUT_SECONDS,
            env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
        )
    except (OSError, subprocess.TimeoutExpired) as err:
        raise ToolError(f"git {args[0]} failed: {err}") from err
    if done.returncode != 0:
        raise ToolError(f"git {args[0]} failed: {done.stderr.strip()[-500:]}")
    return done.stdout


def clone_at_commit(url: str, dest: Path, commit_sha: str = "") -> str:
    """Clone a public repo into dest and check out commit_sha (or the default branch HEAD).

    Returns the exact commit sha we are on, so every later step uses the same code.
    """
    if dest.exists() and any(dest.iterdir()):
        raise ToolError(f"Folder is not empty: {dest}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    _git(["clone", "--quiet", "--filter=blob:none", url, str(dest)])
    if commit_sha:
        _git(["checkout", "--quiet", commit_sha], cwd=dest)
    sha = _git(["rev-parse", "HEAD"], cwd=dest).strip()
    log.info("clone: %s -> %s at %s", url, dest, sha)
    return sha


def git_log(repo_dir: Path, path: str | None = None, max_count: int = 10) -> list[CommitInfo]:
    """Recent commits (for one file if path is given)."""
    args = ["log", f"--max-count={max_count}", "--format=%H%x1f%an%x1f%as%x1f%s"]
    if path:
        safe_path(repo_dir, path)
        args += ["--", path]
    out = _git(args, cwd=repo_dir)
    commits = []
    for line in out.splitlines():
        sha, author, date, message = (line.split("\x1f") + ["", "", "", ""])[:4]
        commits.append(CommitInfo(sha=sha, author=author, date=date, message=message))
    log.info("git_log: %s path=%s -> %d commits", repo_dir, path, len(commits))
    return commits


def git_blame(repo_dir: Path, path: str, start_line: int, end_line: int) -> list[BlameLine]:
    """Who last changed each line in start_line..end_line, and in which commit."""
    safe_path(repo_dir, path)
    out = _git(["blame", "--line-porcelain", "-L", f"{start_line},{end_line}", "--", path],
               cwd=repo_dir)
    lines: list[BlameLine] = []
    current: dict[str, str] = {}
    for raw in out.splitlines():
        if raw.startswith("\t"):
            lines.append(BlameLine(
                line=int(current["line"]), sha=current["sha"], author=current.get("author", ""),
                summary=current.get("summary", ""), text=raw[1:],
            ))
            current = {}
        elif not current:
            parts = raw.split()
            current = {"sha": parts[0], "line": parts[2]}
        else:
            key, _, value = raw.partition(" ")
            if key in ("author", "summary"):
                current[key] = value
    log.info("git_blame: %s %d-%d -> %d lines", path, start_line, end_line, len(lines))
    return lines


def changed_files(repo_dir: Path) -> list[str]:
    """Files that differ from the checked-out commit (tracked + new). Used by the lock checks."""
    out = _git(["status", "--porcelain", "--untracked-files=all"], cwd=repo_dir)
    return [line[3:].strip().strip('"') for line in out.splitlines() if line.strip()]
