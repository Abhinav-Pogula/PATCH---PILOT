"""Tool: list the functions and classes in a file, with real line numbers."""

from pathlib import Path

from pydantic import BaseModel

from app.languages.base import LanguageProfile, OutlineItem, normalize_path
from app.logs import get_logger
from app.tools.read_file import ToolError, safe_path

log = get_logger("tools.outline")


class FileOutline(BaseModel):
    path: str
    total_lines: int
    items: list[OutlineItem]


def outline_file(repo_dir: Path, path: str, profile: LanguageProfile) -> FileOutline:
    """Outline one file. The language profile decides how (AST for Python, tree-sitter for JS)."""
    full = safe_path(repo_dir, path)
    if not full.is_file():
        raise ToolError(f"File not found: {path}")
    source = full.read_text(encoding="utf-8", errors="replace")
    items = profile.outline(source, path)
    log.info("outline: %s -> %d items", path, len(items))
    return FileOutline(path=normalize_path(path), total_lines=len(source.splitlines()), items=items)


def find_symbol(outline: FileOutline, name: str) -> OutlineItem | None:
    """The outline item with this name (for example a function from a stack trace)."""
    for item in outline.items:
        if item.name == name:
            return item
    return None
