"""Tests FIRST for app/tools/apply_edit.py: small search/replace edits, never on locked files."""

from pathlib import Path

import pytest

from app.graph.state import PatchEdit
from app.languages.python import PythonProfile
from app.tools.apply_edit import EditError, apply_edit

PROFILE = PythonProfile()


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    (tmp_path / "pkg").mkdir()
    (tmp_path / "pkg" / "stats.py").write_text(
        "def median(v):\n    mid = len(v) // 2\n    return v[mid]\n"
    )
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "test_stats.py").write_text("def test_a():\n    assert True\n")
    return tmp_path


def edit(path: str, search: str, replace: str) -> PatchEdit:
    return PatchEdit(path=path, search=search, replace=replace)


def test_applies_unique_edit(repo: Path) -> None:
    apply_edit(repo, edit("pkg/stats.py", "    return v[mid]\n",
                          "    return (v[mid - 1] + v[mid]) / 2\n"), PROFILE, {})
    assert "(v[mid - 1] + v[mid]) / 2" in (repo / "pkg" / "stats.py").read_text()


def test_keeps_windows_line_endings(repo: Path) -> None:
    file = repo / "pkg" / "stats.py"
    file.write_bytes(b"def median(v):\r\n    return v[0]\r\n")
    apply_edit(repo, edit("pkg/stats.py", "    return v[0]\n", "    return v[1]\n"), PROFILE, {})
    assert file.read_bytes() == b"def median(v):\r\n    return v[1]\r\n"


@pytest.mark.parametrize("path", ["tests/test_stats.py", "conftest.py", "pyproject.toml",
                                  "requirements.txt", ".github/workflows/ci.yml"])
def test_refuses_locked_paths(repo: Path, path: str) -> None:
    with pytest.raises(EditError, match="locked"):
        apply_edit(repo, edit(path, "x", "y"), PROFILE, {})


def test_refuses_hashed_repro_test(repo: Path) -> None:
    (repo / "pkg" / "repro_check.py").write_text("x = 1\n")
    with pytest.raises(EditError, match="locked"):
        apply_edit(repo, edit("pkg/repro_check.py", "x = 1", "x = 2"), PROFILE,
                   {"pkg/repro_check.py": "0" * 64})


def test_search_must_match_exactly_once(repo: Path) -> None:
    with pytest.raises(EditError, match="not found"):
        apply_edit(repo, edit("pkg/stats.py", "return v[99]", "x"), PROFILE, {})
    (repo / "pkg" / "dup.py").write_text("a = 1\na = 1\n")
    with pytest.raises(EditError, match="2 times"):
        apply_edit(repo, edit("pkg/dup.py", "a = 1", "a = 2"), PROFILE, {})


@pytest.mark.parametrize("path", ["../outside.py", "pkg/missing.py", ".git/config"])
def test_refuses_bad_paths(repo: Path, path: str) -> None:
    with pytest.raises(EditError):
        apply_edit(repo, edit(path, "a", "b"), PROFILE, {})


def test_refuses_empty_search(repo: Path) -> None:
    with pytest.raises(EditError, match="empty"):
        apply_edit(repo, edit("pkg/stats.py", "", "evil()"), PROFILE, {})
