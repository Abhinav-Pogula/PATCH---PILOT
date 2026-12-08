# PatchPilot Python sandbox. Repo code runs here, never on the host.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH

# A non-root user owns the venv and the work folder.
RUN useradd --create-home --uid 1000 sandbox \
    && python -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir pytest ruff mypy \
    && mkdir /work \
    && chown -R sandbox:sandbox /opt/venv /work

USER sandbox
WORKDIR /work