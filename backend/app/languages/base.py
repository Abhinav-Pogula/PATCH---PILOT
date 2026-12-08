"""The shape every language must fill in. Agents and the graph only talk to this shape."""

import fnmatch
from abc import ABC, abstractmethod
from collections.abc import Iterator
from pathlib import Path

from pydantic import BaseModel

from app.graph.state import Language

# Folders we never look inside (installed libs, caches, build output).
SKIP_DIRS = {
    ".git", "node_modules", ".venv", "venv", "env", "__pycache__", ".mypy_cache",
    ".pytest_cache", ".ruff_cache", ".tox", "dist", "build", "coverage", ".next",
}

# CI files are locked for every language.
CI_PATTERNS = (
    ".github/*", ".gitlab-ci.yml", ".circleci/*", ".travis.yml",
    "azure-pipelines.yml", "Jenkinsfile", ".pre-commit-config.yaml",
)


class OutlineItem(BaseModel):
    """One function, class or method in a file, with its real line range."""

    kind: str  # "function", "class" or "method"
    name: str
    start_line: int
    end_line: int
    parent: str = ""  # class name for methods


class RepoSetup(BaseModel):
    """Everything the sandbox needs to install, test, lint and type-check one repo."""

    language: Language
    test_runner: str  # "pytest", "jest", "vitest" or "mocha"
    image: str  # Docker image name (built in batch 7)
    install: list[str]  # shell lines, run in the setup stage (network ON)
    lint: list[str] | None = None  # command, run in the test stage (network OFF)
    typecheck: list[str] | None = None


def normalize_path(path: str) -> str:
    """Use forward slashes and no leading './', so Windows and Linux paths match."""
    clean = path.replace("\\", "/").strip()
    while clean.startswith("./"):
        clean = clean[2:]
    return clean.lstrip("/")


def matches_any(path: str, patterns: tuple[str, ...]) -> bool:
    """True if the path (or just its file name) matches one of the glob patterns."""
    clean = normalize_path(path)
    name = clean.rsplit("/", 1)[-1]
    return any(fnmatch.fnmatch(clean, p) or fnmatch.fnmatch(name, p) for p in patterns)


def iter_repo_files(repo_dir: Path) -> Iterator[str]:
    """Yield every file path in the repo (relative, forward slashes), skipping SKIP_DIRS."""
    for item in sorted(repo_dir.iterdir()):
        if item.is_dir():
            if item.name not in SKIP_DIRS:
                for sub in iter_repo_files(item):
                    yield f"{item.name}/{sub}"
        elif item.is_file():
            yield item.name


class LanguageProfile(ABC):
    """One supported language. Fill in every abstract method for a new language."""

    name: Language
    source_extensions: tuple[str, ...]
    test_patterns: tuple[str, ...]  # test files
    config_patterns: tuple[str, ...]  # test config + dependency files

    @abstractmethod
    def matches(self, repo_dir: Path) -> bool:
        """True if this repo uses this language AND a test runner we support."""

    @abstractmethod
    def setup(self, repo_dir: Path) -> RepoSetup:
        """Work out install, lint and type-check commands for this repo."""

    @abstractmethod
    def test_command(
        self, setup: RepoSetup, report_path: str, test_paths: list[str] | None = None
    ) -> list[str]:
        """Command that runs the tests (all, or only test_paths) and writes a report file."""

    @abstractmethod
    def outline(self, source: str, path: str = "") -> list[OutlineItem]:
        """Functions, classes and methods in one file, with line numbers."""

    @abstractmethod
    def repro_test_path(self, repo_dir: Path) -> str:
        """Where the Tester writes its NEW repro test file."""

    def is_source_file(self, path: str) -> bool:
        """A code file of this language that is not a test."""
        return normalize_path(path).endswith(self.source_extensions) and not self.is_test_path(path)

    def is_test_path(self, path: str) -> bool:
        """A test file (the Coder may never touch these)."""
        return matches_any(path, self.test_patterns)

    def is_locked_path(self, path: str) -> bool:
        """Test files, test config, dependency files and CI files. Read-only after the lock."""
        return (
            self.is_test_path(path)
            or matches_any(path, self.config_patterns)
            or matches_any(path, CI_PATTERNS)
        )

    def locked_files(self, repo_dir: Path) -> list[str]:
        """Every file in the repo that the lock must protect."""
        return [p for p in iter_repo_files(repo_dir) if self.is_locked_path(p)]