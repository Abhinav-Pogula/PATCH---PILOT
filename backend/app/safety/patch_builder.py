"""Edits -> git diff -> git apply --check, always on a FRESH copy at commit_sha.

The base clone is never edited. Each patch is built in its own git worktree, and each test
run of a patch applies it to another fresh worktree (plus the locked repro test).
"""

import shutil
import uuid
from pathlib import Path

from pydantic import BaseModel

from app.graph.state import PatchEdit
from app.languages.base import LanguageProfile, normalize_path
from app.logs import get_logger
from app.tools.apply_edit import EditError, apply_edit
from app.tools.git_tools import _git
from app.tools.read_file import ToolError

log = get_logger("safety.patch_builder")


class PatchBuild(BaseModel):
    diff: str = ""
    error: str = ""  # why the edits could not be turned into a patch


def fresh_worktree(base_dir: Path, commit_sha: str) -> Path:
    """A new clean checkout of commit_sha, next to the base clone."""
    dest = base_dir.parent / f"wt-{uuid.uuid4().hex[:10]}"
    _git(["worktree", "add", "--detach", "--quiet", str(dest), commit_sha], cwd=base_dir)
    return dest


def remove_worktree(base_dir: Path, worktree: Path) -> None:
    try:
        _git(["worktree", "remove", "--force", str(worktree)], cwd=base_dir)
    except ToolError:
        shutil.rmtree(worktree, ignore_errors=True)


def build_patch(
    base_dir: Path, commit_sha: str, edits: list[PatchEdit], profile: LanguageProfile,
    locked_hashes: dict[str, str],
) -> PatchBuild:
    """Apply the Coder's edits on a fresh worktree and return the unified git diff."""
    if not edits:
        return PatchBuild(error="the Coder returned no edits")
    worktree = fresh_worktree(base_dir, commit_sha)
    try:
        for edit in edits:
            apply_edit(worktree, edit, profile, locked_hashes)
        diff = _git(["diff", "--no-color", "--no-ext-diff"], cwd=worktree)
    except EditError as err:
        return PatchBuild(error=str(err))
    finally:
        remove_worktree(base_dir, worktree)
    if not diff.strip():
        return PatchBuild(error="the edits changed nothing")
    log.info("build_patch: %d edits -> %d diff lines", len(edits), len(diff.splitlines()))
    return PatchBuild(diff=diff)


def apply_to_fresh(base_dir: Path, commit_sha: str, diff: str, repro_test_path: str) -> Path:
    """Fresh worktree + the locked repro test + `git apply --check` + `git apply`.

    Returns the worktree (the caller removes it). Raises ToolError if the patch does not apply.
    """
    worktree = fresh_worktree(base_dir, commit_sha)
    try:
        if repro_test_path:
            clean = normalize_path(repro_test_path)
            (worktree / clean).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(base_dir / clean, worktree / clean)
        patch_file = worktree.parent / f"{worktree.name}.patch"
        patch_file.write_text(diff, encoding="utf-8", newline="\n")
        try:
            _git(["apply", "--check", str(patch_file)], cwd=worktree)
            _git(["apply", str(patch_file)], cwd=worktree)
        finally:
            patch_file.unlink(missing_ok=True)
    except Exception:
        remove_worktree(base_dir, worktree)
        raise
    return worktree
