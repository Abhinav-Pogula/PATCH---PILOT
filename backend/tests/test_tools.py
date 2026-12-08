"""Tests for app/tools/ (read_file, outline, git tools, hybrid search). No network needed."""

import shutil
import subprocess
from pathlib import Path

import pytest

from app.languages.detect import detect_language
from app.languages.javascript import JavaScriptProfile
from app.languages.python import PythonProfile
from app.tools.git_tools import changed_files, git_blame, git_log
from app.tools.outline import find_symbol, outline_file
from app.tools.read_file import ToolError, read_file
from app.tools.search_code import CodeIndex, HashEmbedder, search_code, tokenize

TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"

# Each toy issue, and the file where the planted bug really is.
TOY_ISSUES = [
    ("py-calculator-bug", "calculator/stats.py", "median returns wrong value for even list"),
    ("py-text-utils-bug", "text_utils/counts.py", "word_count counts too many words spaces"),
    ("py-date-parser-bug", "date_parser/parse.py", "parse_date crashes on day first dates"),
    ("mern-cart-total-bug", "src/cart/total.js", "cartTotal 10% discount takes off 10 rupees"),
    ("mern-todo-api-bug", "src/routes/todos.js", "PATCH todos done false does not update"),
]


def toy(name: str) -> Path:
    repo = TOY_REPOS / name
    if not repo.is_dir():
        pytest.skip(f"toy repo not found at {repo}")
    return repo


@pytest.fixture
def git_repo(tmp_path: Path) -> Path:
    """A copy of the calculator toy repo with one git commit."""
    repo = tmp_path / "calc"
    shutil.copytree(toy("py-calculator-bug"), repo,
                    ignore=shutil.ignore_patterns("__pycache__", "*.egg-info"))
    git = ["git", "-c", "user.name=Test", "-c", "user.email=t@example.com"]
    subprocess.run([*git, "init", "-q"], cwd=repo, check=True)
    subprocess.run([*git, "add", "."], cwd=repo, check=True)
    subprocess.run([*git, "commit", "-q", "-m", "first commit"], cwd=repo, check=True)
    return repo


def test_read_file_real_lines() -> None:
    repo = toy("py-calculator-bug")
    whole = read_file(repo, "calculator/stats.py")
    part = read_file(repo, "calculator/stats.py", 2, 3)
    assert part.lines == whole.lines[1:3]
    assert part.start_line == 2 and part.end_line == 3
    assert part.numbered().splitlines()[0].startswith("2 | ")


@pytest.mark.parametrize("bad", ["../secret.txt", "/etc/passwd/../../x", ".git/config",
                                 "node_modules/x.js", "missing.py"])
def test_read_file_refuses(bad: str) -> None:
    with pytest.raises(ToolError):
        read_file(toy("py-calculator-bug"), bad)


def test_outline_and_find_symbol() -> None:
    repo = toy("py-calculator-bug")
    outline = outline_file(repo, "calculator/stats.py", PythonProfile())
    median = find_symbol(outline, "median")
    assert median is not None and median.kind == "function"
    code = read_file(repo, outline.path, median.start_line, median.end_line)
    assert code.lines[0].lstrip().startswith("def median")


def test_outline_javascript_file() -> None:
    repo = toy("mern-cart-total-bug")
    outline = outline_file(repo, "src/cart/total.js", JavaScriptProfile())
    assert [i.name for i in outline.items] == ["subtotal", "shipping", "cartTotal"]


def test_git_log_blame_and_changed_files(git_repo: Path) -> None:
    commits = git_log(git_repo, "calculator/stats.py")
    assert len(commits) == 1 and commits[0].message == "first commit"
    blame = git_blame(git_repo, "calculator/stats.py", 1, 2)
    assert [b.line for b in blame] == [1, 2]
    assert blame[0].sha == commits[0].sha and blame[0].author == "Test"
    assert changed_files(git_repo) == []
    (git_repo / "calculator" / "stats.py").write_text("x = 1\n")
    assert changed_files(git_repo) == ["calculator/stats.py"]


def test_tokenize_splits_names() -> None:
    assert {"cart", "total", "carttotal"} <= set(tokenize("cartTotal"))
    assert {"word", "count", "word_count"} <= set(tokenize("word_count()"))


@pytest.mark.parametrize(("folder", "bug_file", "query"), TOY_ISSUES)
def test_search_finds_bug_file_in_top_3(folder: str, bug_file: str, query: str) -> None:
    repo = toy(folder)
    index = CodeIndex.build(repo, detect_language(repo), HashEmbedder())
    hits = index.search(query, k=3, include_tests=False)
    assert bug_file in [h.path for h in hits]
    top = hits[0]
    assert 1 <= top.start_line <= top.end_line and top.found_by


def test_search_code_tool_caches_index(monkeypatch: pytest.MonkeyPatch) -> None:
    repo = toy("py-text-utils-bug")
    monkeypatch.setattr("app.tools.search_code.default_embedder", lambda: HashEmbedder())
    first = search_code(repo, PythonProfile(), "slugify", k=2)
    second = search_code(repo, PythonProfile(), "slugify", k=2)
    assert first == second and first[0].path.endswith("slugify.py")
