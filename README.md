# PatchPilot

PatchPilot helps contributors go from “Where does this bug live?” to a patch they can review. Open a public GitHub repository, follow an issue into the source, and discuss the fix alongside the relevant files. With the experimental agent backend connected, PatchPilot can reproduce the bug, propose an edit, and test it against the original commit.

![PatchPilot landing page with the repository input above the illustrated crowd](docs/screenshots/landing.png)

## Contents

- [Quick start](#quick-start)
- [Product tour](#product-tour)
- [Architecture](#architecture)
  - [From issue to approved patch](#from-issue-to-approved-patch)
- [Practice repositories](#practice-repositories)
- [Connect the agent backend](#connect-the-agent-backend)
- [Source map](#source-map)
- [Build, test, and deploy](#build-test-and-deploy)

## Quick start

From the repository root, with Node.js 22.12 or later and npm installed, run

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open the address Vite prints. For a walkthrough that needs no credentials, enter **py-calculator-bug** or choose it under **Quick Launch**. Open issue **#1**. The report gives a four-number example you can check by hand. The median of `[1, 2, 3, 4]` should be `2.5`, but the implementation returns `3.0`.

The standalone explorer includes five practice repositories with prepared examples. For public repositories it reads GitHub’s API, subject to the anonymous rate limit, and labels fallback data when live requests fail. In standalone mode, chat uses local responses and the workspace simulates pipeline activity. Connect the backend for model-generated analysis, Docker test runs, patch downloads, and GitHub pull requests.

## Product tour

All four screenshots below follow the same calculator issue in **practice mode**. Select any image to inspect it at full size.

| Repository Overview | Architecture & Stack |
| --- | --- |
| [![Calculator overview showing the bug report, architecture and stack](docs/screenshots/repository.png)](docs/screenshots/repository.png) | [![Calculator architecture view with module graph and selected file](docs/screenshots/architecture.png)](docs/screenshots/architecture.png) |
| Start with the project summary, then open the even-length median issue. | Select a module to inspect its path and connections. For live repositories the frontend infers the map from the file tree and manifests. |

| Developer Workspace | Chat Review |
| --- | --- |
| [![Workspace showing the median investigation beside calculator/stats.py](docs/screenshots/workspace.png)](docs/screenshots/workspace.png) | [![Engineering thread discussing why the median should average the middle pair](docs/screenshots/chat.png)](docs/screenshots/chat.png) |
| Open `calculator/stats.py` beside the issue. The implementation sorts the input and returns the element at index `len(values) // 2`. | Choose **Explain root cause** to discuss the missing even-length case. Add a constraint or save review notes for this issue in the current tab. |

The landing page accepts a GitHub URL or an `owner/repository` pair. The four explorer pages have bookmarkable HTML entry points. For example, `/review.html?repo=practice/py-calculator-bug&issue=1` opens the conversation shown above.

## Architecture

```mermaid
flowchart LR
    UI["React explorer"] --> Fixtures["Practice bundles"]
    UI --> GH["GitHub API"]
    UI --> API["FastAPI"]
    API --> GH
    API --> Graph["LangGraph · Explain and Solve"]
    Graph --> Model["Gemini via LangChain"]
    Graph --> Work["Git checkout and code search"]
    Graph --> Docker["Docker test containers"]
    API --> DB["Supabase Postgres"]
    Graph --> DB
    API -->|Job events via SSE| UI
```

| Layer | Frameworks and responsibilities |
| --- | --- |
| Browser | Vite builds the animated HTML landing page and four React 19 views. Tailwind CSS styles the shell, chat, inspector, and architecture panels. The URL carries repository and issue selection. |
| HTTP API | FastAPI, Uvicorn, and Pydantic expose repository metadata, issue conversations, and background job controls. PyGithub handles authenticated GitHub operations. |
| Agents and retrieval | LangGraph coordinates two graphs. LangChain calls Gemini. Research tools combine BM25 and FAISS search with file reads and symbol outlines for Python and JavaScript/TypeScript. |
| Execution | Language profiles select install, test, and check commands. Docker prepares a dependency image with network access, then runs verification in fresh, network-disabled containers with resource limits. Git worktrees isolate proposed changes. |
| State and progress | Supabase stores chats, messages, job snapshots, and events. Explain runs as a background task. Solve runs in a background thread, saves progress after each step, and exposes server-sent events to the UI. |

### From issue to approved patch

1. **Explore.** The overview combines repository metadata, open issues, languages, and representative files. Open the architecture view to inspect modules or the workspace to read code alongside the issue.
2. **Explain.** In Chat Review, **Run Explain Analysis** prepares a checkout at a specific commit or copies a bundled practice repo. Preflight detects a supported test runner, installs dependencies, and records baseline tests and checks. The Researcher searches the code and returns suspect files, a hypothesis, confidence, and a plan.
3. **Discuss.** Ask for evidence, inspect a cited file, or add a constraint such as preserving a public function signature. The connected chat agent uses the investigation state and recent messages.
4. **Solve.** The Tester writes a regression test and runs it twice to check that it reproduces the reported failure. The service locks protected files. The Coder proposes edits, and verification applies the patch to a fresh worktree, reruns the regression and full suite, and compares lint and type-check results with the baseline.
5. **Review or retry.** Diff rules cap changes at three files and 50 added or removed lines, restrict edits to allowed paths, and check for protected files, binary changes, and likely secrets. The Reviewer assesses a passing candidate. A failed check can send the patch back to the Coder or the issue back to the Researcher for another hypothesis. Exhausted retries escalate with a reason. A user can cancel between steps.
6. **Approve and export.** Inspect the diff, evidence, and review notes. After explicit approval, download the patch or request a pull request for a GitHub repository. The latter creates a fork, branches from the analyzed commit, commits the changes, and opens an upstream PR.

The API groups these operations under `/api/repo` (overview and issues), `/api/chat` (Explain, messages, and trace events), and `/api/jobs` (Solve, status, event stream, cancellation, approval, patch, and pull request). A running backend exposes interactive endpoint documentation at `/docs`.

## Practice repositories

Each directory contains the original issue, implementation, and tests. The browser previews selected source and sample investigation data. The backend uses the directories themselves for local runs.

| Repository and issue | Source and tests | What to investigate |
| --- | --- | --- |
| [py-calculator-bug](toy-repos/py-calculator-bug/ISSUE.md) | `calculator/`, `tests/` · Python, pytest | Even-length median picks the upper middle element. |
| [py-date-parser-bug](toy-repos/py-date-parser-bug/ISSUE.md) | `date_parser/`, `tests/` · Python, pytest | Slash dates use month-first parsing despite the documented day-first format. |
| [py-text-utils-bug](toy-repos/py-text-utils-bug/ISSUE.md) | `text_utils/`, `tests/` · Python, pytest | Repeated spaces, tabs, and newlines produce incorrect word counts. |
| [mern-todo-api-bug](toy-repos/mern-todo-api-bug/ISSUE.md) | `src/routes/`, `src/store/`, `tests/` · Express, Jest, Supertest | An update with `done: false` leaves a completed todo marked done. Tests use an in-memory store. |
| [mern-cart-total-bug](toy-repos/mern-cart-total-bug/ISSUE.md) | `src/cart/`, `src/components/`, `tests/` · React, JavaScript, Jest | A 10% discount deducts a flat 10 from a subtotal of 200, giving 230 after shipping instead of 220. |

The picker also offers **vercel/next.js** and **fastapi/fastapi** as public GitHub examples with bundled preview data. The backend’s supported test profiles are Python with pytest and JavaScript with Jest, Vitest, or Mocha.

## Connect the agent backend

Install Python 3.11+, Git, and a running Docker engine with Linux container support. Keep the frontend running. From the repository root, copy [.env.example](.env.example) to `backend/.env`. Configure the following values there.

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini credentials and an optional model override. Choose a model available to your account. |
| `SUPABASE_URL`, `SUPABASE_KEY` | Backend access to the project database. Run [tables.sql](backend/app/database/tables.sql) in the Supabase SQL editor to create the schema. |
| `GITHUB_TOKEN` | Authenticated GitHub access. Opening a PR requires a token that can fork, commit, and open the PR. |
| `FRONTEND_ORIGIN` | Exact origin printed by Vite, normally `http://localhost:5173`, for browser CORS. |

In a second terminal, activate a Python virtual environment and run

```sh
cd backend
python -m pip install -e ".[dev]"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **API Endpoint → Config** in the explorer sidebar and set `http://127.0.0.1:8000`. The connection check calls `/health`. Open Chat Review and run Explain to exercise the database, model, and sandbox together. Backend credentials belong only in `backend/.env`.

## Source map

| Location | What lives here |
| --- | --- |
| [frontend/](frontend/) | Five HTML entry points, Vite and Tailwind configuration, npm scripts, and lockfile. |
| [frontend/src/](frontend/src/) | React bootstrap, page selection, URL navigation, API adapter, hero animation, and shared styles. |
| [pages](frontend/src/pages/) · [components](frontend/src/components/) | Overview, workspace, review, and architecture screens. Shared components render the shell, chat thread, Markdown, module graph, and Solve controls. |
| [data](frontend/src/data/) · [assets](frontend/src/assets/) · [public](frontend/public/) | Demo repository metadata and sample file contents, source artwork, and public icons. |
| [backend/](backend/) · [app](backend/app/) · [api](backend/app/api/) | Python package and dependencies, FastAPI startup, settings, logging, and HTTP routes. |
| [agents](backend/app/agents/) · [prompts](backend/app/agents/prompts/) · [graph](backend/app/graph/) | Researcher, chat, Tester, Coder, and Reviewer implementations and prompts. Graph state, routing, budgets, and traces. |
| [tools](backend/app/tools/) · [languages](backend/app/languages/) | Code search, file reads, outlines, Git operations, edit application, and language-specific execution profiles. |
| [sandbox](backend/app/sandbox/) · [images](backend/app/sandbox/images/) · [safety](backend/app/safety/) | Container execution and result parsing, Python and Node base images, reproduction checks, locks, patch construction, and diff rules. |
| [jobs](backend/app/jobs/) · [database](backend/app/database/) · [github](backend/app/github/) | Background execution and live updates, SQL schema and persistence, repository metadata and PR creation. |
| [backend/tests](backend/tests/) | Tests for API routes, graph transitions, verification, tools, jobs, persistence, and language support, with reusable fakes. |
| [toy-repos](toy-repos/) · [docs/screenshots](docs/screenshots/) | Five runnable practice projects and the product tour images. |

## Build, test, and deploy

From the repository root, run the frontend checks and preview the production build.

```sh
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend run preview
```

Publish the contents of `frontend/dist/` to a static host that serves all five HTML entry points. Keep relative asset paths intact. The agent API runs as a separate Python service and needs its own Docker engine and service configuration.

With backend development dependencies installed, run `python -m pytest` from `backend/`. The practice projects also have their own test suites. Run `python -m pytest` inside a Python fixture or `npm ci` followed by `npm test` inside a JavaScript fixture.
