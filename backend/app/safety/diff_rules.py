"""The diff guardrail: hard numeric rules every patch must pass before human review."""

import re

from pydantic import BaseModel

from app.graph import limits
from app.languages.base import LanguageProfile, normalize_path
from app.logs import get_logger

log = get_logger("safety.diff_rules")

_FILE = re.compile(r"^diff --git a/(.+?) b/(.+)$")
SECRET_PATTERNS = [
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\b(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bsk-[A-Za-z0-9]{20,}"),
    re.compile(r"\bAIza[0-9A-Za-z\-_]{30,}"),
    re.compile(r"(?i)(api[_-]?key|secret|password|token)\s*[:=]\s*['\"][^'\"]{16,}['\"]"),
]


class DiffCheck(BaseModel):
    ok: bool
    problems: list[str]
    files: dict[str, int]  # path -> changed lines


def parse_diff(diff: str) -> dict[str, int]:
    """Changed files and how many lines each one adds or removes."""
    files: dict[str, int] = {}
    current = ""
    for line in diff.splitlines():
        match = _FILE.match(line)
        if match:
            current = normalize_path(match.group(2))
            files[current] = 0
        elif current and line.startswith(("+", "-")) and not line.startswith(("+++", "---")):
            files[current] += 1
    return files


def check_diff(
    diff: str, profile: LanguageProfile, suspect_paths: list[str], approved: list[str] | None = None
) -> DiffCheck:
    """All rules at once, so the Coder sees every problem in one go."""
    files = parse_diff(diff)
    problems: list[str] = []
    if not files:
        problems.append("the patch is empty")
    if len(files) > limits.MAX_DIFF_FILES:
        problems.append(f"changes {len(files)} files (max {limits.MAX_DIFF_FILES})")
    total = sum(files.values())
    if total > limits.MAX_DIFF_CHANGED_LINES:
        problems.append(f"changes {total} lines (max {limits.MAX_DIFF_CHANGED_LINES})")
    allowed = {normalize_path(p) for p in [*suspect_paths, *(approved or [])]}
    for path in files:
        if profile.is_locked_path(path):
            problems.append(f"{path} is a test, test config, CI or dependency file")
        elif path not in allowed:
            problems.append(f"{path} is not a suspect file or a user-approved file")
    if "Binary files " in diff or "GIT binary patch" in diff:
        problems.append("the patch changes a binary file")
    added = "\n".join(line for line in diff.splitlines()
                      if line.startswith("+") and not line.startswith("+++"))
    if any(p.search(added) for p in SECRET_PATTERNS):
        problems.append("the patch adds something that looks like a secret")
    log.info("diff guardrail: files=%s problems=%s", files, problems)
    return DiffCheck(ok=not problems, problems=problems, files=files)
