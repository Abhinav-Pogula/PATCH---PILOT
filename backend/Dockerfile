# PatchPilot backend (FastAPI + LangGraph agents).
# Build from the repo root:  docker compose build backend
FROM python:3.12-slim

# git is needed to clone the repos we analyse
RUN apt-get update \
    && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*

# Same layout as the repo, so ../toy-repos still works from backend/
WORKDIR /srv/patchpilot/backend
COPY backend/pyproject.toml ./
COPY backend/app ./app
RUN pip install --no-cache-dir -e .
COPY toy-repos /srv/patchpilot/toy-repos

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
