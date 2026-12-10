# PatchPilot

Paste a GitHub repo link, pick an issue, and PatchPilot explains the bug using the real code from the repo. Say **"Solve it"** and three agents (Researcher, Tester, Coder) try to fix it inside a Docker sandbox. You review the diff and the test results, then download the patch.

**The core idea is a test-driven state machine.** No fix is accepted until a new test proves the bug exists (it fails), and the same test proves the fix works (it passes). Nothing that passed before is allowed to break.

![PatchPilot landing page](docs/screenshots/landing.png)

## Quick start (run it locally with Docker)

> **A request to the judges**
>
> We are students, and we could not host the backend online: cloud servers that can run Docker (like Azure) ask for payment, which we could not afford for this hackathon. So PatchPilot runs on your own computer with one command.
>
> To save you from creating Gemini, Supabase and GitHub accounts, we have shared ready-to-use keys here: **[PatchPilot keys (Google Drive)](https://drive.google.com/drive/folders/1xgB1Qu4hND4g9R8FmqvwnRLbABHVobad?usp=drive_link)**. Just paste them into `backend/.env` (step 3 below). Please use them only to test PatchPilot. These keys will be turned off after judging.
>
> Thank you for your time and patience.

PatchPilot runs on your own computer. You need only **Docker Desktop** and a filled `backend/.env`. No Python or Node install.

1. Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/). Wait for "Engine running".
2. Clone the repo and make the settings file:
   ```bash
   git clone https://github.com/Abhinav-Pogula/PATCH---PILOT.git
   cd PATCH---PILOT
   cp .env.example backend/.env        # Windows: copy .env.example backend\.env
   ```
3. Open `backend/.env` and fill in `GEMINI_API_KEY`, `GEMINI_MODEL`, `GITHUB_TOKEN`, `SUPABASE_URL` and `SUPABASE_KEY` (see [the settings table](#3-backend)).
4. Start everything:
   ```bash
   docker compose up --build
   ```
5. Open http://localhost:5173. Check the backend at http://localhost:8000/health. It should show `{"status":"ok"}`.

The first start takes a few minutes (it builds the images). The first Explain also builds the sandbox image once.

Note: the backend container uses your computer's Docker (`/var/run/docker.sock`) to start the sandbox containers. Only run this on your own computer. Repo code still runs only inside the locked-down sandbox containers.

To stop: `Ctrl+C`, then `docker compose down`.

**Just want to look around?** Run only the frontend: `docker compose up --build --no-deps frontend`. It opens in demo mode with the toy repos. Explain and Solve need the backend.

Prefer to run without Docker Compose? See [Run it on your computer](#run-it-on-your-computer).

### What to test with

These two were solved by PatchPilot in one go, with no extra rule and no help. Use them first.

| # | Repo | Issue | What is wrong | Our result |
|---|---|---|---|---|
| 1 | `py-calculator-bug` (built-in practice repo) | #1 | `median([1, 2, 3, 4])` returns `3.0`, should be `2.5` | Solved, 1 Coder run, 11 tests pass (9 before) |
| 2 | [omarelshamy25x/shamy-taqsim](https://github.com/omarelshamy25x/shamy-taqsim) | [#1](https://github.com/omarelshamy25x/shamy-taqsim/issues/1) | `segment("فالبيت")` leaves the article `ال` stuck to the word | Solved, 1 Coder run, 37 tests pass (33 before) |

How to test each one:

1. Open http://localhost:5173.
2. Pick the repo:
   - For **#1**, type `py-calculator-bug` (or click it under **Quick Launch**).
   - For **#2**, paste `https://github.com/omarelshamy25x/shamy-taqsim`.
3. Open issue **#1** and go to **Chat Review**.
4. Click **Run Explain Analysis**. Wait for the plan (a few minutes: it installs the repo and runs its tests once). Check that it points at the right file (`calculator/stats.py` for #1, `shamy_taqsim/_segments.py` for #2).
5. Type **Solve it**. Do not add any rule. A run takes about 5 to 10 minutes.
6. When it finishes, check: the new repro test passes, the full test suite has more passing tests than before and no new failures, and the diff is small. Then approve and download the patch.

Note: #2 is a real open-source issue. If someone fixes it upstream before you test, the repro test cannot fail, so PatchPilot will correctly stop instead of patching. In that case use #1.

## Contents

- [Results](#results)
- [How it works](#how-it-works)
- [The four safety rules](#the-four-safety-rules)
- [What is real and what is a demo](#what-is-real-and-what-is-a-demo)
- [Run it on your computer](#run-it-on-your-computer)
- [Optional: deploy on a server](#optional-deploy-on-a-server)
- [Troubleshooting](#troubleshooting)
- [Project layout](#project-layout)

## Results

These are real runs with Gemini and Docker. Nothing in this table is estimated.

| Repo and issue | Result | Tests after fix (before) | Notes |
|---|---|---|---|
| `toy-repos/py-calculator-bug` (even-length median is wrong) | Solved | 11 passed (9) | 1 Coder run, no new lint errors |
| [shamy-taqsim #1](https://github.com/omarelshamy25x/shamy-taqsim/issues/1) | Solved | 37 passed (33) | 1 Coder run |
| [shamy-arqam #2](https://github.com/omarelshamy25x/shamy-arqam/issues/2) | Solved | 302 passed (300) | Solved on the first try. Later fixed upstream by another contributor (PR #4, merged 2026-12-09), so it can no longer be re-tested. |
| [shamy-tarqim #1](https://github.com/omarelshamy25x/shamy-tarqim/issues/1) | Solved after a user rule | 42 passed (41) | First run escalated (new ruff lint). Solved after the rule "use f-strings only". Known issue: the patch puts `}` in `OPENERS`, so it needs a human fix before going upstream. |
| [shamy-arabic-nlp #426](https://github.com/omarelshamy25x/shamy-arabic-nlp/issues/426) | Escalated (correct) | – (615) | The issue asks `normalize()` to keep newlines, but the existing test `test_normalize_whitespace` expects them to become spaces. PatchPilot tried 9 patches, refused every one that broke a passing test, and escalated with the reason. |

The other toy repos (`py-date-parser-bug`, `py-text-utils-bug`, `mern-cart-total-bug`, `mern-todo-api-bug`) have not had a full Solve run yet.

## How it works

```mermaid
flowchart TD
    A[Paste repo link] --> B[Repo overview and issues]
    B --> C[Pick an issue]
    subgraph G1[Graph 1: Explain]
        C --> P[Pre-flight: clone at a fixed commit, install, baseline test run]
        P --> R1[Researcher: FAISS + BM25 search, AST outline, git blame]
    end
    R1 --> U{User approves the plan in chat}
    U -- Solve it --> T1
    subgraph G2[Graph 2: Solve, runs in the background]
        T1[Tester: write the smallest repro test] --> RC{Fails twice, for the right reason?}
        RC -- no, max 3 tries --> T1
        RC -- yes --> L[Lock tests and test config, save SHA-256 hashes]
        L --> CO[Coder: small search/replace edits]
        CO --> V[Verify in a fresh sandbox: repro test, full suite vs baseline, ruff + mypy]
        V --> DG[Diff rules: max 3 files, 50 lines]
        DG --> RV[Reviewer: read-only verdict]
        V -- fail --> RR{Retry router}
        DG -- fail --> RR
        RV -- reject --> RR
        RR -- under 3 patch tries --> CO
        RR -- under 2 full loops --> PL[Researcher gives a NEW hypothesis]
        PL --> CO
        RR -- limits reached --> ESC[Escalate with the reason and the best patch]
    end
    RV -- approve --> H{Human review}
    H -- approve --> D[Download the patch]
```

Agents: **Chat** (talks to you), **Researcher**, **Tester**, **Coder**, **Reviewer**. The flow between them is plain LangGraph code, not an LLM.

## The four safety rules

1. **Baseline run.** The full test suite runs once before any change, so "nothing that passed may fail" can be checked.
2. **Repro gate.** The new test must fail twice in a row, for the reason in the bug report, not because of an import or syntax error.
3. **Lock.** Tests, test config and CI files become read-only and are hashed. The Coder's edit tool refuses them.
4. **Retry limits.** 3 repro tries, 3 patch tries per loop, 2 full loops, plus a 20-minute and 400k-token budget per issue. Escalating is a normal result, not a crash. All limits are in `backend/app/graph/limits.py`.

Sandbox: all repo code runs only in Docker. Each run gets a fresh container, a non-root user, and limits on memory (1 GB), CPU (1), processes (256) and time. The install step has network. The test step runs with no network. No secrets go inside the container. Issue text and code comments are treated as data, never as instructions.

## What is real and what is a demo

- **Real (uses the backend):** the **Chat Review** page. Explain, chat, Solve, live progress, approve and patch download all go through the FastAPI backend.
- **Simulated:** some **Workspace** tabs (Agents, DevOps, Diff) show demo data. The Workspace page calls GitHub without a token and falls back to built-in demo data when it hits the rate limit.
- **Opening a pull request** has an API route (`POST /api/jobs/{id}/pull-request`), but it has not been tested on a real repo yet. Use patch download.
- **Languages:** Python + pytest is tested end to end. JavaScript (Jest, Vitest, Mocha) support exists in the code but has not had a full Solve run.

The frontend was built by a teammate. The backend, agents and sandbox are in `backend/`.

## Run it on your computer

This is the manual way, without Docker Compose. Docker Desktop is still needed for the sandbox.

### What you need

- Python 3.11 or newer (tested on 3.12 and 3.13)
- Node.js 22 or newer
- Git
- Docker Desktop (Windows/macOS) or Docker Engine (Linux), **running**
- A Gemini API key, a Supabase project, and a GitHub token

### 1. Docker Desktop (Windows)

1. Install Docker Desktop and use the WSL 2 backend.
2. Start Docker Desktop and wait until it says "Engine running".
3. Check it in PowerShell:
   ```powershell
   docker run --rm hello-world
   ```
   You should see "Hello from Docker!".
4. If you get `docker-credential-desktop: executable file not found in %PATH%`, Docker's helper folder is missing from PATH. Fix it with one of these:
   - Add `C:\Program Files\Docker\Docker\resources\bin` to your user PATH, then open a new terminal.
   - Or open `%USERPROFILE%\.docker\config.json` and delete the line `"credsStore": "desktop",`.

The first Explain builds the sandbox image `patchpilot-python`. That takes a few minutes once. After that, pre-flight takes about 5 minutes per repo on Docker Desktop.

### 2. Database (Supabase)

Create a Supabase project. Open the SQL editor and run [`backend/app/database/tables.sql`](backend/app/database/tables.sql).

### 3. Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate            # Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
copy ..\.env.example .env         # Linux/macOS: cp ../.env.example .env
```

Fill in `backend/.env`:

| Setting | What it is |
|---|---|
| `GEMINI_API_KEY` | Your Gemini key |
| `GEMINI_MODEL` | A model your key can use. We used `gemini-3.1-flash-lite` and `gemini-3.5-flash-lite`. |
| `GITHUB_TOKEN` | A GitHub token (reads public repos) |
| `SUPABASE_URL`, `SUPABASE_KEY` | From Supabase, Project Settings > API |
| `FRONTEND_ORIGIN` | The exact frontend address, for example `http://localhost:5173` (no trailing slash) |

Secrets live only in `backend/.env`. Never commit it.

Check and start:

```powershell
pytest -q                          # expected: 153 passed, 4 skipped
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000/health. You should see `{"status":"ok"}`. API docs are at http://127.0.0.1:8000/docs.

### 4. Frontend

In a second terminal, from the repo root:

```powershell
echo VITE_API_BASE_URL=http://127.0.0.1:8000 > frontend\.env.local
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open http://localhost:5173. You can also set the backend address in the sidebar under **API Endpoint**.

### 5. Try it

1. Paste `https://github.com/omarelshamy25x/shamy-taqsim`.
2. Open **Chat Review** for issue **#1**.
3. Click **Run Explain Analysis** and read the plan.
4. Type **Solve it**. A run takes about 5 to 10 minutes.
5. Review the diff and test results, approve, and download the patch.

To add a rule before solving, start a chat message with `Rule:`, for example `Rule: use f-strings only`.

## Optional: deploy on a server

You do not need this to try PatchPilot. Running locally is enough. This is only for hosting it for other people. The backend needs Docker, so it cannot run on hosts like Vercel or Render. Run the backend on a VM (we used Ubuntu 24.04, 2 vCPU, 8 GB RAM) and the frontend on Vercel.

### 1. Install the basics and Docker

```bash
sudo apt update && sudo apt -y upgrade
sudo apt install -y git python3-venv python3-pip caddy
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
exit        # log in again so the docker group applies
docker run --rm hello-world
```

### 2. Get the code and install

```bash
git clone https://github.com/Abhinav-Pogula/PATCH---PILOT.git ~/patchpilot
cd ~/patchpilot/backend
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -e ".[dev]"
cp ../.env.example .env
nano .env                 # fill in the keys; FRONTEND_ORIGIN = your Vercel URL
chmod 600 .env
pytest -q                 # expected: 153 passed, 4 skipped
```

### 3. Run the backend as a service

Create `/etc/systemd/system/patchpilot.service` (change `azureuser` to your VM user):

```ini
[Unit]
Description=PatchPilot backend
After=network-online.target docker.service
Requires=docker.service

[Service]
User=azureuser
WorkingDirectory=/home/azureuser/patchpilot/backend
ExecStart=/home/azureuser/patchpilot/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Note the two dashes in `--host` and `--port`. With one dash, uvicorn refuses to start.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now patchpilot
systemctl status patchpilot --no-pager
curl http://127.0.0.1:8000/health        # {"status":"ok"}
```

### 4. HTTPS with Caddy

The Vercel frontend uses HTTPS, so the backend needs HTTPS too. Give the VM a DNS name (on Azure: Public IP > Configuration > DNS name label), open ports 80 and 443, then put this in `/etc/caddy/Caddyfile`:

```
your-name.centralindia.cloudapp.azure.com {
    reverse_proxy 127.0.0.1:8000
}
```

```bash
sudo systemctl restart caddy
curl https://your-name.centralindia.cloudapp.azure.com/health
```

### 5. Frontend on Vercel

Import the repo on Vercel with these settings:

| Setting | Value |
|---|---|
| Root Directory | repo root |
| Install Command | `npm --prefix frontend ci` |
| Build Command | `npm --prefix frontend run build` |
| Output Directory | `frontend/dist` |
| Node.js | 22 or newer |
| Env variable | `VITE_API_BASE_URL=https://your-name...cloudapp.azure.com` |

Then put the Vercel URL in `FRONTEND_ORIGIN` on the VM and run `sudo systemctl restart patchpilot`.

### Everyday commands

| Task | Command |
|---|---|
| Backend logs | `journalctl -u patchpilot -f` |
| Update code | `cd ~/patchpilot && git pull && sudo systemctl restart patchpilot` |
| Free disk | `docker image prune -af` (only when no job is running) |

Restarting the backend kills a running Solve job. Start a new chat after a restart.

## Troubleshooting

| Problem | Fix |
|---|---|
| Service does not start | Run `journalctl -u patchpilot -n 50`. Check `--host` and `--port` have two dashes, and the paths match your user. |
| `permission denied ... docker.sock` | `sudo usermod -aG docker $USER`, log in again, restart the service. |
| `docker-credential-desktop` not found | See [Docker Desktop](#1-docker-desktop-windows). On Linux, delete `"credsStore"` from `~/.docker/config.json`. |
| Frontend shows "Preview Mode" | `VITE_API_BASE_URL` is missing. Add it and rebuild or redeploy. |
| CORS error in the browser | `FRONTEND_ORIGIN` must match the frontend URL exactly (`https://`, no trailing slash). Restart the backend. |
| 429 or quota errors | The free Gemini tier has a small daily limit, and one Explain + Solve needs about 15 to 30 calls. Use another model or enable billing. |
| 503 or very slow model calls | The model is overloaded. Switch `GEMINI_MODEL` to another model. |
| Out of memory during install | Use a VM with at least 8 GB RAM. |
| Caddy has no certificate | Ports 80 and 443 must be open and the DNS name must be set. |

## Project layout

| Folder | What is inside |
|---|---|
| `backend/app/api` | HTTP routes: `/api/repo`, `/api/chat`, `/api/jobs` |
| `backend/app/agents` | Chat, Researcher, Tester, Coder, Reviewer, and their prompts |
| `backend/app/graph` | The two LangGraph graphs, state, routers, limits |
| `backend/app/tools` | Code search (FAISS + BM25), read file, outline, git, apply edit |
| `backend/app/safety` | Repro check, lock, patch builder, diff rules |
| `backend/app/sandbox` | Docker runner and sandbox images |
| `backend/app/jobs`, `database`, `github` | Background jobs and live events, Supabase, GitHub API |
| `backend/tests` | Unit tests with a fake model and a fake sandbox |
| `frontend/` | React + Vite app |
| `toy-repos/` | 5 small repos with one planted bug each (3 Python, 2 JavaScript) |

Tech stack: Python, FastAPI, LangGraph + LangChain, Gemini, FAISS + BM25, tree-sitter, Docker, pytest, ruff, mypy, PyGithub, Pydantic, Supabase Postgres, SSE, React.
