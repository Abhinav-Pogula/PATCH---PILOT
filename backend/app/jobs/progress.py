"""Live progress lines for the chat while "Solve it" runs.

Each trace event becomes at most one short, plain-English chat message, so the user sees
what is happening without asking. Every line is built only from the event's real data.
"""

from typing import Any

from app.graph.state import Event

MAX_TEXT = 300  # reasons and errors are cut so one chat message stays short


def progress_line(event: Event) -> str | None:
    """One chat line for this event, or None when the event is not worth a message."""
    out: dict[str, Any] = event.output or {}
    key = (event.agent, event.tool)
    if key == ("tester", "write_test"):
        if out.get("error"):
            return f"🧪 Tester: repro test rejected ({_cut(out['error'])}). Trying again."
        path = event.input.get("path", "")
        return f"🧪 Tester: wrote a test that should fail because of the bug: `{path}`."
    if key == ("tester", "repro_check"):
        if out.get("ok"):
            return "✅ Repro gate: the test fails twice, for the right reason. Bug reproduced."
        return f"⚠️ Repro gate: test rejected ({_cut(out.get('reason', ''))})."
    if key == ("system", "lock"):
        count = len(out.get("locked_files", []))
        return f"🔒 Locked {count} test and config files. Nobody can change them now."
    if key == ("coder", "propose_edits"):
        return f"✍️ Coder: attempt {event.input.get('attempt', '?')}, proposing an edit."
    if key == ("system", "build_patch") and out.get("error"):
        return f"⚠️ The edit could not be applied: {_cut(out['error'])}"
    if key == ("tester", "run_repro"):
        if out.get("failed"):
            return "❌ Fresh sandbox: the repro test still fails with this patch."
        return "✅ Fresh sandbox: the repro test passes with this patch."
    if key == ("tester", "run_full_suite"):
        broke = out.get("newly_failing") or []
        if broke:
            return f"❌ Full test suite: {len(broke)} test(s) that passed before now fail."
        return f"✅ Full test suite: {out.get('passed', 0)} passed, no old test broke."
    if key == ("tester", "run_checks"):
        new = out.get("new_issues") or []
        if new:
            return f"❌ Lint/type checks: {len(new)} new problem(s), e.g. {_cut(str(new[0]))}"
        return "✅ Lint/type checks: no new problems."
    if key == ("system", "diff_guardrail") and not out.get("ok", True):
        return f"❌ Diff rules: {_cut('; '.join(out.get('problems', [])))}"
    if key == ("reviewer", "review"):
        if out.get("approve"):
            return "✅ Reviewer: approved the patch."
        return f"❌ Reviewer: rejected ({_cut('; '.join(out.get('issues', [])))})."
    if key == ("system", "retry_router"):
        retry, loop = out.get("patch_retries", 0), out.get("full_loops", 0)
        return f"🔁 Sending the logs back to the Coder (patch retry {retry}, loop {loop})."
    if key == ("system", "prepare_loop"):
        return "🔍 Researcher: looking for a different explanation of the bug."
    return None


def _cut(text: str) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= MAX_TEXT else text[: MAX_TEXT - 3] + "..."
