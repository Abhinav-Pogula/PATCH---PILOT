"""Tests for app/languages/ (detect, lock lists, commands, outline)."""

from pathlib import Path

import pytest

from app.languages.base import matches_any, normalize_path
from app.languages.detect import UnsupportedRepoError, detect_language, get_profile
from app.languages.javascript import JavaScriptProfile
from app.languages.python import PythonProfile

# backend/tests/ -> project root -> toy-repos/
TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"

PY = PythonProfile()
JS = JavaScriptProfile()


@pytest.mark.parametrize(
    ("folder", "language", "runner"),
    [
        ("py-calculator-bug", "python", "pytest"),
        ("py-text-utils-bug", "python", "pytest"),
        ("py-date-parser-bug", "python", "pytest"),
        ("mern-todo-api-bug", "javascript", "jest"),
        ("mern-cart-total-bug", "javascript", "jest"),
    ],
)
def test_detect_toy_repos(folder: str, language: str, runner: str) -> None:
    repo = TOY_REPOS / folder
    if not repo.is_dir():
        pytest.skip(f"toy repo not found at {repo}")
    profile = detect_language(repo)
    assert profile.name == language
    assert profile.setup(repo).test_runner == runner


def test_detect_unsupported(tmp_path: Path) -> None:
    (tmp_path / "main.go").write_text("package main\n")
    with pytest.raises(UnsupportedRepoError):
        detect_language(tmp_path)


def test_detect_python_without_pytest_is_unsupported(tmp_path: Path) -> None:
    (tmp_path / "app.py").write_text("print('hi')\n")
    with pytest.raises(UnsupportedRepoError):
        detect_language(tmp_path)


def test_detect_skips_node_modules(tmp_path: Path) -> None:
    (tmp_path / "conftest.py").write_text("")
    (tmp_path / "lib.py").write_text("x = 1\n")
    (tmp_path / "package.json").write_text('{"devDependencies": {"jest": "^30"}}')
    nm = tmp_path / "node_modules" / "big"
    nm.mkdir(parents=True)
    for i in range(5):
        (nm / f"f{i}.js").write_text("module.exports = 1\n")
    assert detect_language(tmp_path).name == "python"  # node_modules files don't count
    assert get_profile("javascript").name == "javascript"


def test_paths_are_normalized() -> None:
    assert normalize_path(".\\tests\\test_a.py") == "tests/test_a.py"
    assert matches_any("pkg/tests/test_a.py", ("*/tests/*",))


@pytest.mark.parametrize(
    "path",
    [
        "tests/test_math.py", "pkg/tests/helpers.py", "test_x.py", "conftest.py",
        "pytest.ini", "tox.ini", "setup.cfg", "pyproject.toml", "requirements-dev.txt",
        ".github/workflows/ci.yml", ".\\tests\\test_win.py",
    ],
)
def test_python_locked_paths(path: str) -> None:
    assert PY.is_locked_path(path)


@pytest.mark.parametrize("path", ["calculator/operations.py", "src/app/core.py", "README.md"])
def test_python_unlocked_paths(path: str) -> None:
    assert not PY.is_locked_path(path)


@pytest.mark.parametrize(
    "path",
    [
        "tests/total.test.js", "src/__tests__/a.js", "src/cart/total.spec.ts", "package.json",
        "package-lock.json", "jest.config.js", "tsconfig.json", ".github/workflows/ci.yml",
    ],
)
def test_javascript_locked_paths(path: str) -> None:
    assert JS.is_locked_path(path)


def test_javascript_source_is_not_locked() -> None:
    assert not JS.is_locked_path("src/cart/total.js")
    assert JS.is_source_file("src/components/CartSummary.jsx")
    assert not JS.is_source_file("tests/total.test.js")


def test_locked_files_on_python_toy_repo() -> None:
    repo = TOY_REPOS / "py-calculator-bug"
    if not repo.is_dir():
        pytest.skip("toy repo not found")
    locked = PY.locked_files(repo)
    assert "pyproject.toml" in locked
    assert "tests/test_operations.py" in locked
    assert "calculator/operations.py" not in locked


def test_python_setup_and_test_command(tmp_path: Path) -> None:
    (tmp_path / "requirements.txt").write_text("pytest\n")
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "x"\n[project.optional-dependencies]\ntest = ["pytest"]\n'
    )
    setup = PY.setup(tmp_path)
    assert "python -m pip install --no-cache-dir -r requirements.txt" in setup.install
    assert setup.install[-1].endswith("-e '.[test]'")
    cmd = PY.test_command(setup, "/tmp/report.xml", ["tests/test_a.py"])
    assert cmd[:3] == ["python", "-m", "pytest"]
    assert "--junitxml=/tmp/report.xml" in cmd
    assert cmd[-1] == "tests/test_a.py"


def test_javascript_setup_and_test_command(tmp_path: Path) -> None:
    (tmp_path / "package.json").write_text(
        '{"scripts": {"test": "vitest"}, "devDependencies": {"vitest": "^3", "eslint": "^9"}}'
    )
    (tmp_path / "package-lock.json").write_text("{}")
    (tmp_path / "tsconfig.json").write_text("{}")
    setup = JS.setup(tmp_path)
    assert setup.test_runner == "vitest"
    assert setup.install == ["npm ci --ignore-scripts --no-audit --no-fund"]
    assert setup.lint is not None and "eslint" in setup.lint
    assert setup.typecheck == ["npx", "--no-install", "tsc", "--noEmit"]
    cmd = JS.test_command(setup, "/tmp/r.json")
    assert "vitest" in cmd and "--outputFile=/tmp/r.json" in cmd


def test_python_outline() -> None:
    source = (
        "import os\n"
        "\n"
        "def add(a, b):\n"
        "    return a + b\n"
        "\n"
        "class Calc:\n"
        "    def mul(self, a, b):\n"
        "        return a * b\n"
        "\n"
        "    async def slow(self):\n"
        "        pass\n"
    )
    items = PY.outline(source, "calc.py")
    got = [(i.kind, i.name, i.start_line, i.end_line, i.parent) for i in items]
    assert got == [
        ("function", "add", 3, 4, ""),
        ("class", "Calc", 6, 11, ""),
        ("method", "mul", 7, 8, "Calc"),
        ("method", "slow", 10, 11, "Calc"),
    ]


def test_python_outline_bad_syntax_returns_empty() -> None:
    assert PY.outline("def broken(:\n", "bad.py") == []


def test_javascript_outline() -> None:
    source = (
        "function subtotal(items) {\n"
        "  return 1;\n"
        "}\n"
        "const shipping = (amount) => {\n"
        "  return 0;\n"
        "};\n"
        "export class Cart {\n"
        "  total() { return 2; }\n"
        "}\n"
        "module.exports = { subtotal };\n"
    )
    items = JS.outline(source, "total.js")
    got = [(i.kind, i.name, i.start_line, i.end_line, i.parent) for i in items]
    assert got == [
        ("function", "subtotal", 1, 3, ""),
        ("function", "shipping", 4, 6, ""),
        ("class", "Cart", 7, 9, ""),
        ("method", "total", 8, 8, "Cart"),
    ]


def test_typescript_outline() -> None:
    items = JS.outline("export function f(x: number): number {\n  return x;\n}\n", "a.ts")
    assert [(i.name, i.start_line, i.end_line) for i in items] == [("f", 1, 3)]


def test_outline_on_real_toy_file() -> None:
    file = TOY_REPOS / "mern-cart-total-bug" / "src" / "cart" / "total.js"
    if not file.is_file():
        pytest.skip("toy repo not found")
    names = [i.name for i in JS.outline(file.read_text(encoding="utf-8"), str(file))]
    assert names == ["subtotal", "shipping", "cartTotal"]


def test_repro_test_path(tmp_path: Path) -> None:
    assert PY.repro_test_path(tmp_path) == "test_patchpilot_repro.py"
    (tmp_path / "tests").mkdir()
    assert PY.repro_test_path(tmp_path) == "tests/test_patchpilot_repro.py"
    assert JS.repro_test_path(tmp_path) == "tests/patchpilot-repro.test.js"
