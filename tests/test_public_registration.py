"""Public registration and trial entitlement regression tests."""
from datetime import datetime, timedelta, timezone

from mhs.services.trials import trial_is_active, trial_days_remaining


def test_trial_is_active_until_expiry():
    now = datetime(2026, 12, 23, tzinfo=timezone.utc)
    assert trial_is_active(now + timedelta(days=14), now)
    assert not trial_is_active(now, now)


def test_trial_days_remaining_rounds_up_and_never_goes_negative():
    now = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
    assert trial_days_remaining(now + timedelta(hours=25), now) == 2
    assert trial_days_remaining(now - timedelta(days=1), now) == 0


def test_public_registration_is_student_only_and_has_guardian_gate():
    from mhs.api.auth_api import _registration_age_allowed
    assert _registration_age_allowed("2000-01-01", None, False)[0]
    assert not _registration_age_allowed("2012-01-01", None, False)[0]
    assert not _registration_age_allowed("2012-01-01", "guardian@example.com", False)[0]
    assert _registration_age_allowed("2012-01-01", "guardian@example.com", True)[0]


def test_tutor_milestone_contract_is_limited_to_known_phases_and_keys():
    from mhs.api.tutor_api import MILESTONES, PHASES
    assert PHASES == {"foundation", "practice", "mastery"}
    assert "mastery_checked" in MILESTONES
    assert "arbitrary_admin_role" not in PHASES


# Integration tests use the disposable PostgreSQL database created by MHS CI.
import re
import uuid
import pytest

from mhs import create_app, db
from mhs.security import hash_password
import importlib
auth_api_module = importlib.import_module('mhs.api.auth_api')


@pytest.fixture(scope="module")
def registration_app():
    application = create_app()
    application.config.update(TESTING=True)
    return application


@pytest.fixture
def registration_client(registration_app):
    return registration_app.test_client()


def _token_from_email(message):
    match = re.search(r"token=([A-Za-z0-9_-]+)", message)
    assert match, message
    return match.group(1)


def _cleanup_registered_user(username):
    row = db.query_one("SELECT id FROM students WHERE username=%s", (username,))
    if not row:
        return
    user_id = row["id"]
    for table, column in (
        ("user_sessions", "user_id"),
        ("terms_acceptances", "user_id"),
        ("user_onboarding", "user_id"),
        ("trial_access", "user_id"),
        ("learning_milestones", "user_id"),
    ):
        db.execute(f"DELETE FROM {table} WHERE {column}=%s", (user_id,))
    db.execute("DELETE FROM students WHERE id=%s", (user_id,))


def test_adult_registration_activates_trial_only_after_email_verification(
    registration_client, monkeypatch
):
    sent = []
    monkeypatch.setattr(auth_api_module, "_send_registration_email",
                        lambda recipient, subject, body: sent.append((recipient, subject, body)))
    email = f"adult-{uuid.uuid4().hex[:8]}@example.com"
    response = registration_client.post("/api/auth/register", json={
        "full_name": "Adult Test Learner",
        "email": email,
        "date_of_birth": "2000-01-01",
        "password": "Strong#Pass2026",
        "terms_accepted": True,
    })
    assert response.status_code == 202
    assert len(sent) == 1
    token = _token_from_email(sent[0][2])
    pending = db.query_one("SELECT username FROM pending_registrations WHERE email=%s", (email,))
    assert pending

    waiting = registration_client.post("/api/auth/verify-registration",
                                        json={"kind": "email", "token": token})
    assert waiting.status_code == 200
    assert waiting.get_json()["registered"] is True
    username = waiting.get_json()["username"]
    row = db.query_one("SELECT id FROM students WHERE username=%s", (username,))
    assert row
    trial = db.query_one("SELECT ends_at FROM trial_access WHERE user_id=%s", (row["id"],))
    assert trial and trial["ends_at"]

    login = registration_client.post("/api/login", json={
        "username": username, "password": "Strong#Pass2026"
    })
    assert login.status_code == 200
    payload = login.get_json()
    headers = {
        "X-Session-Token": payload["session"]["session_token"],
        "X-CSRF-Token": payload["session"]["csrf_token"],
    }
    assert payload["trial_active"] is True
    assert payload["trial_days_remaining"] >= 13
    accepted_terms = registration_client.post("/api/terms/accept", headers=headers, json={"agree": True})
    assert accepted_terms.status_code == 200
    db.execute("UPDATE trial_access SET ends_at=now()-interval '1 minute' WHERE user_id=%s",
               (row["id"],))
    expired = registration_client.get("/api/study/subjects")
    assert expired.status_code == 402
    assert expired.get_json()["code"] == "trial_expired"
    _cleanup_registered_user(username)


def test_minor_registration_requires_and_waits_for_guardian_approval(
    registration_client, monkeypatch
):
    sent = []
    monkeypatch.setattr(auth_api_module, "_send_registration_email",
                        lambda recipient, subject, body: sent.append((recipient, subject, body)))
    email = f"minor-{uuid.uuid4().hex[:8]}@example.com"
    guardian = f"guardian-{uuid.uuid4().hex[:8]}@example.com"
    rejected = registration_client.post("/api/auth/register", json={
        "full_name": "Minor Test Learner", "email": email,
        "date_of_birth": "2012-01-01", "password": "Strong#Pass2026",
        "terms_accepted": True,
    })
    assert rejected.status_code == 400

    accepted = registration_client.post("/api/auth/register", json={
        "full_name": "Minor Test Learner", "email": email,
        "date_of_birth": "2012-01-01", "guardian_email": guardian,
        "guardian_consent": True, "password": "Strong#Pass2026",
        "terms_accepted": True,
    })
    assert accepted.status_code == 202
    assert len(sent) == 2
    email_token = _token_from_email(sent[0][2])
    guardian_token = _token_from_email(sent[1][2])

    waiting = registration_client.post("/api/auth/verify-registration",
                                       json={"kind": "email", "token": email_token})
    assert waiting.status_code == 200
    assert waiting.get_json().get("registered") is not True
    assert db.query_one("SELECT 1 FROM students WHERE lower(email)=lower(%s)", (email,)) is None

    approved = registration_client.post("/api/auth/verify-registration",
                                        json={"kind": "guardian", "token": guardian_token})
    assert approved.status_code == 200
    assert approved.get_json()["registered"] is True
    _cleanup_registered_user(approved.get_json()["username"])


def test_registration_fails_closed_and_cleans_pending_row_when_smtp_fails(
    registration_client, monkeypatch
):
    email = f"smtp-fail-{uuid.uuid4().hex[:8]}@example.com"
    def fail_delivery(*args, **kwargs):
        raise RuntimeError("SMTP unavailable")
    monkeypatch.setattr(auth_api_module, "_send_registration_email", fail_delivery)
    response = registration_client.post("/api/auth/register", json={
        "full_name": "SMTP Failure Learner", "email": email,
        "date_of_birth": "2000-01-01", "password": "Strong#Pass2026",
        "terms_accepted": True,
    })
    assert response.status_code == 503
    assert db.query_one("SELECT 1 FROM pending_registrations WHERE email=%s", (email,)) is None


def test_tutor_milestones_are_private_to_the_signed_in_learner(registration_client):
    curriculum_module = importlib.import_module("mhs.services.curriculum")
    subject_record = None
    topic_title = None
    for candidate in curriculum_module.list_subjects():
        detail = curriculum_module.get_subject(candidate["slug"])
        if detail and detail.get("topics"):
            subject_record = candidate
            topic_title = detail["topics"][0]["title"]
            break
    assert subject_record is not None and topic_title

    subject_name = subject_record["name"]
    user_id = "TUT" + uuid.uuid4().hex[:6].upper()
    username = "tutor." + uuid.uuid4().hex[:8]
    db.execute(
        """INSERT INTO students (id,username,password,fullname,email,role,is_admin,
                                  payment_status,must_reset_password,login_attempts)
             VALUES (%s,%s,%s,%s,%s,'Normal student',0,'paid',0,0)""",
        (user_id, username, hash_password("Tutor#Pass2026"), "Tutor Test Learner",
         username + "@example.com"),
    )
    try:
        login = registration_client.post("/api/login", json={
            "username": username, "password": "Tutor#Pass2026"
        })
        assert login.status_code == 200
        login_payload = login.get_json()
        headers = {
            "X-Session-Token": login_payload["session"]["session_token"],
            "X-CSRF-Token": login_payload["session"]["csrf_token"],
        }
        accepted = registration_client.post("/api/terms/accept", headers=headers, json={"agree": True})
        assert accepted.status_code == 200

        saved = registration_client.post("/api/tutor/milestones", headers=headers, json={
            "subject": subject_name, "topic": topic_title,
            "phase": "foundation", "milestone_key": "lesson_started",
        })
        assert saved.status_code == 200
        rows = registration_client.get("/api/tutor/milestones")
        assert rows.status_code == 200
        assert rows.get_json()["milestones"][0]["topic"] == topic_title

        invalid = registration_client.post("/api/tutor/milestones", headers=headers, json={
            "subject": subject_name, "topic": topic_title,
            "phase": "administrator", "milestone_key": "lesson_started",
        })
        assert invalid.status_code == 400
    finally:
        for table in ("user_sessions", "terms_acceptances", "user_onboarding",
                      "learning_milestones", "students"):
            column = "id" if table == "students" else "user_id"
            db.execute(f"DELETE FROM {table} WHERE {column}=%s", (user_id,))
def test_tutor_teaches_only_from_server_selected_curriculum_topic(registration_client, monkeypatch):
    tutor_module = importlib.import_module("mhs.api.tutor_api")
    captured = {}
    monkeypatch.setattr(tutor_module.ai_local, "chat",
                        lambda prompt: captured.update({"prompt": prompt}) or {"ok": True, "reply": "Try this example."})
    user_id = "TUT" + uuid.uuid4().hex[:6].upper()
    username = "grounded." + uuid.uuid4().hex[:8]
    db.execute(
        """INSERT INTO students (id,username,password,fullname,email,role,is_admin,
                                  payment_status,must_reset_password,login_attempts)
             VALUES (%s,%s,%s,%s,%s,'Normal student',0,'paid',0,0)""",
        (user_id, username, hash_password("Tutor#Pass2026"), "Grounded Tutor Learner",
         username + "@example.com"),
    )
    try:
        login = registration_client.post("/api/login", json={
            "username": username, "password": "Tutor#Pass2026"
        }).get_json()
        headers = {
            "X-Session-Token": login["session"]["session_token"],
            "X-CSRF-Token": login["session"]["csrf_token"],
        }
        assert registration_client.post("/api/terms/accept", headers=headers,
                                         json={"agree": True}).status_code == 200
        detail = registration_client.get(
            "/api/study/subject/mathematics-olevel?class=S1"
        ).get_json()["subject"]
        topic = detail["topics"][0]
        response = registration_client.post("/api/tutor/teach", headers=headers, json={
            "subject_slug": detail["slug"], "class_level": "S1",
            "topic_id": topic["id"], "question": "Can you explain this idea?",
        })
        assert response.status_code == 200
        assert response.get_json()["reply"] == "Try this example."
        assert topic["summary"] in captured["prompt"]
        assert "verified_summary" not in captured["prompt"]

        invalid = registration_client.post("/api/tutor/teach", headers=headers, json={
            "subject_slug": detail["slug"], "class_level": "S1",
            "topic_id": "not-a-real-topic", "question": "Explain this.",
        })
        assert invalid.status_code == 404
    finally:
        for table in ("user_sessions", "terms_acceptances", "user_onboarding",
                      "learning_milestones", "students"):
            column = "id" if table == "students" else "user_id"
            db.execute(f"DELETE FROM {table} WHERE {column}=%s", (user_id,))


def test_registration_email_uses_resend_when_configured(monkeypatch):
    import json
    import urllib.request
    import importlib
    module = importlib.import_module('mhs.api.auth_api')

    captured = {}
    class Response:
        status = 200
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def read(self): return b'{"id":"email_test_123"}'

    def fake_urlopen(request, timeout=0):
        captured["url"] = request.full_url
        captured["authorization"] = request.get_header("Authorization")
        captured["payload"] = json.loads(request.data.decode("utf-8"))
        captured["timeout"] = timeout
        return Response()

    monkeypatch.setenv("RESEND_API_KEY", "re_test_only")
    monkeypatch.setenv("RESEND_FROM", "Mengo Hub <onboarding@example.com>")
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("SMTP_USERNAME", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)

    module._send_registration_email(
        "learner@example.com", "Verify your account", "Open the verification link."
    )

    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["authorization"] == "Bearer re_test_only"
    assert captured["payload"]["from"] == "Mengo Hub <onboarding@example.com>"
    assert captured["payload"]["to"] == ["learner@example.com"]
    assert captured["payload"]["subject"] == "Verify your account"
    assert "verification link" in captured["payload"]["text"].lower()
