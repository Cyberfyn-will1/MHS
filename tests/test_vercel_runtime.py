"""Vercel runtime compatibility regression tests."""

import logging

from mhs import logging_setup


def test_vercel_logging_uses_stderr_without_writing_to_read_only_project(
    monkeypatch, tmp_path
):
    """Vercel's deployed source tree is read-only; logging must not create files."""
    logger = logging.getLogger("mhs")
    old_handlers = list(logger.handlers)
    for handler in old_handlers:
        logger.removeHandler(handler)

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setattr(logging_setup, "LOG_DIR", tmp_path / "read-only-logs")
    monkeypatch.setattr(logging_setup, "_CONFIGURED", False)

    def reject_file_logging(*args, **kwargs):
        raise AssertionError("Vercel runtime must not open a project-local log file")

    monkeypatch.setattr(logging_setup, "RotatingFileHandler", reject_file_logging)

    try:
        configured = logging_setup.setup_logging()
        assert configured.handlers
        assert any(type(handler) is logging.StreamHandler for handler in configured.handlers)
        assert not (tmp_path / "read-only-logs").exists()
    finally:
        for handler in list(logger.handlers):
            logger.removeHandler(handler)
            handler.close()
        for handler in old_handlers:
            logger.addHandler(handler)
        logging_setup._CONFIGURED = True
