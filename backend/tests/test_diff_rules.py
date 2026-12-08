"""Tests FIRST for app/safety/diff_rules.py: the numeric diff guardrail."""

from app.languages.python import PythonProfile
from app.safety.diff_rules import check_diff, parse_diff

PROFILE = PythonProfile()
SUSPECTS = ["calculator/stats.py"]


def diff_for(path: str, removed: list[str], added: list[str]) -> str:
    body = "".join(f"-{line}\n" for line in removed) + "".join(f"+{line}\n" for line in added)
    return (f"diff --git a/{path} b/{path}\n--- a/{path}\n+++ b/{path}\n"
            f"@@ -1,{len(removed)} +1,{len(added)} @@\n{body}")


GOOD = diff_for("calculator/stats.py", ["    return float(ordered[mid])"],
                ["    if len(ordered) % 2 == 0:",
                 "        return (ordered[mid - 1] + ordered[mid]) / 2",
                 "    return float(ordered[mid])"])


def test_parse_diff_counts_files_and_lines() -> None:
    files = parse_diff(GOOD)
    assert files == {"calculator/stats.py": 4}


def test_good_patch_passes() -> None:
    result = check_diff(GOOD, PROFILE, SUSPECTS)
    assert result.ok, result.problems


def test_empty_patch_fails() -> None:
    assert not check_diff("", PROFILE, SUSPECTS).ok


def test_too_many_files() -> None:
    diff = "".join(diff_for(f"calculator/m{i}.py", ["a"], ["b"]) for i in range(4))
    result = check_diff(diff, PROFILE, [f"calculator/m{i}.py" for i in range(4)])
    assert not result.ok and any("files" in p for p in result.problems)


def test_too_many_lines() -> None:
    diff = diff_for("calculator/stats.py", [], [f"x{i} = {i}" for i in range(51)])
    result = check_diff(diff, PROFILE, SUSPECTS)
    assert not result.ok and any("lines" in p for p in result.problems)


def test_only_suspect_or_approved_files() -> None:
    diff = diff_for("calculator/operations.py", ["a"], ["b"])
    assert not check_diff(diff, PROFILE, SUSPECTS).ok
    assert check_diff(diff, PROFILE, SUSPECTS, approved=["calculator/operations.py"]).ok


def test_no_test_config_or_dependency_files() -> None:
    for path in ("tests/test_stats.py", "conftest.py", "pyproject.toml", "requirements.txt",
                 ".github/workflows/ci.yml"):
        result = check_diff(diff_for(path, ["a"], ["b"]), PROFILE, [path])
        assert not result.ok, path


def test_no_binary_files() -> None:
    diff = ("diff --git a/calculator/logo.png b/calculator/logo.png\n"
            "Binary files a/calculator/logo.png and b/calculator/logo.png differ\n")
    assert not check_diff(diff, PROFILE, ["calculator/logo.png"]).ok


def test_no_secrets() -> None:
    for secret in ('API_KEY = "sk-abcdefghijklmnopqrstuvwxyz123456"',
                   'token = "ghp_' + "a" * 36 + '"',
                   "-----BEGIN RSA PRIVATE KEY-----"):
        diff = diff_for("calculator/stats.py", [], [secret])
        result = check_diff(diff, PROFILE, SUSPECTS)
        assert not result.ok and any("secret" in p for p in result.problems), secret
