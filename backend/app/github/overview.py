"""Builds the repo page: short description, tech stack, architecture diagram, issue filters.

Everything here is plain code on data from github_client (no AI), so it is fast and testable.
"""

import json
import re
from typing import Literal

from pydantic import BaseModel

from app.github.github_client import IssueSummary, RepoSnapshot

IssueFilter = Literal["all", "good_first_issue", "help_wanted", "bounty"]

# Known libraries -> display name. Checked against requirements/pyproject/package.json text.
_KNOWN_LIBS = {
    "fastapi": "FastAPI",
    "django": "Django",
    "flask": "Flask",
    "pydantic": "Pydantic",
    "sqlalchemy": "SQLAlchemy",
    "pytest": "pytest",
    "numpy": "NumPy",
    "pandas": "pandas",
    "express": "Express",
    "react": "React",
    "next": "Next.js",
    "vue": "Vue",
    "mongoose": "Mongoose",
    "mongodb": "MongoDB",
    "jest": "Jest",
    "vitest": "Vitest",
    "mocha": "Mocha",
    "typescript": "TypeScript",
}


class Overview(BaseModel):
    full_name: str
    html_url: str
    commit_sha: str
    stars: int
    description: list[str]  # at most 5 lines
    tech_stack: list[str]
    architecture_mermaid: str
    supported: bool  # Python+pytest or MERN (JS with a test script)
    support_note: str


def build_overview(snap: RepoSnapshot) -> Overview:
    """Turn a RepoSnapshot into what the repo page shows."""
    stack = detect_tech_stack(snap)
    supported, note = check_supported(snap, stack)
    return Overview(
        full_name=snap.full_name,
        html_url=snap.html_url,
        commit_sha=snap.commit_sha,
        stars=snap.stars,
        description=short_description(snap),
        tech_stack=stack,
        architecture_mermaid=architecture_mermaid(snap.paths, snap.full_name),
        supported=supported,
        support_note=note,
    )


def short_description(snap: RepoSnapshot, max_lines: int = 5) -> list[str]:
    """GitHub description first, then the first plain sentences of the README."""
    lines: list[str] = []
    if snap.description:
        lines.append(snap.description.strip())
    for raw in _readme_text_lines(snap.readme):
        if len(lines) >= max_lines:
            break
        if raw not in lines:
            lines.append(raw)
    return lines[:max_lines]


def _readme_text_lines(readme: str) -> list[str]:
    """Plain prose lines from a README (skip headings, badges, code, lists, HTML)."""
    out: list[str] = []
    in_code = False
    for line in readme.splitlines():
        text = line.strip()
        if text.startswith("```"):
            in_code = not in_code
            continue
        if in_code or not text or text[0] in "#[!<|>-*=" or text[:2].isdigit():
            continue
        text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)  # [link](url) -> link
        if len(text) > 20:
            out.append(text[:200])
    return out


def detect_tech_stack(snap: RepoSnapshot) -> list[str]:
    """Main languages (by bytes) plus known libraries found in config files."""
    langs = sorted(snap.languages, key=lambda name: snap.languages[name], reverse=True)[:4]
    stack: list[str] = list(langs)
    py_files = ("requirements.txt", "pyproject.toml", "setup.py")
    deps_text = " ".join(snap.files.get(n, "") for n in py_files).lower()
    js_deps = _package_json_deps(snap.files.get("package.json", ""))
    for key, name in _KNOWN_LIBS.items():
        in_py = re.search(rf"(^|[\s\"'\[,]){re.escape(key)}([\s\"'<>=~!\],;\[]|$)", deps_text)
        if (in_py or key in js_deps) and name not in stack:
            stack.append(name)
    if "Dockerfile" in snap.files and "Docker" not in stack:
        stack.append("Docker")
    return stack


def _package_json_deps(text: str) -> set[str]:
    if not text:
        return set()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return set()
    deps: set[str] = set()
    for section in ("dependencies", "devDependencies"):
        deps.update((data.get(section) or {}).keys())
    return deps


def check_supported(snap: RepoSnapshot, stack: list[str]) -> tuple[bool, str]:
    """v1 supports Python repos with pytest, and JS (MERN) repos with an npm test script."""
    py_tests = [p for p in snap.paths if p.endswith(".py") and p.split("/")[-1].startswith("test_")]
    if "pytest" in stack or py_tests:
        return True, "Python + pytest: supported"
    pkg = snap.files.get("package.json", "")
    if pkg:
        try:
            test_script = (json.loads(pkg).get("scripts") or {}).get("test", "")
        except json.JSONDecodeError:
            test_script = ""
        if test_script and "no test specified" not in test_script:
            return True, f"JavaScript + npm test ({test_script}): supported"
    return False, "Not supported in v1: needs Python + pytest, or a JS repo with an npm test script"


def architecture_mermaid(
    paths: list[str], title: str, max_folders: int = 8, max_children: int = 5
) -> str:
    """A Mermaid diagram of the top folders and their main sub-folders/files."""
    tops: dict[str, set[str]] = {}
    for path in paths:
        parts = path.split("/")
        if len(parts) < 2 or parts[0].startswith("."):
            continue
        tops.setdefault(parts[0], set())
        if len(parts) >= 2:
            tops[parts[0]].add(parts[1])
    lines = ["graph TD", f'  root["{_safe(title)}"]']
    for i, (folder, children) in enumerate(sorted(tops.items())[:max_folders]):
        node = f"f{i}"
        lines.append(f'  root --> {node}["{_safe(folder)}/"]')
        for j, child in enumerate(sorted(children)[:max_children]):
            lines.append(f'  {node} --> {node}c{j}["{_safe(child)}"]')
    return "\n".join(lines)


def _safe(text: str) -> str:
    return text.replace('"', "'")


def filter_issues(issues: list[IssueSummary], which: IssueFilter) -> list[IssueSummary]:
    """Keep issues whose labels match the filter (label names vary, so we normalise)."""
    if which == "all":
        return issues
    return [i for i in issues if any(_label_matches(label, which) for label in i.labels)]


def _label_matches(label: str, which: IssueFilter) -> bool:
    norm = re.sub(r"[^a-z0-9$]", "", label.lower())
    if which == "good_first_issue":
        return "goodfirstissue" in norm or "firsttimer" in norm or norm == "beginner"
    if which == "help_wanted":
        return "helpwanted" in norm
    if which == "bounty":
        return "bounty" in norm or "$" in norm
    return False