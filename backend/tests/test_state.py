"""Tests for app/graph/state.py and limits.py."""

import pytest
from pydantic import ValidationError

from app.graph import limits
from app.graph.state import (
    Counters,
    Event,
    PatchPilotState,
    RepoRef,
    SuspectFile,
    TestRunResult,
    state_to_json,
)


def test_limits_match_the_architecture() -> None:
    assert limits.MAX_REPRO_RETRIES == 3
    assert limits.MAX_PATCH_RETRIES == 3
    assert limits.MAX_FULL_LOOPS == 2
    assert limits.MAX_DIFF_FILES == 3
    assert limits.MAX_DIFF_CHANGED_LINES == 50


def test_suspect_file_rejects_line_zero() -> None:
    with pytest.raises(ValidationError):
        SuspectFile(path="a.py", start_line=0, end_line=3)


def test_test_run_total() -> None:
    result = TestRunResult(exit_code=1, passed=3, failed=1, errors=1, skipped=1)
    assert result.total == 6


def test_state_to_json_makes_plain_data() -> None:
    state: PatchPilotState = {
        "repo": RepoRef(url="https://github.com/a/b", commit_sha="abc"),
        "counters": Counters(patch_retries=2),
        "events": [Event(agent="researcher", tool="read_file", input={"path": "x.py"})],
    }
    data = state_to_json(state)
    assert data["repo"]["commit_sha"] == "abc"
    assert data["counters"]["patch_retries"] == 2
    assert data["events"][0]["agent"] == "researcher"