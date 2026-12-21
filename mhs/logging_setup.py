"""
Logging setup for MHS.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: One configured logger for the whole application. Logs are written to
         logs/mhs.log (rotating) and to stderr, and every line carries a
         request id so a single request can be traced end to end.
"""

from __future__ import annotations

import logging
import os
import sys
from logging.handlers import RotatingFileHandler

from .config import LOG_DIR

_CONFIGURED = False


class RequestIdFilter(logging.Filter):
    """Attach the current request id to every log record."""

    def filter(self, record: logging.LogRecord) -> bool:  # pragma: no cover
        if not hasattr(record, "request_id"):
            record.request_id = "-"
        return True


def setup_logging(level: str = "INFO") -> logging.Logger:
    """Configure and return the 'mhs' logger. Safe to call more than once."""
    global _CONFIGURED
    logger = logging.getLogger("mhs")
    if _CONFIGURED:
        return logger

    # Vercel's deployment bundle is read-only. Its runtime logs are collected
    # from stderr, so do not try to create or rotate files in the source tree.
    if not os.getenv("VERCEL"):
        LOG_DIR.mkdir(parents=True, exist_ok=True)

    logger.setLevel(getattr(logging, level.upper(), logging.INFO))
    logger.propagate = False

    fmt = logging.Formatter(
        "%(asctime)s %(levelname)-7s [%(request_id)s] %(name)s: %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    request_filter = RequestIdFilter()

    if not os.getenv("VERCEL"):
        file_handler = RotatingFileHandler(
            LOG_DIR / "mhs.log", maxBytes=10 * 1024 * 1024, backupCount=10, encoding="utf-8"
        )
        file_handler.setFormatter(fmt)
        file_handler.addFilter(request_filter)
        logger.addHandler(file_handler)

    stream_handler = logging.StreamHandler(sys.stderr)
    stream_handler.setFormatter(fmt)
    stream_handler.addFilter(request_filter)
    logger.addHandler(stream_handler)

    # Quiet down noisy third-party loggers.
    logging.getLogger("werkzeug").setLevel(logging.WARNING)
    logging.getLogger("urllib3").setLevel(logging.WARNING)

    _CONFIGURED = True
    return logger


def get_logger(name: str = "mhs") -> logging.Logger:
    """Return a child logger, configuring the root logger on first use."""
    setup_logging()
    return logging.getLogger(name)
