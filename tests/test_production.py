"""
Production checks for MHS.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Fast regression tests for the behaviour that matters most:
         sign-in, authorisation, CSRF, error handling and the endpoints that
         used to fail with a 500.

Run:
    venv/Scripts/python.exe -m pytest tests -q
"""

from __future__ import annotations

import os
import sys
import uuid
from datetime import datetime
from pathlib import Path

# Tests sign in repeatedly; keep the login rate limiter out of the way so the
# suite measures behaviour rather than the limiter (which has its own test).
os.environ["LOGIN_RATE_LIMIT"] = "2000"
# The nightly close is a real school rule, but a test suite must give the same
# result at 09:00 and at 23:30. Switch it off for the tests only.
os.environ["CURFEW_ENABLED"] = "0"

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from mhs import create_app  # noqa: E402
from mhs import db  # noqa: E402
from mhs.services import wellbeing  # noqa: E402
from mhs.config import get_config  # noqa: E402
from mhs.security import hash_password  # noqa: E402


@pytest.fixture(scope="session")
def app():
    application = create_app()
    application.config.update(TESTING=True)
    return application


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture(scope="session")
def admin_session(app):
    """Sign in once as the administrator and return session headers."""
    client = app.test_client()
    response = client.post(
        "/api/login",
        json={"username": get_config().ADMIN_USERNAME,
              "password": get_config().ADMIN_PASSWORD},
    )
    assert response.status_code == 200, response.get_data(as_text=True)
    payload = response.get_json()
    headers = {
        "X-Session-Token": payload["session"]["session_token"],
        "X-CSRF-Token": payload["session"]["csrf_token"],
    }
    # One acceptance for the whole suite: the gate has its own test below.
    client.post("/api/terms/accept", headers=headers, json={"agree": True})
    return headers


@pytest.fixture(scope="session")
def student_account():
    """A temporary normal student used to prove role isolation."""
    account_id = "TST" + uuid.uuid4().hex[:6].upper()
    username = "test.student." + uuid.uuid4().hex[:6]
    db.execute(
        """
        INSERT INTO students (id, username, password, fullname, email, stream,
                              class, role, is_admin, payment_status,
                              must_reset_password, login_attempts)
        VALUES (%s, %s, %s, %s, %s, 'S1', 'S1A', 'Normal student', 0, 'paid', 0, 0)
        """,
        (account_id, username, hash_password("Student#2026pass"), "Test Student",
         f"{username}@example.com"),
    )
    yield {"id": account_id, "username": username, "password": "Student#2026pass"}
    db.execute("DELETE FROM user_sessions WHERE user_id = %s", (account_id,))
    db.execute("DELETE FROM terms_acceptances WHERE user_id = %s", (account_id,))
    db.execute("DELETE FROM user_onboarding WHERE user_id = %s", (account_id,))
    db.execute("DELETE FROM students WHERE id = %s", (account_id,))


# ---------------------------------------------------------------------------
# public surface
# ---------------------------------------------------------------------------
def test_landing_page_loads(client):
    response = client.get("/")
    assert response.status_code == 200
    assert b"Newton Paul" in response.data


def test_health_reports_database(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.get_json()["database"]["ok"] is True


def test_status_hides_secrets(client):
    body = client.get("/api/status").get_data(as_text=True)
    assert "SECRET_KEY" not in body
    assert "postgresql://" not in body


def test_security_headers_present(client):
    headers = client.get("/").headers
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert headers["X-Frame-Options"] == "DENY"
    assert "Content-Security-Policy" in headers


def test_error_page_is_friendly(client):
    response = client.get("/api/this-does-not-exist")
    assert response.status_code == 404
    assert response.get_json()["success"] is False


# ---------------------------------------------------------------------------
# authentication
# ---------------------------------------------------------------------------
def test_login_rejects_wrong_password(client):
    response = client.post("/api/login", json={"username": "admin", "password": "wrong"})
    assert response.status_code in (401, 423)


def test_login_rejects_missing_body(client):
    assert client.post("/api/login", json={}).status_code == 400


def test_login_rejects_sql_injection(client):
    response = client.post("/api/login",
                           json={"username": "' OR 1=1 --", "password": "x"})
    assert response.status_code in (400, 401, 429)


def test_admin_login_works(admin_session):
    assert admin_session["X-Session-Token"]


def test_me_returns_no_password(admin_session, client):
    response = client.get("/api/auth/me", headers=admin_session)
    assert response.status_code == 200
    assert '"password":' not in response.get_data(as_text=True)


def test_logout_revokes_session(app):
    client = app.test_client()
    login = client.post("/api/login", json={
        "username": get_config().ADMIN_USERNAME,
        "password": get_config().ADMIN_PASSWORD,
    }).get_json()
    headers = {
        "X-Session-Token": login["session"]["session_token"],
        "X-CSRF-Token": login["session"]["csrf_token"],
    }
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401


# ---------------------------------------------------------------------------
# authorisation
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("path", [
    "/api/students", "/api/teachers", "/api/admin/users", "/api/logs",
    "/api/dashboard", "/api/quiz/subjects", "/api/admin/overview",
])
def test_private_routes_require_auth(client, path):
    assert client.get(path).status_code == 401


def test_user_profile_is_not_public(client):
    assert client.get("/api/user/A000").status_code == 401


def test_csrf_required_for_writes(admin_session, client):
    response = client.post(
        "/api/updates",
        headers={"X-Session-Token": admin_session["X-Session-Token"]},
        json={"title": "x", "message": "y"},
    )
    assert response.status_code == 403
    assert response.get_json()["code"] == "csrf_failed"


def test_terms_gate_blocks_features_until_accepted(app):
    """A signed-in account must accept the terms before feature APIs open."""
    client = app.test_client()
    username = "terms." + uuid.uuid4().hex[:8]
    student_id = "TST" + uuid.uuid4().hex[:6].upper()
    db.execute(
        """
        INSERT INTO students (id, username, password, fullname, email, stream,
                              class, role, is_admin, payment_status,
                              must_reset_password, login_attempts)
        VALUES (%s, %s, %s, %s, %s, 'S1', 'S1A', 'Normal student', 0, 'paid', 0, 0)
        """,
        (student_id, username, hash_password("Terms#2026pass"), "Terms Tester",
         f"{username}@example.com"),
    )
    try:
        login = client.post("/api/login", json={"username": username,
                                                "password": "Terms#2026pass"}).get_json()
        headers = {
            "X-Session-Token": login["session"]["session_token"],
            "X-CSRF-Token": login["session"]["csrf_token"],
        }
        blocked = client.get("/api/study/subjects", headers=headers)
        assert blocked.status_code == 403
        assert blocked.get_json()["code"] == "terms_required"

        accepted = client.post("/api/terms/accept", headers=headers, json={"agree": True})
        assert accepted.status_code == 200
        assert client.get("/api/study/subjects", headers=headers).status_code == 200
    finally:
        db.execute("DELETE FROM user_sessions WHERE user_id = %s", (student_id,))
        db.execute("DELETE FROM terms_acceptances WHERE user_id = %s", (student_id,))
        db.execute("DELETE FROM user_onboarding WHERE user_id = %s", (student_id,))
        db.execute("DELETE FROM students WHERE id = %s", (student_id,))


def test_student_cannot_read_other_records(app, student_account):
    client = app.test_client()
    login = client.post("/api/login", json={
        "username": student_account["username"],
        "password": student_account["password"],
    }).get_json()
    headers = {
        "X-Session-Token": login["session"]["session_token"],
        "X-CSRF-Token": login["session"]["csrf_token"],
    }
    # New rule: features open after the terms are accepted once.
    client.post("/api/terms/accept", headers=headers, json={"agree": True})
    assert client.get("/api/students", headers=headers).status_code == 403
    assert client.get(f"/api/user/{student_account['id']}", headers=headers).status_code == 200
    assert client.get("/api/user/A000", headers=headers).status_code == 403
    assert client.get("/api/admin/users", headers=headers).status_code == 403


# ---------------------------------------------------------------------------
# previously broken endpoints
# ---------------------------------------------------------------------------
def test_people_endpoints_no_longer_500(admin_session, client):
    for path in ("/api/students", "/api/teachers", "/api/admin/users"):
        response = client.get(path, headers=admin_session)
        assert response.status_code == 200, path


def test_teacher_and_student_lists_are_sorted(client, admin_session):
    rows = client.get("/api/teachers", headers=admin_session).get_json()["teachers"]
    names = [row["fullname"].lower() for row in rows]
    assert names == sorted(names)


def test_unknown_payment_route_answers_json(client, admin_session):
    response = client.post("/api/pay", headers=admin_session, json={"amount": 0})
    assert response.status_code == 400
    assert response.is_json


def test_quiz_never_sends_answers(client):
    body = client.get("/api/quiz/questions?subject=Biology").get_data(as_text=True)
    assert "correct_answer" not in body


# ---------------------------------------------------------------------------
# secrets in the browser bundle
# ---------------------------------------------------------------------------
def test_validate_certificate_route_exists(admin_session, client):
    response = client.get("/api/admin/validate-certificate?user_id=A000",
                          headers=admin_session)
    assert response.status_code == 200
    body = response.get_json()
    assert body["success"] is True
    assert body["is_admin"] is True
    assert "password" not in response.get_data(as_text=True)


def test_validate_certificate_requires_admin(client):
    assert client.get("/api/admin/validate-certificate?user_id=A000").status_code == 401


def test_admin_library_and_webhooks_answer(admin_session, client):
    for path in ("/api/admin/library", "/api/admin/webhooks"):
        response = client.get(path, headers=admin_session)
        assert response.status_code == 200, path
        assert response.get_json()["success"] is True


def test_teacher_cannot_read_another_thread(app):
    """A teacher may not open a conversation between other people."""
    suffix = uuid.uuid4().hex[:6].upper()
    student_id, teacher_a, teacher_b = f"TS{suffix}", f"TA{suffix}", f"TB{suffix}"
    db.execute(
        """
        INSERT INTO students (id, username, password, fullname, email, stream, class,
                              role, is_admin, payment_status, must_reset_password)
        VALUES (%s, %s, %s, 'Thread Student', %s, 'S1', 'S1A', 'Normal student',
                0, 'paid', 0)
        """,
        (student_id, f"thread.s.{suffix}", hash_password("Student#2026pass"),
         f"thread.s.{suffix}@example.com"),
    )
    for account_id, name in ((teacher_a, "Teacher A"), (teacher_b, "Teacher B")):
        db.execute(
            """
            INSERT INTO teachers (id, username, password, fullname, email, role,
                                  is_admin, payment_status, must_reset_password)
            VALUES (%s, %s, %s, %s, %s, 'Teacher', 0, 'paid', 0)
            """,
            (account_id, f"thread.t.{account_id.lower()}",
             hash_password("Teacher#2026pass"), name, f"{account_id}@example.com"),
        )
    db.execute(
        """
        INSERT INTO messages (student_id, teacher_id, from_role, sender_id, message)
        VALUES (%s, %s, 'teacher', %s, 'A private line')
        """,
        (student_id, teacher_b, teacher_b),
    )

    client = app.test_client()
    login = client.post("/api/login", json={
        "username": f"thread.t.{teacher_a.lower()}",
        "password": "Teacher#2026pass",
    }).get_json()
    assert login["success"] is True, login
    headers = {
        "X-Session-Token": login["session"]["session_token"],
        "X-CSRF-Token": login["session"]["csrf_token"],
    }
    client.post("/api/terms/accept", headers=headers, json={"agree": True})

    path = f"/api/messages?student_id={student_id}&teacher_id={teacher_b}"
    assert client.get(path, headers=headers).status_code == 403

    # The two people in the thread can still read it.
    login_b = client.post("/api/login", json={
        "username": f"thread.t.{teacher_b.lower()}",
        "password": "Teacher#2026pass",
    }).get_json()
    headers_b = {
        "X-Session-Token": login_b["session"]["session_token"],
        "X-CSRF-Token": login_b["session"]["csrf_token"],
    }
    client.post("/api/terms/accept", headers=headers_b, json={"agree": True})
    assert client.get(path, headers=headers_b).status_code == 200

    db.execute("DELETE FROM messages WHERE student_id = %s", (student_id,))
    db.execute("DELETE FROM user_sessions WHERE user_id = ANY(%s)",
               ([student_id, teacher_a, teacher_b],))
    db.execute("DELETE FROM user_onboarding WHERE user_id = ANY(%s)",
               ([student_id, teacher_a, teacher_b],))
    db.execute("DELETE FROM students WHERE id = %s", (student_id,))
    db.execute("DELETE FROM teachers WHERE id = ANY(%s)", ([teacher_a, teacher_b],))


def test_head_teacher_cannot_create_system_admin(app, admin_session):
    """Console access alone must not create another system administrator."""
    suffix = uuid.uuid4().hex[:6].upper()
    head_id = f"TH{suffix}"
    username = f"head.{suffix.lower()}"
    db.execute(
        """
        INSERT INTO students (id, username, password, fullname, email, role, is_admin,
                              payment_status, must_reset_password)
        VALUES (%s, %s, %s, 'Head Tester', %s, 'Head Teacher', 0, 'paid', 0)
        """,
        (head_id, username, hash_password("Head#2026pass"), f"{username}@example.com"),
    )
    try:
        client = app.test_client()
        login = client.post("/api/login", json={
            "username": username, "password": "Head#2026pass",
        }).get_json()
        headers = {
            "X-Session-Token": login["session"]["session_token"],
            "X-CSRF-Token": login["session"]["csrf_token"],
        }
        client.post("/api/terms/accept", headers=headers, json={"agree": True})
        response = client.post("/api/admin/add-account", headers=headers, json={
            "type": "student",
            "id": f"TX{suffix}",
            "username": f"sneak.{suffix.lower()}",
            "fullName": "Sneaky Admin",
            "role": "System Administrator",
            "is_admin": "1",
        })
        assert response.status_code == 403
        assert response.get_json()["code"] == "forbidden"
        assert not db.query_one("SELECT id FROM students WHERE id = %s", (f"TX{suffix}",))
    finally:
        db.execute("DELETE FROM user_sessions WHERE user_id = %s", (head_id,))
        db.execute("DELETE FROM user_onboarding WHERE user_id = %s", (head_id,))
        db.execute("DELETE FROM students WHERE id = %s", (head_id,))
        db.execute("DELETE FROM students WHERE id = %s", (f"TX{suffix}",))


def test_no_static_admin_token_in_frontend():
    build = ROOT / "public"
    for path in build.rglob("*.js"):
        text = path.read_text(encoding="utf-8", errors="ignore")
        assert "MengoAdminAPIToken" not in text, f"static token found in {path}"
        assert "MengoSuperAdminToken" not in text, f"static token found in {path}"


# ---------------------------------------------------------------------------
# nightly close
# ---------------------------------------------------------------------------
NIGHT = datetime(2026, 12, 14, 23, 30)


@pytest.fixture()
def night_close(monkeypatch):
    """Put the school clock at 23:30 and switch the night close back on."""
    monkeypatch.setenv("CURFEW_ENABLED", "1")
    monkeypatch.setattr(
        wellbeing, "_clock", lambda now=None: NIGHT if now is None else now
    )
    return NIGHT


def _sign_in(client, username, password):
    response = client.post("/api/login", json={"username": username,
                                               "password": password})
    assert response.status_code == 200, response.get_data(as_text=True)
    payload = response.get_json()
    return {
        "X-Session-Token": payload["session"]["session_token"],
        "X-CSRF-Token": payload["session"]["csrf_token"],
    }


def test_wellbeing_status_closes_the_portal_at_2330(monkeypatch):
    monkeypatch.setenv("CURFEW_ENABLED", "1")
    closed = wellbeing.status(NIGHT)
    assert closed["phase"] == "closed"
    assert "5:30 AM" in closed["message"]
    assert closed["reopen_at"].endswith("05:30:00")
    assert wellbeing.status(datetime(2026, 12, 14, 23, 0))["phase"] == "wind_down"
    assert wellbeing.status(datetime(2026, 12, 14, 12, 0))["phase"] == "open"
    assert wellbeing.status(datetime(2026, 12, 14, 4, 0))["phase"] == "closed"
    monkeypatch.setenv("CURFEW_ENABLED", "0")
    assert wellbeing.status(NIGHT)["phase"] == "open"


def test_nightly_close_returns_423_for_feature_apis(app, student_account, night_close):
    client = app.test_client()
    headers = _sign_in(client, student_account["username"],
                       student_account["password"])
    client.post("/api/terms/accept", headers=headers, json={"agree": True})

    for path in ("/api/dashboard", "/api/study/subjects", "/api/messages"):
        response = client.get(path, headers=headers)
        assert response.status_code == 423, path
        body = response.get_json()
        assert body["code"] == "curfew", path
        assert body["reopen_at"], path


def test_nightly_close_returns_423_for_anonymous_requests(app, night_close):
    response = app.test_client().get("/api/study/subjects")
    assert response.status_code == 423
    assert response.get_json()["code"] == "curfew"


def test_sign_in_and_onboarding_stay_open_at_night(app, student_account, night_close):
    client = app.test_client()
    # Sign-in itself must work, so a learner can finish setting up an account.
    headers = _sign_in(client, student_account["username"],
                       student_account["password"])

    assert client.get("/api/auth/onboarding", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    assert client.get("/api/wellbeing", headers=headers).status_code == 200
    # The terms gate still answers, so the first-login flow can finish.
    assert client.get("/api/terms", headers=headers).status_code == 200
    assert client.post("/api/terms/accept", headers=headers,
                       json={"agree": True}).status_code == 200


def test_administrator_keeps_access_at_night(app, admin_session, night_close):
    assert app.test_client().get("/api/dashboard",
                                 headers=admin_session).status_code == 200


# ---------------------------------------------------------------------------
# role dashboards
# ---------------------------------------------------------------------------
def test_every_role_dashboard_uses_a_known_card():
    from mhs.api.dashboard_api import IMPLEMENTED_CARDS
    from mhs.roles import ROLES

    for key, definition in ROLES.items():
        assert definition["cards"], f"{key} has no dashboard panels"
        assert definition["permissions"], f"{key} has no permissions"
        unknown = set(definition["cards"]) - IMPLEMENTED_CARDS
        assert not unknown, f"{key} asks for unbuilt cards: {sorted(unknown)}"


def test_role_dashboards_are_not_copies_of_each_other():
    from mhs.roles import ROLES

    seen: dict[tuple, str] = {}
    for key, definition in ROLES.items():
        signature = tuple(definition["cards"])
        assert signature not in seen, (
            f"{key} repeats the dashboard of {seen[signature]}"
        )
        seen[signature] = key


def test_every_dashboard_card_builds_for_every_role(app):
    """No role may crash the dashboard builder."""
    from mhs.api.dashboard_api import _build_cards
    from mhs.roles import ROLES

    base = {"id": "A000", "username": "admin", "class": "All"}
    for key, definition in ROLES.items():
        cards = _build_cards(definition["cards"], {**base, "role": key})
        assert len(cards) == len(definition["cards"]), key
        for card in cards:
            assert card["key"] and card["title"], key


def test_admin_role_list_covers_the_school(admin_session, client):
    body = client.get("/api/admin/roles", headers=admin_session).get_json()
    assert body["success"] is True
    keys = {role["key"] for role in body["roles"]}
    for key in ("headteacher", "deputy_academics", "exams_officer", "senior_woman",
                "cashier", "parent", "board_member", "pta_chair", "librarian",
                "storekeeper", "music_coordinator", "year_head"):
        assert key in keys, key
    assert len(keys) >= 40


def test_cashier_cannot_view_or_approve_spending():
    from mhs.roles import can

    assert can("cashier", "finance.collect") is True
    assert can("cashier", "finance.view") is False
    assert can("cashier", "reports.approve") is False
    assert can("parent", "students.view") is False
    assert can("board_member", "students.view") is False
    assert can("pta_member", "students.view") is False


def test_every_role_alias_points_at_a_real_role():
    """A typo in the alias table would silently downgrade a staff account."""
    from mhs.roles import _ALIASES, ROLES

    broken = {alias: key for alias, key in _ALIASES.items() if key not in ROLES}
    assert not broken, f"aliases point at unknown roles: {broken}"
    # Every role a stored title can normalize to must be usable.
    for key in ROLES:
        assert key == key.lower() and " " not in key, key


def test_nurse_and_unknown_roles_are_safe():
    from mhs.roles import can, cards_for, normalize_role

    assert normalize_role("Nurse") == "nurse"
    assert can("nurse", "health.view") is True
    assert cards_for("nurse")
    # An unknown role is never upgraded.
    assert normalize_role("Wizard of the West") == "student"
    assert can("Wizard of the West", "admin.access") is False


def test_only_system_administrator_changes_system_settings():
    from mhs.roles import can

    assert can("headteacher", "admin.access") is True
    assert can("headteacher", "system.configure") is False
    for role in ("deputy_headteacher", "hr_officer", "cashier"):
        assert can(role, "system.configure") is False, role
    assert can("system_admin", "system.configure") is True


def test_compressed_answer_declares_vary(client):
    response = client.get("/", headers={"Accept-Encoding": "gzip"})
    assert "accept-encoding" in response.headers.get("Vary", "").lower()


def test_guardian_link_column_exists():
    row = db.query_one(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_name = 'students' AND column_name = 'guardian_username'"
    )
    assert row, "run the app once so migrations apply"


def test_parent_dashboard_shows_only_linked_children(app):
    """A parent account must never see another family's learner."""
    suffix = uuid.uuid4().hex[:6].upper()
    parent_id, own_child, other_child = f"TP{suffix}", f"TC{suffix}A", f"TC{suffix}B"
    username = f"parent.{suffix.lower()}"
    db.execute(
        """
        INSERT INTO students (id, username, password, fullname, email, stream, class,
                              role, is_admin, payment_status, must_reset_password,
                              guardian_username)
        VALUES (%s, %s, %s, 'Linked Child', %s, 'S1', 'S1A', 'Normal student',
                0, 'paid', 0, %s)
        """,
        (own_child, f"child.own.{suffix.lower()}", hash_password("Child#2026pass"),
         f"{own_child}@example.com", username),
    )
    db.execute(
        """
        INSERT INTO students (id, username, password, fullname, email, stream, class,
                              role, is_admin, payment_status, must_reset_password,
                              guardian_username)
        VALUES (%s, %s, %s, 'Other Family Child', %s, 'S1', 'S1A', 'Normal student',
                0, 'paid', 0, %s)
        """,
        (other_child, f"child.other.{suffix.lower()}", hash_password("Child#2026pass"),
         f"{other_child}@example.com", f"stranger.{suffix.lower()}"),
    )
    db.execute(
        """
        INSERT INTO teachers (id, username, password, fullname, email, role,
                              is_admin, payment_status, must_reset_password)
        VALUES (%s, %s, %s, 'Test Parent', %s, 'Parent', 0, 'paid', 0)
        """,
        (parent_id, username, hash_password("Parent#2026pass"),
         f"{username}@example.com"),
    )
    try:
        client = app.test_client()
        headers = _sign_in(client, username, "Parent#2026pass")
        client.post("/api/terms/accept", headers=headers, json={"agree": True})
        response = client.get("/api/dashboard", headers=headers)
        assert response.status_code == 200, response.get_data(as_text=True)
        body = response.get_data(as_text=True)
        cards = response.get_json()["cards"]
        assert "my_children" in [card["key"] for card in cards]
        assert "Linked Child" in body
        assert "Other Family Child" not in body
        # A parent account must not appear in the staff directory.
        staff = client.get("/api/teachers", headers=headers).get_data(as_text=True)
        assert "Test Parent" not in staff
        # The parent holds no record-level permission.
        assert client.get("/api/students", headers=headers).status_code == 403
    finally:
        db.execute("DELETE FROM user_sessions WHERE user_id = ANY(%s)",
                   ([parent_id, own_child, other_child],))
        db.execute("DELETE FROM user_onboarding WHERE user_id = ANY(%s)",
                   ([parent_id, own_child, other_child],))
        db.execute("DELETE FROM students WHERE id = ANY(%s)",
                   ([own_child, other_child],))
        db.execute("DELETE FROM teachers WHERE id = %s", (parent_id,))


def test_friendly_page_routes_serve_the_expected_pages(client):
    """Vercel must resolve the friendly URLs to the same page assets as local Flask."""
    login = client.get("/login")
    signin = client.get("/signin")
    simulations = client.get("/simulations")
    dashboard = client.get("/dashboard")

    assert login.status_code == 200
    assert b"Sign in | Mengo Hub School" in login.data
    assert signin.status_code == 200
    assert b"Sign in | Mengo Hub School" in signin.data
    assert simulations.status_code == 302
    assert simulations.headers["Location"].startswith("/login")
    assert dashboard.status_code == 302
    assert dashboard.headers["Location"].startswith("/login")


def test_public_static_page_assets_are_served(client):
    response = client.get("/login.html")
    assert response.status_code == 200
    assert b"Sign in | Mengo Hub School" in response.data


def test_vercel_entrypoint_is_explicit_and_points_to_wsgi_app():
    import tomllib

    config = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    assert config["tool"]["vercel"]["entrypoint"] == "wsgi:app"


def test_friendly_page_routes_are_registered_by_flask(client):
    """Friendly URLs must remain app routes, not only static-file aliases."""
    rules = {rule.rule for rule in client.application.url_map.iter_rules()}
    assert {"/login", "/signin", "/dashboard", "/simulations", "/subjects"} <= rules
