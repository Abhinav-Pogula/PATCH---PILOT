"""Runs repo code safely in Docker. Two stages:

1. prepare(): install dependencies (network ON), then save the container as a job image.
2. run_tests() / run_checks(): a FRESH container from that image each time, network OFF.

Every container: non-root, no secrets, memory/CPU/pids/time/log limits.
"""

import io
import tarfile
import time
import uuid
from pathlib import Path
from typing import Any

import docker
from docker.errors import DockerException, ImageNotFound, NotFound
from docker.types import LogConfig
from pydantic import BaseModel

from app.graph import limits
from app.graph.state import TestRunResult
from app.languages.base import SKIP_DIRS, LanguageProfile, RepoSetup
from app.logs import get_logger
from app.sandbox.test_results import parse_check_output, parse_report

log = get_logger("sandbox")

IMAGES_DIR = Path(__file__).resolve().parent / "images"
WORKDIR = "/work"
REPORT_PATH = "/tmp/pp-report"
SANDBOX_UID = 1000


class SandboxError(Exception):
    """Docker is missing, or the repo's dependencies could not be installed."""


class SandboxRun(BaseModel):
    """The raw result of one command in one container."""

    exit_code: int
    output: str
    duration_seconds: float
    timed_out: bool = False
    report_text: str | None = None


class CheckResults(BaseModel):
    """Lint and type-check issues (line numbers removed), used for the baseline comparison."""

    lint: list[str] = []
    typecheck: list[str] = []


class DockerSandbox:
    """All Docker work for one job."""

    def __init__(self, client: Any = None) -> None:
        try:
            self.client = client or docker.from_env()
            self.client.ping()
        except DockerException as err:
            raise SandboxError(f"Docker is not running: {err}") from err

    # ---------- stage 1: install (network ON) ----------

    def prepare(self, repo_dir: Path, setup: RepoSetup) -> str:
        """Install dependencies in a container and save it as an image. Returns the image tag."""
        self.ensure_base_image(setup)
        script = " && ".join(setup.install)
        log.info("prepare: %s install=%s", repo_dir, script)
        container = self._create(setup.image, ["sh", "-c", script], network=True)
        try:
            self._copy_repo_in(container, repo_dir)
            run = self._start_and_wait(container, limits.SANDBOX_INSTALL_TIMEOUT_SECONDS)
            if run.exit_code != 0 or run.timed_out:
                raise SandboxError(f"Dependency install failed:\n{run.output[-3000:]}")
            tag = f"patchpilot-job:{uuid.uuid4().hex[:12]}"
            repo, version = tag.split(":")
            container.commit(repository=repo, tag=version)
            log.info("prepare: done in %.1fs -> %s", run.duration_seconds, tag)
            return tag
        finally:
            container.remove(force=True)

    def ensure_base_image(self, setup: RepoSetup) -> None:
        """Build patchpilot-python / patchpilot-node from images/ if it is missing."""
        try:
            self.client.images.get(setup.image)
            return
        except ImageNotFound:
            pass
        dockerfile = f"{setup.language if setup.language == 'python' else 'node'}.Dockerfile"
        log.info("building base image %s from %s (first time only)", setup.image, dockerfile)
        self.client.images.build(path=str(IMAGES_DIR), dockerfile=dockerfile, tag=setup.image)

    # ---------- stage 2: run (network OFF) ----------

    def run_tests(
        self,
        image: str,
        repo_dir: Path,
        profile: LanguageProfile,
        setup: RepoSetup,
        test_paths: list[str] | None = None,
    ) -> TestRunResult:
        """Run the tests (all, or only test_paths) in a fresh container."""
        cmd = profile.test_command(setup, REPORT_PATH, test_paths)
        run = self.run(image, repo_dir, cmd, limits.SANDBOX_TEST_TIMEOUT_SECONDS, REPORT_PATH)
        result = parse_report(
            setup.test_runner, run.report_text, run.exit_code, run.output,
            run.duration_seconds, run.timed_out,
        )
        log.info(
            "run_tests: %s paths=%s -> passed=%d failed=%d errors=%d",
            repo_dir, test_paths, result.passed, result.failed, result.errors,
        )
        return result

    def run_checks(self, image: str, repo_dir: Path, setup: RepoSetup) -> CheckResults:
        """Run lint and type-check (each in its own fresh container)."""
        checks = CheckResults()
        timeout = limits.SANDBOX_TEST_TIMEOUT_SECONDS
        if setup.lint:
            run = self.run(image, repo_dir, setup.lint, timeout)
            tool = "eslint" if "eslint" in setup.lint else setup.lint[0]
            checks.lint = parse_check_output(tool, run.output)
        if setup.typecheck:
            run = self.run(image, repo_dir, setup.typecheck, timeout)
            checks.typecheck = parse_check_output("typecheck", run.output)
        log.info("run_checks: lint=%d typecheck=%d", len(checks.lint), len(checks.typecheck))
        return checks

    def run(
        self,
        image: str,
        repo_dir: Path,
        command: list[str],
        timeout: int,
        report_path: str | None = None,
    ) -> SandboxRun:
        """Copy the repo into a fresh container (no network), run one command, read the report."""
        container = self._create(image, command, network=False)
        try:
            self._copy_repo_in(container, repo_dir)
            run = self._start_and_wait(container, timeout)
            if report_path:
                run.report_text = self._read_file(container, report_path)
            return run
        finally:
            container.remove(force=True)

    def remove_image(self, image: str) -> None:
        """Delete a job image when the job ends."""
        try:
            self.client.images.remove(image, force=True)
        except NotFound:
            pass

    # ---------- helpers ----------

    def _create(self, image: str, command: list[str], network: bool) -> Any:
        return self.client.containers.create(
            image,
            command=command,
            working_dir=WORKDIR,
            user=str(SANDBOX_UID),
            environment={},  # no secrets inside, ever
            network_mode="bridge" if network else "none",
            mem_limit=limits.SANDBOX_MEMORY,
            nano_cpus=int(limits.SANDBOX_CPUS * 1_000_000_000),
            pids_limit=limits.SANDBOX_PIDS,
            cap_drop=["ALL"],
            security_opt=["no-new-privileges"],
            log_config=LogConfig(type="json-file", config={"max-size": "5m"}),
        )

    def _start_and_wait(self, container: Any, timeout: int) -> SandboxRun:
        start = time.monotonic()
        container.start()
        timed_out = False
        try:
            exit_code = int(container.wait(timeout=timeout).get("StatusCode", 1))
        except Exception:  # the docker SDK raises a requests timeout error here
            timed_out = True
            exit_code = -1
            container.kill()
        output = container.logs(stdout=True, stderr=True).decode("utf-8", errors="replace")
        return SandboxRun(
            exit_code=exit_code,
            output=output[-limits.SANDBOX_MAX_LOG_CHARS :],
            duration_seconds=time.monotonic() - start,
            timed_out=timed_out,
        )

    def _copy_repo_in(self, container: Any, repo_dir: Path) -> None:
        """Copy the repo into /work (owned by the sandbox user). Skips .git, node_modules..."""
        container.put_archive(WORKDIR, _tar_repo(repo_dir))

    def _read_file(self, container: Any, path: str) -> str | None:
        try:
            stream, _ = container.get_archive(path)
        except NotFound:
            return None
        data = io.BytesIO(b"".join(stream))
        with tarfile.open(fileobj=data) as tar:
            member = tar.next()
            file = tar.extractfile(member) if member else None
            return file.read().decode("utf-8", errors="replace") if file else None


def _tar_repo(repo_dir: Path) -> bytes:
    """Pack the repo as a tar, with every file owned by the sandbox user."""
    buffer = io.BytesIO()

    def owned(info: tarfile.TarInfo) -> tarfile.TarInfo | None:
        if any(part in SKIP_DIRS for part in Path(info.name).parts):
            return None
        info.uid = info.gid = SANDBOX_UID
        info.uname = info.gname = ""
        return info

    with tarfile.open(fileobj=buffer, mode="w") as tar:
        for item in sorted(repo_dir.iterdir()):
            tar.add(item, arcname=item.name, filter=owned)
    return buffer.getvalue()


def run_baseline(repo_dir: Path) -> dict[str, Any]:
    """Pre-flight in one call: detect, install, run all tests + checks. Returns plain JSON."""
    from app.languages.detect import detect_language

    profile = detect_language(repo_dir)
    setup = profile.setup(repo_dir)
    sandbox = DockerSandbox()
    image = sandbox.prepare(repo_dir, setup)
    try:
        tests = sandbox.run_tests(image, repo_dir, profile, setup)
        checks = sandbox.run_checks(image, repo_dir, setup)
    finally:
        sandbox.remove_image(image)
    return {
        "language": profile.name,
        "setup": setup.model_dump(),
        "baseline_results": tests.model_dump(),
        "checks": checks.model_dump(),
    }


if __name__ == "__main__":
    import json
    import sys

    from app.logs import setup_logging

    setup_logging()
    print(json.dumps(run_baseline(Path(sys.argv[1]).resolve()), indent=2))
