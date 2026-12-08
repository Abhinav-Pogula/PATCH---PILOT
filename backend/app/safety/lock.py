"""The lock (a pillar): after the repro test is accepted, test files and test config
become read-only, and we save their SHA-256 hashes. Any change is caught later."""

import hashlib
import os
import stat
from pathlib import Path

from app.languages.base import LanguageProfile, normalize_path
from app.logs import get_logger

log = get_logger("safety.lock")


class LockError(Exception):
    """The lock could not be applied (for example the repro test file is missing)."""


def file_hash(path: Path) -> str:
    """SHA-256 of a file's bytes."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def apply_lock(
    repo_dir: Path, profile: LanguageProfile, repro_test_path: str = ""
) -> dict[str, str]:
    """Hash + make read-only: all test files, test config, CI files and the repro test."""
    paths = set(profile.locked_files(repo_dir))
    if repro_test_path:
        clean = normalize_path(repro_test_path)
        if not (repo_dir / clean).is_file():
            raise LockError(f"Repro test not found: {clean}")
        paths.add(clean)
    hashes: dict[str, str] = {}
    for rel in sorted(paths):
        full = repo_dir / rel
        hashes[rel] = file_hash(full)
        os.chmod(full, stat.S_IREAD | stat.S_IRGRP | stat.S_IROTH)  # read-only for everyone
    log.info("lock: %d files locked in %s", len(hashes), repo_dir)
    return hashes


def verify_lock(repo_dir: Path, locked_hashes: dict[str, str]) -> list[str]:
    """Locked files that were changed or deleted. Empty list = lock intact."""
    broken = []
    for rel, expected in sorted(locked_hashes.items()):
        full = repo_dir / rel
        if not full.is_file() or file_hash(full) != expected:
            broken.append(rel)
    if broken:
        log.warning("lock broken: %s", broken)
    return broken


def is_locked(path: str, profile: LanguageProfile, locked_hashes: dict[str, str]) -> bool:
    """True if nobody may edit this path: a hashed file, or any test/config/CI path."""
    clean = normalize_path(path)
    return clean in locked_hashes or profile.is_locked_path(clean)


def unlock_for_cleanup(repo_dir: Path, locked_hashes: dict[str, str]) -> None:
    """Make locked files writable again, ONLY so the workspace folder can be deleted."""
    for rel in locked_hashes:
        full = repo_dir / rel
        if full.exists():
            os.chmod(full, stat.S_IREAD | stat.S_IWRITE)
