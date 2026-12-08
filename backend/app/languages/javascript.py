"""JavaScript/TypeScript (MERN): npm, Jest/Vitest/Mocha, eslint, tsc, outline, lock list."""

import json
from pathlib import Path
from typing import Any

import tree_sitter_javascript as ts_javascript
import tree_sitter_typescript as ts_typescript
from tree_sitter import Language, Node, Parser

from app.languages.base import LanguageProfile, OutlineItem, RepoSetup
from app.logs import get_logger

log = get_logger("languages.javascript")

NODE_IMAGE = "patchpilot-node"
TEST_RUNNERS = ("jest", "vitest", "mocha")  # checked in this order

_JS = Language(ts_javascript.language())
_TS = Language(ts_typescript.language_typescript())
_TSX = Language(ts_typescript.language_tsx())

FUNCTION_VALUES = {"arrow_function", "function_expression", "function"}


class JavaScriptProfile(LanguageProfile):
    name = "javascript"
    source_extensions = (".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx")
    test_patterns = (
        "tests/*", "*/tests/*", "test/*", "*/test/*", "*/__tests__/*", "__tests__/*",
        "*.test.js", "*.test.jsx", "*.test.ts", "*.test.tsx", "*.test.mjs", "*.test.cjs",
        "*.spec.js", "*.spec.jsx", "*.spec.ts", "*.spec.tsx", "*.spec.mjs", "*.spec.cjs",
    )
    config_patterns = (
        "package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", ".npmrc",
        "jest.config.*", "jest.setup.*", "vitest.config.*", "vite.config.*", ".mocharc*",
        "babel.config.*", ".babelrc*", "tsconfig*.json", ".eslintrc*", "eslint.config.*",
    )

    def matches(self, repo_dir: Path) -> bool:
        return find_test_runner(read_package_json(repo_dir)) is not None

    def setup(self, repo_dir: Path) -> RepoSetup:
        pkg = read_package_json(repo_dir)
        runner = find_test_runner(pkg) or "jest"
        # --ignore-scripts: never run the repo's own install scripts.
        if (repo_dir / "package-lock.json").is_file():
            install = ["npm ci --ignore-scripts --no-audit --no-fund"]
        else:
            install = ["npm install --ignore-scripts --no-audit --no-fund"]
        deps = _all_deps(pkg)
        lint = ["npx", "--no-install", "eslint", "-f", "json", "."] if "eslint" in deps else None
        has_tsconfig = (repo_dir / "tsconfig.json").is_file()
        typecheck = ["npx", "--no-install", "tsc", "--noEmit"] if has_tsconfig else None
        return RepoSetup(
            language="javascript", test_runner=runner, image=NODE_IMAGE,
            install=install, lint=lint, typecheck=typecheck,
        )

    def test_command(
        self, setup: RepoSetup, report_path: str, test_paths: list[str] | None = None
    ) -> list[str]:
        paths = list(test_paths or [])
        if setup.test_runner == "vitest":
            return ["npx", "--no-install", "vitest", "run", "--reporter=json",
                    f"--outputFile={report_path}", *paths]
        if setup.test_runner == "mocha":
            return ["npx", "--no-install", "mocha", "--reporter", "json",
                    "--reporter-option", f"output={report_path}", *paths]
        return ["npx", "--no-install", "jest", "--ci", "--json",
                f"--outputFile={report_path}", *paths]

    def outline(self, source: str, path: str = "") -> list[OutlineItem]:
        parser = Parser(_pick_grammar(path))
        tree = parser.parse(source.encode("utf-8"))
        items: list[OutlineItem] = []
        _walk(tree.root_node, parent="", items=items)
        return items

    def repro_test_path(self, repo_dir: Path) -> str:
        folder = "tests/" if (repo_dir / "tests").is_dir() else ""
        return f"{folder}patchpilot-repro.test.js"


def read_package_json(repo_dir: Path) -> dict[str, Any]:
    """package.json as a dict, or {} if it is missing or broken."""
    file = repo_dir / "package.json"
    if not file.is_file():
        return {}
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        log.warning("package.json in %s is not valid JSON", repo_dir)
        return {}
    return data if isinstance(data, dict) else {}


def find_test_runner(pkg: dict[str, Any]) -> str | None:
    """jest, vitest or mocha, from the dependencies or the "test" script."""
    deps = _all_deps(pkg)
    script = str(pkg.get("scripts", {}).get("test", ""))
    for runner in TEST_RUNNERS:
        if runner in deps or runner in script:
            return runner
    return None


def _all_deps(pkg: dict[str, Any]) -> set[str]:
    deps: set[str] = set()
    for key in ("dependencies", "devDependencies"):
        deps.update(pkg.get(key, {}) or {})
    return deps


def _pick_grammar(path: str) -> Language:
    if path.endswith(".tsx"):
        return _TSX
    if path.endswith(".ts"):
        return _TS
    return _JS


def _walk(node: Node, parent: str, items: list[OutlineItem]) -> None:
    """Collect functions, classes and methods. Looks inside exports and class bodies."""
    for child in node.children:
        kind = child.type
        if kind in ("function_declaration", "generator_function_declaration"):
            _add(items, "function", child, child.child_by_field_name("name"), parent)
        elif kind in ("class_declaration", "class"):
            name_node = child.child_by_field_name("name")
            _add(items, "class", child, name_node, "")
            class_name = _text(name_node)
            body = child.child_by_field_name("body")
            if body is not None:
                _walk(body, parent=class_name, items=items)
        elif kind == "method_definition":
            _add(items, "method", child, child.child_by_field_name("name"), parent)
        elif kind == "variable_declarator":
            value = child.child_by_field_name("value")
            if value is not None and value.type in FUNCTION_VALUES:
                _add(items, "function", child, child.child_by_field_name("name"), parent)
        elif kind in ("export_statement", "lexical_declaration", "variable_declaration"):
            _walk(child, parent, items)


def _add(items: list[OutlineItem], kind: str, node: Node, name: Node | None, parent: str) -> None:
    items.append(OutlineItem(
        kind=kind,
        name=_text(name) or "(anonymous)",
        start_line=node.start_point.row + 1,
        end_line=node.end_point.row + 1,
        parent=parent,
    ))


def _text(node: Node | None) -> str:
    if node is None or node.text is None:
        return ""
    return node.text.decode("utf-8")