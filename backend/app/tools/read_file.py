"""Tool: read real lines from a file in the cloned repo (the ONLY source of code we show)."""

from pathlib import Path

from pydantic import BaseModel

from app.languages.base import SKIP_DIRS, normalize_path
from app.logs import get_logger

log = get_logger("tools.read_file")

MAX_LINES_PER_READ = 400


class ToolError(Exception):
    """A tool was asked for something it must refuse (path outside repo, missing file...)."""


class FileSlice(BaseModel):
    """Some lines of one file, exactly as they are on disk right now."""

    path: str
    start_line: int
    end_line: int
    total_lines: int
    lines: list[str]

    def numbered(self) -> str:
        """The lines with their line numbers, for prompts and chat code blocks."""
        width = len(str(self.end_line))
        return "\n".join(
            f"{n:>{width}} | {line}" for n, line in enumerate(self.lines, start=self.start_line)
        )


def safe_path(repo_dir: Path, path: str) -> Path:
    """Turn a repo-relative path into a real path. Refuse anything outside the repo."""
    clean = normalize_path(path)
    if not clean or any(part in SKIP_DIRS or part == ".." for part in clean.split("/")):
        raise ToolError(f"Path not allowed: {path}")
    root = repo_dir.resolve()
    full = (root / clean).resolve()
    if not full.is_relative_to(root):
        raise ToolError(f"Path is outside the repo: {path}")
    return full


def read_file(
    repo_dir: Path, path: str, start_line: int = 1, end_line: int | None = None
) -> FileSlice:
    """Read lines start_line..end_line (1-based, inclusive). At most MAX_LINES_PER_READ lines."""
    full = safe_path(repo_dir, path)
    if not full.is_file():
        raise ToolError(f"File not found: {path}")
    all_lines = full.read_text(encoding="utf-8", errors="replace").splitlines()
    total = len(all_lines)
    start = max(1, start_line)
    end = min(total, end_line if end_line is not None else total)
    end = min(end, start + MAX_LINES_PER_READ - 1)
    if total and start > total:
        raise ToolError(f"{path} has only {total} lines, asked for line {start_line}")
    result = FileSlice(
        path=normalize_path(path),
        start_line=start,
        end_line=max(end, start - 1) if total else 0,
        total_lines=total,
        lines=all_lines[start - 1 : end],
    )
    log.info("read_file: %s lines %d-%d of %d", result.path, start, result.end_line, total)
    return result
