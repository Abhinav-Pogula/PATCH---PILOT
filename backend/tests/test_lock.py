"""Tests FIRST for app/safety/lock.py: test files + test config are locked and hashed."""

import os
import shutil
from pathlib import Path

import pytest

from app.languages.javascript import JavaScriptProfile
from app.languages.python import PythonProfile
from app.safety.lock import LockError, apply_lock, is_locked, unlock_for_cleanup, verify_lock

TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"


def copy_toy(name: str, tmp_path: Path) -> Path:
    src = TOY_REPOS / name
    if not src.is_dir():
        pytest.skip("toy repo not found")
    dest = tmp_path / name
    shutil.copytree(src, dest, ignore=shutil.ignore_patterns("node_modules", "__pycache__"))
    return dest


def test_lock_hashes_tests_config_and_repro(tmp_path: Path) -> None:
    repo = copy_toy("py-calculator-bug", tmp_path)
    (repo / "tests" / "test_patchpilot_repro.py").write_text("def test_x():\n    assert 0\n")
    hashes = apply_lock(repo, PythonProfile(), "tests/test_patchpilot_repro.py")
    assert "tests/test_patchpilot_repro.py" in hashes
    assert "tests/test_stats.py" in hashes and "pyproject.toml" in hashes
    assert "calculator/stats.py" not in hashes
    assert all(len(h) == 64 for h in hashes.values())  # SHA-256 hex
    unlock_for_cleanup(repo, hashes)


@pytest.mark.skipif(getattr(os, "geteuid", lambda: 1)() == 0, reason="root ignores read-only")
def test_locked_file_cannot_be_written(tmp_path: Path) -> None:
    repo = copy_toy("py-calculator-bug", tmp_path)
    hashes = apply_lock(repo, PythonProfile())
    with pytest.raises(PermissionError):
        (repo / "tests" / "test_stats.py").write_text("def test_cheat():\n    pass\n")
    unlock_for_cleanup(repo, hashes)


def test_verify_lock_finds_changed_and_missing_files(tmp_path: Path) -> None:
    repo = copy_toy("mern-cart-total-bug", tmp_path)
    hashes = apply_lock(repo, JavaScriptProfile())
    assert verify_lock(repo, hashes) == []
    unlock_for_cleanup(repo, hashes)
    (repo / "tests" / "total.test.js").write_text("test('x', () => {})\n")
    (repo / "package.json").unlink()
    assert verify_lock(repo, hashes) == ["package.json", "tests/total.test.js"]


def test_is_locked_covers_hashes_and_patterns() -> None:
    profile = PythonProfile()
    hashes = {"tests/test_patchpilot_repro.py": "0" * 64}
    assert is_locked("tests/test_patchpilot_repro.py", profile, hashes)
    assert is_locked("tests/test_new_file.py", profile, hashes)  # new test files too
    assert is_locked("conftest.py", profile, hashes)
    assert is_locked(".github/workflows/ci.yml", profile, hashes)
    assert is_locked(".\\tests\\test_stats.py", profile, hashes)  # Windows-style path
    assert not is_locked("calculator/stats.py", profile, hashes)


def test_repro_file_must_exist(tmp_path: Path) -> None:
    repo = copy_toy("py-calculator-bug", tmp_path)
    with pytest.raises(LockError):
        apply_lock(repo, PythonProfile(), "tests/test_missing.py")
