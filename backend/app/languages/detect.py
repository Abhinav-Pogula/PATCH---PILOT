"""Looks at a cloned repo and picks the language profile: Python+pytest or MERN."""

from pathlib import Path

from app.graph.state import Language
from app.languages.base import LanguageProfile, iter_repo_files
from app.languages.javascript import JavaScriptProfile
from app.languages.python import PythonProfile
from app.logs import get_logger

log = get_logger("languages.detect")

PROFILES: dict[str, LanguageProfile] = {
    "python": PythonProfile(),
    "javascript": JavaScriptProfile(),
}


class UnsupportedRepoError(Exception):
    """The repo is not Python+pytest and not JS with Jest/Vitest/Mocha. Pre-flight stops."""


def get_profile(language: Language) -> LanguageProfile:
    """The profile for a language we already know (for example from RepoRef.language)."""
    return PROFILES[language]


def detect_language(repo_dir: Path) -> LanguageProfile:
    """Pick the profile for this repo. If both match, the one with more source files wins."""
    if not repo_dir.is_dir():
        raise UnsupportedRepoError(f"Folder not found: {repo_dir}")
    found = [p for p in PROFILES.values() if p.matches(repo_dir)]
    if not found:
        log.info("detect: %s -> unsupported", repo_dir)
        raise UnsupportedRepoError(
            "PatchPilot supports Python repos with pytest, or JavaScript repos with "
            "Jest, Vitest or Mocha. This repo is neither."
        )
    files = list(iter_repo_files(repo_dir))
    best = max(found, key=lambda p: sum(1 for f in files if p.is_source_file(f)))
    log.info("detect: %s -> %s (matched: %s)", repo_dir, best.name, [p.name for p in found])
    return best