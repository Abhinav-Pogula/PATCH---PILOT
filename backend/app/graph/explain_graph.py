"""Graph 1 (Explain): pre-flight -> Researcher.

pre-flight: clone at a fixed commit, detect language, install deps in Docker,
run the whole test suite once (baseline) + lint/type checks. If anything fails, stop.
"""

import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from langgraph.graph import END, START, StateGraph

from app.agents.researcher import run_researcher
from app.graph.state import Event, PatchPilotState, RepoRef
from app.graph.trace import record
from app.languages.detect import UnsupportedRepoError, detect_language, get_profile
from app.logs import get_logger
from app.sandbox.docker_runner import DockerSandbox, SandboxError
from app.tools.git_tools import clone_at_commit
from app.tools.read_file import ToolError

log = get_logger("graph.explain")

WORKSPACES = Path(tempfile.gettempdir()) / "patchpilot-workspaces"


def workspace_for(chat_id: str) -> Path:
    """Where the clone for one chat lives (outside the backend folder, so --reload ignores it)."""
    return WORKSPACES / chat_id / "repo"


def copy_local_repo(src: Path, dest: Path) -> str:
    """DEV ONLY (toy repos): copy a local folder and make it a git repo with one commit."""
    if dest.exists():
        shutil.rmtree(dest)
    shutil.copytree(src, dest, ignore=shutil.ignore_patterns(
        "node_modules", "__pycache__", "*.egg-info", ".git", ".venv"))
    git = ["git", "-c", "user.name=PatchPilot", "-c", "user.email=patchpilot@example.com"]
    for args in (["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "toy repo snapshot"]):
        subprocess.run([*git, *args], cwd=dest, check=True, capture_output=True)
    out = subprocess.run(["git", "rev-parse", "HEAD"], cwd=dest, check=True,
                         capture_output=True, text=True)
    return out.stdout.strip()


class ExplainGraph:
    """Builds and runs Graph 1. The sandbox and the model are passed in (easy to fake in tests)."""

    def __init__(self, llm: Any, sandbox: DockerSandbox | None = None) -> None:
        self.llm = llm
        self.sandbox = sandbox
        builder = StateGraph(PatchPilotState)
        builder.add_node("preflight", self.preflight)
        builder.add_node("researcher", self.researcher)
        builder.add_edge(START, "preflight")
        builder.add_conditional_edges("preflight", route_after_preflight,
                                      {"researcher": "researcher", "end": END})
        builder.add_edge("researcher", END)
        self.graph = builder.compile()

    def run(self, state: PatchPilotState) -> PatchPilotState:
        result: PatchPilotState = self.graph.invoke(state)  # type: ignore[assignment]
        return result

    # ---------- nodes (each returns only the fields it owns) ----------

    def preflight(self, state: PatchPilotState) -> dict[str, Any]:
        chat_id = state.get("chat_id")
        repo = state["repo"]
        events: list[Event] = [record(chat_id, "system", "preflight", {"repo": repo.url}, {})]
        try:
            workdir = Path(repo.workdir) if repo.workdir else workspace_for(chat_id or "local")
            if repo.workdir and (workdir / ".git").is_dir():
                sha = repo.commit_sha  # already prepared (local toy repo)
            else:
                sha = clone_at_commit(repo.url, workdir, repo.commit_sha)
            events.append(record(chat_id, "system", "clone", {"url": repo.url},
                                 {"commit_sha": sha, "workdir": str(workdir)}))
            profile = detect_language(workdir)
            setup = profile.setup(workdir)
            sandbox = self.sandbox or DockerSandbox()
            image = sandbox.prepare(workdir, setup)
            events.append(record(chat_id, "system", "install", {"commands": setup.install},
                                 {"image": image}))
            baseline = sandbox.run_tests(image, workdir, profile, setup)
            checks = sandbox.run_checks(image, workdir, setup)
            events.append(record(chat_id, "system", "baseline_run", {"language": profile.name},
                                 {"passed": baseline.passed, "failed": baseline.failed,
                                  "errors": baseline.errors, "lint": len(checks.lint),
                                  "typecheck": len(checks.typecheck)}))
        except (UnsupportedRepoError, SandboxError, ToolError, OSError) as err:
            events.append(record(chat_id, "system", "preflight", {}, {"error": str(err)}))
            return {"status": "failed", "escalation_reason": f"Pre-flight failed: {err}",
                    "events": events}
        new_repo = repo.model_copy(update={"commit_sha": sha, "workdir": str(workdir),
                                           "language": profile.name, "sandbox_image": image})
        return {"repo": new_repo, "baseline_results": baseline,
                "baseline_checks": checks.model_dump(), "status": "queued", "events": events}

    def researcher(self, state: PatchPilotState) -> dict[str, Any]:
        repo = state["repo"]
        assert repo.language is not None
        result, events = run_researcher(
            self.llm, Path(repo.workdir), get_profile(repo.language), state["bug_report"],
            chat_id=state.get("chat_id"), plan_constraints=state.get("plan_constraints"),
        )
        return {"suspect_files": result.suspect_files, "hypothesis": result.hypothesis,
                "confidence": result.confidence, "plan": result.plan, "events": events}


def route_after_preflight(state: PatchPilotState) -> str:
    """Router: only READS the state."""
    return "end" if state.get("status") == "failed" else "researcher"


def new_explain_state(chat_id: str, repo_url: str, bug_report: str,
                      workdir: str = "", commit_sha: str = "") -> PatchPilotState:
    return {
        "chat_id": chat_id,
        "bug_report": bug_report,
        "repo": RepoRef(url=repo_url, workdir=workdir, commit_sha=commit_sha),
        "plan_constraints": [],
        "hypothesis_history": [],
        "failed_patches": [],
        "events": [],
        "status": "queued",
    }
