"""Tests FIRST for app/graph/routers.py: routers only READ the state and pick the next node."""

import time

from app.graph import limits
from app.graph.routers import (
    route_after_check,
    route_after_repro,
    route_retry,
    within_budget,
)
from app.graph.state import Budget, Counters, PatchPilotState


def state(**fields: object) -> PatchPilotState:
    base: dict[str, object] = {"counters": Counters(),
                               "budget": Budget(started_at=time.time())}
    base.update(fields)
    return base  # type: ignore[return-value]


def test_repro_ok_goes_to_lock() -> None:
    assert route_after_repro(state(repro_ok=True)) == "lock"


def test_repro_retries_then_escalates() -> None:
    assert route_after_repro(state(repro_ok=False, counters=Counters(repro_retries=1))) == "tester"
    assert route_after_repro(state(repro_ok=False, counters=Counters(
        repro_retries=limits.MAX_REPRO_RETRIES))) == "escalate"


def test_check_ok_moves_on() -> None:
    assert route_after_check(state(checks_ok=True), "guardrail") == "guardrail"


def test_failed_patch_goes_back_to_coder() -> None:
    s = state(checks_ok=False, counters=Counters(patch_retries=1))
    assert route_after_check(s, "guardrail") == "coder"


def test_patch_cap_starts_a_new_full_loop() -> None:
    s = state(checks_ok=False, counters=Counters(patch_retries=limits.MAX_PATCH_RETRIES))
    assert route_retry(s) == "prepare_loop"


def test_all_loops_used_escalates() -> None:
    s = state(checks_ok=False, counters=Counters(patch_retries=limits.MAX_PATCH_RETRIES,
                                                 full_loops=limits.MAX_FULL_LOOPS))
    assert route_retry(s) == "escalate"


def test_worst_case_is_nine_coder_runs() -> None:
    """Simulate always-failing patches: count how many times the Coder would run."""
    counters = Counters()
    coder_runs = 0
    while True:
        coder_runs += 1
        counters.patch_retries += 1  # verify node: the patch failed
        nxt = route_retry(state(checks_ok=False, counters=counters.model_copy()))
        if nxt == "escalate":
            break
        if nxt == "prepare_loop":  # prepare_loop node
            counters.full_loops += 1
            counters.patch_retries = 0
    assert coder_runs == 9


def test_budget_exceeded_escalates() -> None:
    old = Budget(started_at=time.time() - limits.JOB_TIME_LIMIT_SECONDS - 1)
    s = state(checks_ok=False, budget=old, counters=Counters(patch_retries=1))
    assert not within_budget(s)
    assert route_retry(s) == "escalate"
    assert route_after_repro(state(repro_ok=False, budget=old)) == "escalate"
    tokens = Budget(started_at=time.time(), tokens_used=limits.JOB_TOKEN_BUDGET + 1)
    assert not within_budget(state(budget=tokens))


def test_cancelled_job_stops() -> None:
    assert route_after_check(state(checks_ok=True, status="cancelled"), "guardrail") == "stop"
    assert route_after_repro(state(repro_ok=True, status="cancelled")) == "stop"
