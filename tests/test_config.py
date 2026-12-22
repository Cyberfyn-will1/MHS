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


@pytest.mark.parametrize(
    ("setting", "value", "message"),
    [
        ("DB_POOL_MIN", -1, "DB_POOL_MIN must be zero or greater"),
        ("DB_POOL_MAX", 0, "DB_POOL_MAX must be at least 1"),
        ("DB_POOL_MIN", 6, "DB_POOL_MIN cannot exceed DB_POOL_MAX"),
        ("DB_POOL_WAIT_SECONDS", 0, "DB_POOL_WAIT_SECONDS must be at least 1"),
        ("DB_STATEMENT_TIMEOUT_MS", 0, "DB_STATEMENT_TIMEOUT_MS must be at least 1"),
    ],
)
def test_config_rejects_invalid_database_pool_settings(
    monkeypatch, setting, value, message
):
    monkeypatch.setattr(Config, "SECRET_KEY", "s" * 48)
    monkeypatch.setattr(
        Config, "DATABASE_URL", "postgresql://test:test@127.0.0.1:5432/mhs_test"
    )
    monkeypatch.setattr(Config, "ADMIN_PASSWORD", "test-only-password")
    monkeypatch.setattr(Config, "DB_POOL_MIN", 2)
    monkeypatch.setattr(Config, "DB_POOL_MAX", 5)
    monkeypatch.setattr(Config, setting, value)

    with pytest.raises(RuntimeError, match=message):
        Config.validate()


def test_config_allows_zero_minimum_pool_connections(monkeypatch):
    monkeypatch.setattr(Config, "SECRET_KEY", "s" * 48)
    monkeypatch.setattr(
        Config, "DATABASE_URL", "postgresql://test:test@127.0.0.1:5432/mhs_test"
    )
    monkeypatch.setattr(Config, "ADMIN_PASSWORD", "test-only-password")
    monkeypatch.setattr(Config, "DB_POOL_MIN", 0)
    monkeypatch.setattr(Config, "DB_POOL_MAX", 1)

    Config.validate()
