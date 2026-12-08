"""Graph 2 (Solve): everything after "Solve it". A cyclic LangGraph state machine.

tester -> (repro gate) -> lock -> coder -> verify -> guardrail -> reviewer -> done
Any failed check goes to the retry router: coder again, or prepare_loop -> researcher
(new hypothesis) -> coder, or escalate. Escalate is a normal result, not a crash.
"""

import time
from collections.abc import Hashable
from pathlib import Path
from typing import Any

from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph

from app.agents.coder import run_coder
from app.agents.researcher import run_researcher
from app.agents.reviewer import run_reviewer
from app.agents.tester import TesterError, run_repro_twice, write_repro_test
from app.graph import limits
from app.graph.routers import route_after_check, route_after_repro
from app.graph.state import Budget, Counters, Event, PatchPilotState
from app.graph.trace import record
from app.languages.base import LanguageProfile, RepoSetup, iter_repo_files
from app.languages.detect import get_profile
from app.logs import get_logger
from app.safety.diff_rules import check_diff
from app.safety.lock import apply_lock, verify_lock
from app.safety.patch_builder import apply_to_fresh, build_patch, remove_worktree
from app.sandbox.docker_runner import DockerSandbox
from app.sandbox.test_results import new_issues, newly_failing
from app.tools.read_file import ToolError

log = get_logger("graph.solve")

DIFF_MARK = "\nDIFF:\n"  # separates the reason from the diff in failed_patches


class SolveGraph:
    """Builds and runs Graph 2. The model and the sandbox are passed in (easy to fake)."""

    def __init__(self, llm: Any, sandbox: Any = None) -> None:
        self.llm = llm
        self._sandbox = sandbox
        b = StateGraph(PatchPilotState)
        for name in ("tester", "lock", "coder", "verify", "guardrail", "reviewer",
                     "prepare_loop", "researcher", "escalate", "done"):
            b.add_node(name, getattr(self, name))
        retry: dict[Hashable, str] = {"coder": "coder", "prepare_loop": "prepare_loop",
                                      "escalate": "escalate", "stop": END}
        b.add_edge(START, "tester")
        b.add_conditional_edges("tester", route_after_repro,
                                {"lock": "lock", "tester": "tester", "escalate": "escalate",
                                 "stop": END})
        b.add_edge("lock", "coder")
        for node, nxt in (("coder", "verify"), ("verify", "guardrail"),
                          ("guardrail", "reviewer"), ("reviewer", "done")):
            b.add_conditional_edges(node, lambda s, n=nxt: route_after_check(s, n),
                                    {**retry, nxt: nxt})
        b.add_edge("prepare_loop", "researcher")
        b.add_edge("researcher", "coder")
        b.add_edge("escalate", END)
        b.add_edge("done", END)
        self.graph = b.compile()

    @property
    def sandbox(self) -> Any:
        if self._sandbox is None:
            self._sandbox = DockerSandbox()
        return self._sandbox

    def start_state(self, state: PatchPilotState) -> PatchPilotState:
        """The Explain state + what a Solve run needs (status, counters, budget)."""
        return {**state, "status": "running", "counters": Counters(),
                "budget": Budget(started_at=time.time()), "failed_patches": [],
                "hypothesis_history": state.get("hypothesis_history", []), "events": []}

    def run(self, state: PatchPilotState) -> PatchPilotState:
        config: RunnableConfig = {"recursion_limit": limits.GRAPH_RECURSION_LIMIT}
        result: PatchPilotState = self.graph.invoke(self.start_state(state), config)  # type: ignore[assignment]
        return result

    def stream(self, state: PatchPilotState) -> Any:
        """Yield the full state after every step (the job runner uses this for live status)."""
        config: RunnableConfig = {"recursion_limit": limits.GRAPH_RECURSION_LIMIT}
        return self.graph.stream(self.start_state(state), config, stream_mode="values")

    # ---------- helpers ----------

    def _ctx(self, state: PatchPilotState) -> tuple[Path, LanguageProfile, RepoSetup, str]:
        repo = state["repo"]
        assert repo.language is not None
        workdir = Path(repo.workdir)
        profile = get_profile(repo.language)
        return workdir, profile, profile.setup(workdir), repo.sandbox_image

    def _event(self, state: PatchPilotState, agent: str, tool: str, input: dict[str, Any],
               output: dict[str, Any]) -> Event:
        return record(state.get("chat_id"), agent, tool, input, output, state.get("job_id"))

    def _fail(self, state: PatchPilotState, reason: str, events: list[Event],
              **extra: Any) -> dict[str, Any]:
        """A patch try failed: count it, remember it, tell the Coder why."""
        counters = (state.get("counters") or Counters()).model_copy()
        counters.patch_retries += 1
        diff = extra.get("patch_diff", state.get("patch_diff", ""))
        failed = [*state.get("failed_patches", []), f"REASON: {reason}{DIFF_MARK}{diff[:3000]}"]
        events.append(self._event(state, "system", "retry_router", {"reason": reason},
                                  {"patch_retries": counters.patch_retries,
                                   "full_loops": counters.full_loops}))
        return {"checks_ok": False, "test_output": reason, "counters": counters,
                "failed_patches": failed, "events": events, **extra}

    # ---------- nodes (each returns only the fields it owns) ----------

    def tester(self, state: PatchPilotState) -> dict[str, Any]:
        workdir, profile, setup, image = self._ctx(state)
        counters = (state.get("counters") or Counters()).model_copy()
        previous = state.get("repro_error_log", "") if counters.repro_retries else ""
        try:
            path, _, event = write_repro_test(self.llm, state, workdir, profile, previous)
        except (TesterError, ValueError) as err:
            counters.repro_retries += 1
            ev = self._event(state, "tester", "write_test", {}, {"error": str(err)})
            return {"repro_ok": False, "repro_error_log": f"REJECTED: {err}",
                    "counters": counters, "events": [ev]}
        check, _ = run_repro_twice(self.sandbox, image, workdir, profile, setup, path,
                                   state.get("bug_report", ""))
        gate = self._event(state, "tester", "repro_check", {"test": path},
                           check.model_dump())
        if not check.ok:
            counters.repro_retries += 1
        log_text = check.error_log if check.ok else f"REJECTED: {check.reason}\n{check.error_log}"
        return {"repro_test_path": path, "repro_ok": check.ok, "repro_error_log": log_text,
                "counters": counters, "events": [event, gate]}

    def lock(self, state: PatchPilotState) -> dict[str, Any]:
        workdir, profile, _, _ = self._ctx(state)
        hashes = apply_lock(workdir, profile, state.get("repro_test_path", ""))
        ev = self._event(state, "system", "lock", {"repro_test": state.get("repro_test_path")},
                         {"locked_files": sorted(hashes)})
        return {"locked_hashes": hashes, "events": [ev]}

    def coder(self, state: PatchPilotState) -> dict[str, Any]:
        workdir, profile, _, _ = self._ctx(state)
        output, tokens, events = run_coder(self.llm, state, workdir)
        counters = (state.get("counters") or Counters()).model_copy()
        counters.coder_runs += 1
        budget = (state.get("budget") or Budget()).model_copy()
        budget.tokens_used += tokens
        build = build_patch(workdir, state["repo"].commit_sha, output.edits, profile,
                            state.get("locked_hashes", {}))
        events.append(self._event(state, "system", "build_patch",
                                  {"edits": len(output.edits)},
                                  {"diff": build.diff, "error": build.error}))
        now: PatchPilotState = {**state, "counters": counters}
        if build.error:
            return self._fail(now, f"Edits could not be applied: {build.error}", events,
                              patch_diff="", budget=budget, patch_edits=output.edits)
        if any(f.rsplit(DIFF_MARK, 1)[-1] == build.diff[:3000]
               for f in state.get("failed_patches", [])):
            return self._fail(now, "This exact patch already failed before", events,
                              patch_diff=build.diff, budget=budget, patch_edits=output.edits)
        return {"counters": counters, "budget": budget, "patch_edits": output.edits,
                "patch_diff": build.diff, "checks_ok": True, "test_output": "", "events": events}

    def verify(self, state: PatchPilotState) -> dict[str, Any]:
        """Tester phase 2: fresh checkout + git apply --check + repro, full suite, checks."""
        workdir, profile, setup, image = self._ctx(state)
        events: list[Event] = []
        try:
            tree = apply_to_fresh(workdir, state["repo"].commit_sha, state["patch_diff"],
                                  state.get("repro_test_path", ""))
        except ToolError as err:
            return self._fail(state, f"git apply --check failed: {err}", events)
        try:
            broken = [p for p in verify_lock(tree, state.get("locked_hashes", {}))
                      if (workdir / p).exists()]
            if broken:
                return self._fail(state, f"Locked files changed: {broken}", events)
            repro = self.sandbox.run_tests(image, tree, profile, setup,
                                           [state["repro_test_path"]])
            events.append(self._event(state, "tester", "run_repro", {},
                                      {"passed": repro.passed, "failed": repro.failed}))
            if repro.failed or repro.errors or not repro.passed:
                return self._fail(state, "The repro test still fails:\n" + repro.output_tail,
                                  events)
            full = self.sandbox.run_tests(image, tree, profile, setup)
            broke = newly_failing(state["baseline_results"], full)
            events.append(self._event(state, "tester", "run_full_suite", {},
                                      {"passed": full.passed, "failed": full.failed,
                                       "newly_failing": broke}))
            if broke:
                return self._fail(state, f"Tests that passed before now fail: {broke}\n"
                                  + full.output_tail, events)
            checks = self.sandbox.run_checks(image, tree, setup)
            base_checks = state.get("baseline_checks", {})
            new = (new_issues(base_checks.get("lint", []), checks.lint)
                   + new_issues(base_checks.get("typecheck", []), checks.typecheck))
            # Lint issues inside our own locked repro test are not the Coder's fault and
            # the Coder may not edit that file, so they must not reject the patch.
            repro_path = state.get("repro_test_path", "")
            new = [i for i in new if not (repro_path and i.startswith(repro_path))]
            events.append(self._event(state, "tester", "run_checks", {}, {"new_issues": new}))
            if new:
                return self._fail(state, f"New lint/type errors: {new}", events)
        finally:
            remove_worktree(workdir, tree)
        baseline = state["baseline_results"].passed
        summary = (f"Repro test passes. Full suite: {full.passed} passed, {full.failed} failed "
                   f"(baseline {baseline} passed). No new lint/type errors.")
        return {"checks_ok": True, "test_output": summary, "events": events}

    def guardrail(self, state: PatchPilotState) -> dict[str, Any]:
        workdir, profile, _, _ = self._ctx(state)
        rules = " ".join(state.get("plan_constraints", []))
        approved = [p for p in iter_repo_files(workdir) if p in rules]
        result = check_diff(state.get("patch_diff", ""), profile,
                            [s.path for s in state.get("suspect_files", [])], approved)
        events = [self._event(state, "system", "diff_guardrail", {"approved": approved},
                              result.model_dump())]
        if not result.ok:
            return self._fail(state, "Diff guardrail: " + "; ".join(result.problems), events)
        return {"checks_ok": True, "events": events}

    def reviewer(self, state: PatchPilotState) -> dict[str, Any]:
        workdir, _, _, _ = self._ctx(state)
        review, tokens, events = run_reviewer(self.llm, state, workdir)
        budget = (state.get("budget") or Budget()).model_copy()
        budget.tokens_used += tokens
        notes = review.summary + ("\nIssues: " + "; ".join(review.issues) if review.issues
                                  else "")
        evidence = ", ".join(f"{e.path}:{e.start_line}-{e.end_line}" for e in review.evidence)
        notes += f"\nEvidence: {evidence}" if evidence else ""
        if not review.approve:
            return self._fail(state, "Reviewer rejected: " + "; ".join(review.issues), events,
                              review_verdict=False, review_notes=notes, budget=budget)
        return {"checks_ok": True, "review_verdict": True, "review_notes": notes,
                "budget": budget, "events": events}

    def prepare_loop(self, state: PatchPilotState) -> dict[str, Any]:
        counters = (state.get("counters") or Counters()).model_copy()
        counters.full_loops += 1
        counters.patch_retries = 0
        history = [*state.get("hypothesis_history", []), state.get("hypothesis", "")]
        ev = self._event(state, "system", "prepare_loop", {},
                         {"full_loops": counters.full_loops, "hypothesis_history": history})
        return {"counters": counters, "hypothesis_history": history, "events": [ev]}

    def researcher(self, state: PatchPilotState) -> dict[str, Any]:
        workdir, profile, _, _ = self._ctx(state)
        result, events = run_researcher(
            self.llm, workdir, profile, state.get("bug_report", ""), state.get("chat_id"),
            state.get("job_id"), avoid_hypotheses=state.get("hypothesis_history", []),
            plan_constraints=state.get("plan_constraints", []))
        return {"suspect_files": result.suspect_files or state.get("suspect_files", []),
                "hypothesis": result.hypothesis, "confidence": result.confidence,
                "plan": result.plan, "events": events}

    def escalate(self, state: PatchPilotState) -> dict[str, Any]:
        counters = state.get("counters") or Counters()
        if not state.get("repro_ok"):
            why = (f"Could not write a test that reproduces the bug after "
                   f"{counters.repro_retries} tries.")
        else:
            why = (f"No patch passed all checks after {counters.coder_runs} Coder runs "
                   f"({counters.full_loops} new hypotheses).")
        last = state.get("test_output") or state.get("repro_error_log", "")
        reason = f"{why}\nLast problem: {last}"
        ev = self._event(state, "system", "escalate", {}, {"reason": reason[:2000]})
        return {"status": "escalated", "escalation_reason": reason, "events": [ev]}

    def done(self, state: PatchPilotState) -> dict[str, Any]:
        ev = self._event(state, "system", "ready_for_review", {},
                         {"diff": state.get("patch_diff", ""),
                          "summary": state.get("review_notes", "")})
        return {"status": "review", "events": [ev]}
