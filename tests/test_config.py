"""Configuration safety regression tests."""

import pytest

from mhs.config import Config


def test_config_rejects_missing_database_url(monkeypatch):
    monkeypatch.setattr(Config, "SECRET_KEY", "s" * 48)
    monkeypatch.setattr(Config, "DATABASE_URL", "")
    monkeypatch.setattr(Config, "ADMIN_PASSWORD", "test-only-password")

    with pytest.raises(RuntimeError, match="DATABASE_URL is missing"):
        Config.validate()


def test_config_accepts_explicit_database_url(monkeypatch):
    monkeypatch.setattr(Config, "SECRET_KEY", "s" * 48)
    monkeypatch.setattr(
        Config, "DATABASE_URL", "postgresql://test:test@127.0.0.1:5432/mhs_test"
    )
    monkeypatch.setattr(Config, "ADMIN_PASSWORD", "test-only-password")

    Config.validate()


def test_ai_is_disabled_by_default():
    assert Config.AI_ENABLED is False
