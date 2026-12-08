"""Python + pytest: install, test, ruff, mypy, AST outline, and the lock list."""

import ast
import tomllib
from pathlib import Path

from app.languages.base import LanguageProfile, OutlineItem, RepoSetup, iter_repo_files
from app.logs import get_logger

log = get_logger("languages.python")

PYTHON_IMAGE = "patchpilot-python"

# Files that show the repo uses pytest.
PYTEST_CONFIG_FILES = ("pytest.ini", "conftest.py", "tox.ini", "setup.cfg", "pyproject.toml")
REQUIREMENTS_FILES = ("requirements.txt", "requirements-dev.txt", "requirements-test.txt")
TEST_EXTRAS = ("test", "tests", "testing", "dev")


class PythonProfile(LanguageProfile):
    name = "python"
    source_extensions = (".py",)
    test_patterns = (
        "tests/*", "*/tests/*", "test/*", "*/test/*", "test_*.py", "*_test.py", "conftest.py",
    )
    config_patterns = (
        "pytest.ini", "tox.ini", "setup.cfg", "pyproject.toml", "setup.py", "noxfile.py",
        "requirements*.txt", "Pipfile", "Pipfile.lock", "poetry.lock", "uv.lock",
        "mypy.ini", ".mypy.ini", "ruff.toml", ".ruff.toml", ".flake8", ".coveragerc",
    )

    def matches(self, repo_dir: Path) -> bool:
        files = list(iter_repo_files(repo_dir))
        has_python = any(f.endswith(".py") for f in files)
        return has_python and _uses_pytest(repo_dir, files)

    def setup(self, repo_dir: Path) -> RepoSetup:
        install = ["python -m pip install --no-cache-dir --upgrade pip"]
        for req in REQUIREMENTS_FILES:
            if (repo_dir / req).is_file():
                install.append(f"python -m pip install --no-cache-dir -r {req}")
        if (repo_dir / "pyproject.toml").is_file() or (repo_dir / "setup.py").is_file():
            extras = _test_extras(repo_dir)
            target = f".[{','.join(extras)}]" if extras else "."
            install.append(f"python -m pip install --no-cache-dir -e '{target}'")
        return RepoSetup(
            language="python",
            test_runner="pytest",
            image=PYTHON_IMAGE,
            install=install,
            lint=["ruff", "check", "--exit-zero", "--output-format=concise", "."],
            typecheck=["mypy", "--ignore-missing-imports", "--no-error-summary", "."],
        )

    def test_command(
        self, setup: RepoSetup, report_path: str, test_paths: list[str] | None = None
    ) -> list[str]:
        cmd = ["python", "-m", "pytest", "-q", "-p", "no:cacheprovider"]
        return [*cmd, f"--junitxml={report_path}", *(test_paths or [])]

    def outline(self, source: str, path: str = "") -> list[OutlineItem]:
        try:
            tree = ast.parse(source)
        except SyntaxError as err:
            log.warning("outline: cannot parse %s: %s", path or "unknown file", err)
            return []
        items: list[OutlineItem] = []
        for node in tree.body:
            items.extend(_outline_node(node, parent=""))
        return items

    def repro_test_path(self, repo_dir: Path) -> str:
        folder = "tests/" if (repo_dir / "tests").is_dir() else ""
        return f"{folder}test_patchpilot_repro.py"


def _outline_node(node: ast.stmt, parent: str) -> list[OutlineItem]:
    """Turn one top-level or class-level statement into outline items."""
    end = node.end_lineno or node.lineno
    if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
        kind = "method" if parent else "function"
        return [OutlineItem(kind=kind, name=node.name, start_line=node.lineno, end_line=end,
                            parent=parent)]
    if isinstance(node, ast.ClassDef):
        items = [OutlineItem(kind="class", name=node.name, start_line=node.lineno, end_line=end)]
        for child in node.body:
            items.extend(_outline_node(child, parent=node.name))
        return items
    return []


def _uses_pytest(repo_dir: Path, files: list[str]) -> bool:
    """pytest is named in a config file, or there are pytest-style test files."""
    for name in PYTEST_CONFIG_FILES + REQUIREMENTS_FILES:
        file = repo_dir / name
        if file.is_file() and "pytest" in file.read_text(encoding="utf-8", errors="ignore"):
            return True
    if (repo_dir / "conftest.py").is_file():
        return True
    return any(f.rsplit("/", 1)[-1].startswith("test_") and f.endswith(".py") for f in files)


def _test_extras(repo_dir: Path) -> list[str]:
    """Optional-dependency groups in pyproject.toml that hold test tools (like [test])."""
    file = repo_dir / "pyproject.toml"
    if not file.is_file():
        return []
    try:
        data = tomllib.loads(file.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError:
        return []
    extras = data.get("project", {}).get("optional-dependencies", {})
    return [name for name in TEST_EXTRAS if name in extras]