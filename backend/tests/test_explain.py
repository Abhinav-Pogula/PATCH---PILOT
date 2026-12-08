"""Tests for the Researcher, Graph 1 and the Explain chat routes (fake model + fake Docker)."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.agents import chat as chat_agent
from app.agents.chat import ChatReply
from app.agents.researcher import check_evidence, run_researcher
from app.graph.explain_graph import ExplainGraph, copy_local_repo, new_explain_state
from app.graph.state import ResearchResult, SuspectFile
from app.languages.python import PythonProfile
from tests.conftest import FakeDB
from tests.fakes import FakeLLM, FakeSandbox, tool_call

TOY_REPOS = Path(__file__).resolve().parents[2] / "toy-repos"
CALC = TOY_REPOS / "py-calculator-bug"
ISSUE = "median([1, 2, 3, 4]) returns 3.0 instead of 2.5"


def calc_repo(tmp_path: Path) -> tuple[Path, str]:
    if not CALC.is_dir():
        pytest.skip("toy repo not found")
    dest = tmp_path / "repo"
    return dest, copy_local_repo(CALC, dest)


def good_result(**changes: object) -> ResearchResult:
    data: dict[str, object] = {
        "suspect_files": [
            SuspectFile(path="calculator/stats.py", start_line=11, end_line=17, note="median"),
            SuspectFile(path="made/up.py", start_line=1, end_line=5),  # no tool showed this
        ],
        "hypothesis": "median() returns the upper middle value for even lists.",
        "confidence": 0.9,
        "plan": ["Write a failing test first", "Average the two middle values"],
    }
    data.update(changes)
    return ResearchResult.model_validate(data)


def researcher_llm(*extra: object) -> FakeLLM:
    return FakeLLM(
        tool_turns=[
            tool_call("search_code", {"query": "median even"}),
            tool_call("read_file", {"path": "calculator/stats.py", "start_line": 1,
                                    "end_line": 30}, "c2"),
        ],
        structured=[good_result(), *extra],  # type: ignore[list-item]
    )


def test_researcher_keeps_only_evidence_it_saw(tmp_path: Path) -> None:
    repo, _ = calc_repo(tmp_path)
    llm = researcher_llm()
    result, events = run_researcher(llm, repo, PythonProfile(), ISSUE)
    assert [s.path for s in result.suspect_files] == ["calculator/stats.py"]
    assert result.confidence == 0.9 and not result.needs_user_input
    tools_used = [e.tool for e in events]
    assert tools_used[:2] == ["search_code", "read_file"] and events[-1].tool == ""
    assert "def median" in events[1].output["code"]  # the model saw real code
    task = llm.seen[0][1].content
    assert "=====BEGIN BUG REPORT=====" in task and ISSUE in task


def test_check_evidence_clamps_lines_and_lowers_confidence() -> None:
    clamped = check_evidence(good_result(suspect_files=[
        SuspectFile(path="./calculator/stats.py", start_line=20, end_line=999)]),
        {"calculator/stats.py": 24})
    assert (clamped.suspect_files[0].start_line, clamped.suspect_files[0].end_line) == (20, 24)
    empty = check_evidence(good_result(), {})
    assert empty.suspect_files == [] and empty.confidence <= 0.2 and empty.needs_user_input
    assert empty.question_for_user


def test_bad_tool_args_do_not_crash(tmp_path: Path) -> None:
    repo, _ = calc_repo(tmp_path)
    llm = FakeLLM(tool_turns=[tool_call("read_file", {"path": "../../etc/passwd"})],
                  structured=[good_result()])
    _, events = run_researcher(llm, repo, PythonProfile(), ISSUE)
    assert "error" in events[0].output


def test_explain_graph_end_to_end(tmp_path: Path) -> None:
    repo, sha = calc_repo(tmp_path)
    sandbox = FakeSandbox()
    state = new_explain_state("", "local://calc", ISSUE, str(repo), sha)
    final = ExplainGraph(researcher_llm(), sandbox).run(state)  # type: ignore[arg-type]
    assert final["repo"].language == "python" and final["repo"].commit_sha == sha
    assert final["repo"].sandbox_image == "patchpilot-job:fake"
    assert final["baseline_results"].passed == 9
    assert final["baseline_checks"]["lint"] == ["a.py: F401 unused"]
    assert final["suspect_files"][0].path == "calculator/stats.py"
    agents = [e.agent for e in final["events"]]
    assert "system" in agents and "researcher" in agents
    message = chat_agent.explain_message(final)
    assert "calculator/stats.py" in message and "90%" in message
    block = chat_agent.code_blocks(final)[0]
    assert "def median" in block.code and block.start_line == 8


def test_preflight_failure_stops_before_researcher(tmp_path: Path) -> None:
    repo = tmp_path / "go-repo"
    repo.mkdir()
    (repo / "main.go").write_text("package main\n")
    (repo / "ISSUE.md").write_text("bug")
    sha = copy_local_repo(repo, tmp_path / "work")
    state = new_explain_state("", "local://go", "bug", str(tmp_path / "work"), sha)
    llm = FakeLLM()
    final = ExplainGraph(llm, FakeSandbox()).run(state)  # type: ignore[arg-type]
    assert final["status"] == "failed" and "Pre-flight failed" in final["escalation_reason"]
    assert llm.seen == []  # the Researcher never ran
    assert "could not prepare" in chat_agent.explain_message(final)


def test_chat_routes_flow(fake_db: FakeDB, monkeypatch: pytest.MonkeyPatch,
                          tmp_path: Path) -> None:
    if not CALC.is_dir():
        pytest.skip("toy repo not found")
    from app.api import chat_routes
    from app.main import app

    llm = researcher_llm(ChatReply(reply="Only stats.py changes.",
                                   new_constraints=["only touch stats.py"]))
    monkeypatch.setattr(chat_routes, "get_chat_model", lambda: llm)
    monkeypatch.setattr("app.graph.explain_graph.DockerSandbox", FakeSandbox)
    monkeypatch.setattr(chat_routes, "workspace_for", lambda chat_id: tmp_path / chat_id)
    client = TestClient(app)

    started = client.post("/api/chat/start", json={"local_path": str(CALC)}).json()
    chat_id = started["chat_id"]  # the background task runs before TestClient returns

    view = client.get(f"/api/chat/{chat_id}").json()
    assert view["status"] == "ready"
    assert view["code_blocks"][0]["path"] == "calculator/stats.py"
    assert "def median" in view["code_blocks"][0]["code"]
    assert view["messages"][0]["role"] == "assistant"

    reply = client.post(f"/api/chat/{chat_id}/message",
                        json={"content": "Please only touch stats.py"}).json()
    assert reply["reply"] == "Only stats.py changes."
    view = client.get(f"/api/chat/{chat_id}").json()
    assert view["plan_constraints"] == ["only touch stats.py"]
    assert [m["role"] for m in view["messages"]] == ["assistant", "user", "assistant"]

    events = client.get(f"/api/chat/{chat_id}/events").json()
    assert {"researcher", "system"} <= {e["agent"] for e in events}
    # The UI draws text, never a dict, so the summary must be a non-empty string.
    assert all(isinstance(e["summary"], str) and e["summary"] for e in events)


def test_start_needs_a_source() -> None:
    from app.main import app

    assert TestClient(app).post("/api/chat/start", json={}).status_code == 422


def test_chat_rejects_unbundled_local_folder(tmp_path: Path) -> None:
    from app.main import app

    (tmp_path / "ISSUE.md").write_text("Sample issue", encoding="utf-8")
    response = TestClient(app).post("/api/chat/start", json={"local_path": str(tmp_path)})
    assert response.status_code == 400


def test_chat_saves_explicit_rule_and_sees_real_phase() -> None:
    llm = FakeLLM(structured=[ChatReply(reply="Ok.", new_constraints=[])])
    state = new_explain_state("c1", "local://x", "bug", "", "")
    reply = chat_agent.answer(llm, state, [], "Rule: use f-strings only", phase="escalated")
    assert reply.new_constraints == ["use f-strings only"]  # saved even if the model missed it
    context = llm.seen[-1][-1].content
    assert "JOB PHASE (the truth for status questions): escalated" in context
    assert "Nothing is running" in context
