"""Starts the FastAPI server and plugs in the routes from api/."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import chat_routes, job_routes, repo_routes
from app.config import get_settings
from app.logs import get_logger, setup_logging

setup_logging()
log = get_logger("main")

app = FastAPI(title="PatchPilot")

# Let the React app (a different port) call this backend.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[get_settings().frontend_origin],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(repo_routes.router)
app.include_router(chat_routes.router)
app.include_router(job_routes.router)


@app.get("/health")
def health() -> dict[str, str]:
    """Simple check that the server is up."""
    log.info("health check")
    return {"status": "ok"}
