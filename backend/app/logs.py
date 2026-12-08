"""Logging setup. Every module gets its logger from here."""

import logging

LOG_FORMAT = "%(asctime)s | %(levelname)-7s | %(name)s | %(message)s"


def setup_logging(level: str = "INFO") -> None:
    """Configure the root logger once, when the app starts."""
    logging.basicConfig(level=level, format=LOG_FORMAT, force=True)


def get_logger(name: str) -> logging.Logger:
    """Return a named logger, for example get_logger("researcher")."""
    return logging.getLogger(f"patchpilot.{name}")