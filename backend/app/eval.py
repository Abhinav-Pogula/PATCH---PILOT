"""Evaluation harness: run Explain + Solve across toy-repos and report metrics.

Usage:
    python -m app.eval --dry-run
    python -m app.eval --repos py-calculator-bug
    python -m app.eval --explain-only --json eval-report.json
    python -m app.eval --json eval-report.json
"""

from __future__ import annotations

import argparse
import shutil
import tempfile
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from app.agents.llm import DEFAULT_MODEL, LLMNotConfiguredError, get_chat_model
from app.config import get_settings
from app.graph.explain_graph import ExplainGraph, copy_local_repo, new_explain_state
from app.graph.solve_graph import SolveGraph
from app.graph.state import Budget, Counters, PatchPilotState
from app.logs import get_logger
from app.safety.diff_rules import parse_diff
from app.safety.lock import unlock_for_cleanup

log = get_logger("eval")

DEFAULT_TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"


class EvalResult(BaseModel):
    """Metrics from evaluating PatchPilot on one repository."""

    repo: str
    issue_title: str = ""
    language: str = ""
    status: str
    passed: bool = False
    baseline_passed: int = 0
    repro_ok: bool = False
    repro_retries: int = 0
    coder_runs: int = 0
    patch_retries: int = 0
    full_loops: int = 0
    diff_files: int = 0
    diff_changed_lines: int = 0
    tokens_used: int = 0
    duration_seconds: float = 0.0
    repro_test_path: str = ""
    hypothesis: str = ""
    reason: str = ""


class EvalReport(BaseModel):
    """Aggregate report across all evaluated repositories."""

    mode: str = "solve"  # "solve" or "explain"
    model: str = ""
    results: list[EvalResult] = []
    total: int = 0
    passed: int = 0
    escalated: int = 0
    failed: int = 0
    pass_rate: float = 0.0
    avg_coder_runs: float = 0.0
    avg_duration_seconds: float = 0.0
    total_tokens: int = 0


def discover_repos(
    toy_repos_dir: Path = DEFAULT_TOY_REPOS,
    only: Sequence[str] | None = None,
) -> list[Path]:
    """Return sorted toy-repo folders containing an ISSUE.md file."""
    if not toy_repos_dir.is_dir():
        return []
    wanted = {name.strip() for name in (only or []) if name.strip()}
    found = [
        path
        for path in sorted(toy_repos_dir.iterdir())
        if path.is_dir() and (path / "ISSUE.md").is_file()
    ]
    if wanted:
        missing = wanted - {p.name for p in found}
        if missing:
            raise ValueError(f"Unknown toy repo(s): {', '.join(sorted(missing))}")
        found = [p for p in found if p.name in wanted]
    return found


def issue_title(issue_text: str) -> str:
    """First non-empty line of ISSUE.md without markdown heading markers."""
    for line in issue_text.splitlines():
        clean = line.lstrip("# ").strip()
        if clean:
            return clean
    return ""


def summarize_results(
    results: list[EvalResult],
    mode: str = "solve",
    model: str = "",
) -> EvalReport:
    """Compute aggregate metrics from per-repo results."""
    total = len(results)
    passed = sum(1 for r in results if r.passed)
    escalated = sum(1 for r in results if r.status == "escalated")
    failed = sum(1 for r in results if r.status in ("failed", "error"))
    pass_rate = round(passed / total, 4) if total else 0.0
    avg_coder = round(sum(r.coder_runs for r in results) / total, 2) if total else 0.0
    avg_dur = round(sum(r.duration_seconds for r in results) / total, 2) if total else 0.0
    total_tokens = sum(r.tokens_used for r in results)
    return EvalReport(
        mode=mode,
        model=model,
        results=results,
        total=total,
        passed=passed,
        escalated=escalated,
        failed=failed,
        pass_rate=pass_rate,
        avg_coder_runs=avg_coder,
        avg_duration_seconds=avg_dur,
        total_tokens=total_tokens,
    )


def evaluate_repo(
    repo_dir: Path,
    llm: Any,
    sandbox: Any = None,
    explain_only: bool = False,
) -> EvalResult:
    """Run Explain (and optionally Solve) on one toy repo in an isolated temp directory."""
    bug_report = (repo_dir / "ISSUE.md").read_text(encoding="utf-8")
    title = issue_title(bug_report)
    started = time.monotonic()
    tmp_root = Path(tempfile.mkdtemp(prefix=f"patchpilot-eval-{repo_dir.name}-"))
    workdir = tmp_root / "repo"
    final: PatchPilotState = {}
    try:
        sha = copy_local_repo(repo_dir, workdir)
        state = new_explain_state(
            chat_id=f"eval-{repo_dir.name}",
            repo_url=f"local://{repo_dir.name}",
            bug_report=bug_report,
            workdir=str(workdir),
            commit_sha=sha,
        )
        explained = ExplainGraph(llm, sandbox).run(state)
        final = explained
        if explain_only or explained.get("status") == "failed":
            duration = round(time.monotonic() - started, 2)
            return _result_from_state(
                repo_dir.name, title, explained, duration, explain_only=explain_only
            )
        solved = SolveGraph(llm, sandbox).run(explained)
        final = solved
        duration = round(time.monotonic() - started, 2)
        return _result_from_state(
            repo_dir.name, title, solved, duration, explain_only=False
        )
    except Exception as err:  # noqa: BLE001 - capture per-repo failure so the batch continues
        log.exception("eval failed on %s", repo_dir.name)
        duration = round(time.monotonic() - started, 2)
        return EvalResult(
            repo=repo_dir.name,
            issue_title=title,
            status="error",
            passed=False,
            duration_seconds=duration,
            reason=str(err),
        )
    finally:
        locked = final.get("locked_hashes", {})
        if workdir.exists() and locked:
            try:
                unlock_for_cleanup(workdir, locked)
            except OSError as err:
                log.warning("could not unlock %s during cleanup: %s", workdir, err)
        shutil.rmtree(tmp_root, ignore_errors=True)


def evaluate_all(
    toy_repos_dir: Path = DEFAULT_TOY_REPOS,
    llm: Any = None,
    sandbox: Any = None,
    only: Sequence[str] | None = None,
    explain_only: bool = False,
    model: str = "",
) -> EvalReport:
    """Discover and evaluate matching toy repos, returning an aggregate EvalReport."""
    repos = discover_repos(toy_repos_dir, only=only)
    active_llm = llm if llm is not None else get_chat_model()
    active_model = model or (
        get_settings().gemini_model or DEFAULT_MODEL if llm is None else ""
    )
    results = [
        evaluate_repo(repo_dir, active_llm, sandbox=sandbox, explain_only=explain_only)
        for repo_dir in repos
    ]
    mode = "explain" if explain_only else "solve"
    return summarize_results(results, mode=mode, model=active_model)


def _result_from_state(
    repo_name: str,
    title: str,
    state: PatchPilotState,
    duration: float,
    explain_only: bool,
) -> EvalResult:
    repo_ref = state.get("repo")
    language = str(repo_ref.language or "") if repo_ref is not None else ""
    status = str(state.get("status", "failed"))
    baseline = state.get("baseline_results")
    counters = state.get("counters") or Counters()
    budget = state.get("budget") or Budget()
    diff = state.get("patch_diff", "")
    parsed = parse_diff(diff) if diff else {}
    if explain_only:
        passed = status != "failed" and bool(state.get("suspect_files"))
        status = "explained" if passed else "failed"
    else:
        passed = status == "review"
    reason = "" if passed else (
        state.get("escalation_reason", "")
        or ("No suspect files found." if explain_only else "")
    )
    return EvalResult(
        repo=repo_name,
        issue_title=title,
        language=language,
        status=status,
        passed=passed,
        baseline_passed=baseline.passed if baseline is not None else 0,
        repro_ok=bool(state.get("repro_ok", False)),
        repro_retries=counters.repro_retries,
        coder_runs=counters.coder_runs,
        patch_retries=counters.patch_retries,
        full_loops=counters.full_loops,
        diff_files=len(parsed),
        diff_changed_lines=sum(parsed.values()),
        tokens_used=budget.tokens_used,
        duration_seconds=duration,
        repro_test_path=state.get("repro_test_path", ""),
        hypothesis=state.get("hypothesis", ""),
        reason=reason.splitlines()[0] if reason else "",
    )


def format_table(report: EvalReport) -> str:
    """Format an EvalReport as a Markdown table plus summary line."""
    lines = [
        "| Repo | Lang | Status | Baseline | Repro | Coder | Loops | Diff | Tokens | Time (s) |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for r in report.results:
        diff_cell = f"{r.diff_files}f/{r.diff_changed_lines}l" if r.diff_files else "-"
        repro_cell = "yes" if r.repro_ok else "no"
        lines.append(
            f"| `{r.repo}` | {r.language or '-'} | {r.status} | {r.baseline_passed} "
            f"| {repro_cell} | {r.coder_runs} | {r.full_loops} | {diff_cell} "
            f"| {r.tokens_used} | {r.duration_seconds:.1f} |"
        )
    lines.append("")
    pct = report.pass_rate * 100
    lines.append(
        f"Summary ({report.mode}): {report.passed}/{report.total} passed ({pct:.0f}%), "
        f"{report.escalated} escalated, {report.failed} failed | "
        f"avg coder runs: {report.avg_coder_runs} | "
        f"total tokens: {report.total_tokens} | "
        f"avg time: {report.avg_duration_seconds:.1f}s"
    )
    return "\n".join(lines)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.eval",
        description="Run PatchPilot Explain + Solve across toy-repos and report metrics.",
    )
    parser.add_argument(
        "--toy-repos",
        type=Path,
        default=DEFAULT_TOY_REPOS,
        help="Path to the toy-repos directory.",
    )
    parser.add_argument(
        "--repos",
        nargs="+",
        default=None,
        help="Only evaluate these repo directory names.",
    )
    parser.add_argument(
        "--explain-only",
        action="store_true",
        help="Run only Graph 1 (Explain) without Solve.",
    )
    parser.add_argument(
        "--json",
        type=Path,
        default=None,
        help="Optional path to write the full JSON report.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="List discovered toy repos and exit without calling Docker or the LLM.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    try:
        repos = discover_repos(args.toy_repos, only=args.repos)
    except ValueError as err:
        print(f"Error: {err}")
        return 2
    if not repos:
        print(f"No toy repos found in {args.toy_repos}")
        return 1
    if args.dry_run:
        print(f"Discovered {len(repos)} toy repo(s) in {args.toy_repos}:")
        for repo in repos:
            title = issue_title((repo / "ISSUE.md").read_text(encoding="utf-8"))
            print(f"  - {repo.name}: {title}")
        return 0
    try:
        report = evaluate_all(
            toy_repos_dir=args.toy_repos,
            only=args.repos,
            explain_only=args.explain_only,
        )
    except LLMNotConfiguredError as err:
        print(f"Error: {err}")
        return 1
    print(format_table(report))
    if args.json is not None:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(report.model_dump_json(indent=2), encoding="utf-8")
        print(f"\nWrote JSON report to {args.json}")
    return 0 if report.failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
