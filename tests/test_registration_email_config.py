"""Registration email provider configuration tests; no live email is sent."""

import importlib

import pytest

auth_api = importlib.import_module("mhs.api.auth_api")


def _clear_email_environment(monkeypatch):
    for key in (
        "RESEND_API_KEY", "RESEND_FROM", "SMTP_HOST", "SMTP_PORT",
        "SMTP_USERNAME", "SMTP_PASSWORD", "SMTP_FROM", "SMTP_USE_TLS",
    ):
        monkeypatch.delenv(key, raising=False)


def test_smtp_delivery_fails_closed_when_required_settings_are_missing(monkeypatch):
    _clear_email_environment(monkeypatch)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    with pytest.raises(RuntimeError, match="not configured"):
        auth_api._send_registration_email(
            "learner@example.test", "Verify account", "Verification link"
        )


def test_smtp_delivery_requires_explicit_sender_address(monkeypatch):
    _clear_email_environment(monkeypatch)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only-password")
    monkeypatch.setenv("SMTP_PORT", "587")

    with pytest.raises(RuntimeError, match="not configured"):
        auth_api._send_registration_email(
            "learner@example.test", "Verify account", "Verification link"
        )


@pytest.mark.parametrize("port", ["invalid", "0", "65536", "-1"])
def test_smtp_delivery_rejects_invalid_ports_before_connecting(monkeypatch, port):
    _clear_email_environment(monkeypatch)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only-password")
    monkeypatch.setenv("SMTP_FROM", "Mengo Hub <noreply@example.test>")
    monkeypatch.setenv("SMTP_PORT", port)

    with pytest.raises(RuntimeError, match="SMTP port"):
        auth_api._send_registration_email(
            "learner@example.test", "Verify account", "Verification link"
        )


def test_smtp_delivery_rejects_unrecognised_tls_setting(monkeypatch):
    _clear_email_environment(monkeypatch)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only-password")
    monkeypatch.setenv("SMTP_FROM", "Mengo Hub <noreply@example.test>")
    monkeypatch.setenv("SMTP_USE_TLS", "sometimes")

    with pytest.raises(RuntimeError, match="SMTP_USE_TLS"):
        auth_api._send_registration_email(
            "learner@example.test", "Verify account", "Verification link"
        )


def test_smtp_delivery_uses_validated_port_and_starttls(monkeypatch):
    _clear_email_environment(monkeypatch)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only-password")
    monkeypatch.setenv("SMTP_FROM", "Mengo Hub <noreply@example.test>")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USE_TLS", "true")
    captured = {}

    class FakeSMTP:
        def __init__(self, host, port, timeout):
            captured.update(host=host, port=port, timeout=timeout)

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            captured["ehlo"] = True

        def starttls(self, context):
            captured["starttls"] = context is not None

        def login(self, username, password):
            captured["login"] = (username, password)

        def send_message(self, message):
            captured["message"] = message

    monkeypatch.setattr(auth_api.smtplib, "SMTP", FakeSMTP)
    auth_api._send_registration_email(
        "learner@example.test", "Verify account", "Verification link"
    )

    assert captured["host"] == "smtp.example.test"
    assert captured["port"] == 587
    assert captured["timeout"] == 15
    assert captured["starttls"] is True
    assert captured["login"] == ("mailer", "test-only-password")
    assert captured["message"]["To"] == "learner@example.test"
