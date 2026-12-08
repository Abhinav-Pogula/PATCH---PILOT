"""Decision functions for Graph 2. They only READ the state (nodes change the counters)."""

import time

from app.graph import limits
from app.graph.state import Budget, Counters, PatchPilotState


def within_budget(state: PatchPilotState) -> bool:
    """False once the job used its total time or token budget."""
    budget = state.get("budget") or Budget()
    if budget.started_at and time.time() - budget.started_at > limits.JOB_TIME_LIMIT_SECONDS:
        return False
    return budget.tokens_used <= limits.JOB_TOKEN_BUDGET


def route_after_repro(state: PatchPilotState) -> str:
    """After Tester phase 1: lock if the repro is good, else retry or escalate."""
    if state.get("status") == "cancelled":
        return "stop"
    if state.get("repro_ok"):
        return "lock"
    counters = state.get("counters") or Counters()
    if not within_budget(state) or counters.repro_retries >= limits.MAX_REPRO_RETRIES:
        return "escalate"
    return "tester"


def route_after_check(state: PatchPilotState, next_node: str) -> str:
    """After a check (tests, guardrail, reviewer): go on if it passed, else the retry router."""
    if state.get("status") == "cancelled":
        return "stop"
    if state.get("checks_ok"):
        return next_node
    return route_retry(state)


def route_retry(state: PatchPilotState) -> str:
    """The retry router: Coder again, a new full loop (new hypothesis), or escalate."""
    counters = state.get("counters") or Counters()
    if not within_budget(state):
        return "escalate"
    if counters.patch_retries < limits.MAX_PATCH_RETRIES:
        return "coder"
    if counters.full_loops < limits.MAX_FULL_LOOPS:
        return "prepare_loop"
    return "escalate"
