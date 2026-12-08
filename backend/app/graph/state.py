"""The ONE shared state for both graphs, plus the structured models agents return.

Rule: each node returns only the fields it owns. Routers only read.
"""

import operator
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, TypedDict

from pydantic import BaseModel, Field, TypeAdapter

Language = Literal["python", "javascript"]
JobStatus = Literal["queued", "running", "review", "done", "escalated", "failed", "cancelled"]


class RepoRef(BaseModel):
    """Which repo and exact commit we work on."""

    url: str
    commit_sha: str = ""
    workdir: str = ""  # local folder of the clone
    language: Language | None = None
    sandbox_image: str = ""  # Docker image with the repo's dependencies installed


class SuspectFile(BaseModel):
    """A place in the code the Researcher thinks is involved. Must come from a tool result."""

    path: str
    start_line: int = Field(ge=1)
    end_line: int = Field(ge=1)
    note: str = ""


class ResearchResult(BaseModel):
    """What the Researcher returns."""

    suspect_files: list[SuspectFile]
    hypothesis: str = Field(description="Root cause in at most 3 sentences")
    confidence: float = Field(ge=0.0, le=1.0)
    plan: list[str]
    needs_user_input: bool = False
    question_for_user: str = ""


class TestRunResult(BaseModel):
    """One test run, in the same shape for pytest and Jest."""

    __test__ = False  # tell pytest this is not a test class

    exit_code: int
    passed: int = 0
    failed: int = 0
    errors: int = 0
    skipped: int = 0
    passed_tests: list[str] = []
    failed_tests: list[str] = []
    output_tail: str = ""
    duration_seconds: float = 0.0
    timed_out: bool = False

    @property
    def total(self) -> int:
        return self.passed + self.failed + self.errors + self.skipped


class PatchEdit(BaseModel):
    """One search/replace edit from the Coder."""

    path: str
    search: str
    replace: str


class ReviewResult(BaseModel):
    """What the Reviewer returns."""

    approve: bool
    issues: list[str] = []
    summary: str = ""
    evidence: list[SuspectFile] = []


class Counters(BaseModel):
    """Retry counters. Only nodes change these, routers only read them."""

    repro_retries: int = 0
    patch_retries: int = 0
    full_loops: int = 0
    coder_runs: int = 0


class Budget(BaseModel):
    """Time and token spend for this issue."""

    started_at: float = 0.0
    tokens_used: int = 0


class Event(BaseModel):
    """One step in the trace panel: who did what, with what input, and what it saw."""

    agent: str
    tool: str = ""
    input: dict[str, Any] = {}
    output: dict[str, Any] = {}
    at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())


class PatchPilotState(TypedDict, total=False):
    """The shared state. `events` is append-only (nodes return new events, LangGraph adds them)."""

    chat_id: str
    job_id: str
    bug_report: str
    repo: RepoRef
    baseline_results: TestRunResult
    baseline_checks: dict[str, list[str]]  # lint / typecheck issues before any change
    suspect_files: list[SuspectFile]
    hypothesis: str
    confidence: float
    plan: list[str]
    hypothesis_history: list[str]
    plan_constraints: list[str]
    repro_test_path: str
    repro_error_log: str
    repro_ok: bool
    locked_hashes: dict[str, str]
    patch_edits: list[PatchEdit]
    patch_diff: str
    failed_patches: list[str]
    test_output: str
    checks_ok: bool
    review_verdict: bool
    review_notes: str
    counters: Counters
    budget: Budget
    events: Annotated[list[Event], operator.add]
    status: JobStatus
    escalation_reason: str


def state_to_json(state: PatchPilotState) -> dict[str, Any]:
    """Turn the state into plain JSON (for saving in the jobs table)."""
    out: dict[str, Any] = {}
    for key, value in state.items():
        out[key] = _to_plain(value)
    return out


def _to_plain(value: Any) -> Any:
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    if isinstance(value, list):
        return [_to_plain(v) for v in value]
    if isinstance(value, dict):
        return {k: _to_plain(v) for k, v in value.items()}
    return value


def state_from_json(data: dict[str, Any]) -> PatchPilotState:
    """The opposite of state_to_json: plain JSON (from the jobs table) back to models."""
    return _STATE_ADAPTER.validate_python(data)


_STATE_ADAPTER: TypeAdapter[PatchPilotState] = TypeAdapter(PatchPilotState)
