"""Tool: apply ONE search/replace edit. Refuses locked files (tests, test config, CI, deps)."""

from pathlib import Path

from app.graph.state import PatchEdit
from app.languages.base import LanguageProfile, normalize_path
from app.logs import get_logger
from app.safety.lock import is_locked
from app.tools.read_file import ToolError, safe_path

log = get_logger("tools.apply_edit")


class EditError(Exception):
    """The edit was refused or could not be applied. The message goes back to the Coder."""


def apply_edit(
    repo_dir: Path, edit: PatchEdit, profile: LanguageProfile, locked_hashes: dict[str, str]
) -> None:
    """Replace edit.search (must appear exactly once) with edit.replace in edit.path."""
    path = normalize_path(edit.path)
    if is_locked(path, profile, locked_hashes):
        raise EditError(f"{path} is locked (tests, test config, CI and dependency files)")
    try:
        full = safe_path(repo_dir, path)
    except ToolError as err:
        raise EditError(str(err)) from err
    if not full.is_file():
        raise EditError(f"File not found: {path} (edits may only change existing files)")
    if not edit.search.strip():
        raise EditError("search text is empty: copy the exact lines you want to change")

    raw = full.read_bytes().decode("utf-8")
    newline = "\r\n" if "\r\n" in raw else "\n"
    text = raw.replace("\r\n", "\n")
    search = edit.search.replace("\r\n", "\n")
    replace = edit.replace.replace("\r\n", "\n")
    count = text.count(search)
    if count == 0:
        raise EditError(f"search text not found in {path}: copy it exactly from read_file")
    if count > 1:
        raise EditError(f"search text appears {count} times in {path}: add more lines")
    new_text = text.replace(search, replace, 1)
    full.write_bytes(new_text.replace("\n", newline).encode("utf-8"))
    log.info("apply_edit: %s (%d -> %d chars)", path, len(search), len(replace))
