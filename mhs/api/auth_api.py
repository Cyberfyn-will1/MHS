"""
Authentication and onboarding API.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Sign in, sign out, first-login setup (terms, details, new password),
         password change and account recovery.

First-login flow implemented here:
    POST /api/login                     -> returns onboarding_required
    POST /api/auth/onboarding/terms     -> optional consent
    POST /api/auth/onboarding/profile   -> optional details (birthday, goals)
    POST /api/auth/onboarding/password  -> set a strong password
    POST /api/auth/onboarding/complete  -> open the dashboard

Every response is JSON. Passwords are never echoed back and are never logged.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
import json
import os
import urllib.error
import urllib.request
import re
import secrets
import smtplib
import ssl

from flask import Blueprint, jsonify, request, make_response

from .. import db
from ..auth import (
    create_session,
    current_session,
    current_user,
    detach_session,
    login_required,
    revoke_session,
    revoke_user_sessions,
)
from ..config import get_config
from ..logging_setup import get_logger
from ..roles import group_of, normalize_role, role_title
from ..security import (
    client_ip,
    utcnow,
    clean_text,
    hash_password,
    hash_token,
    new_token,
    is_same_origin,
    is_valid_username,
    password_problems,
    suggest_password,
    verify_password,
)
from ..services import audit
from ..cache import get_cache
from ..services.trials import trial_is_active, trial_days_remaining

log = get_logger("mhs.api.auth")
auth_api = Blueprint("auth_api", __name__)

MAX_PASSWORD_LENGTH = 128

# Verifying a hash for an unknown account keeps the answer time the same as
# for a real account. Without it, a script could list valid usernames by
# timing the replies.
_DUMMY_HASH: str | None = None


def _spend_verify_time(password: str) -> None:
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = hash_password("dummy-password-for-timing-only")
    verify_password(password, _DUMMY_HASH)


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _find_account(username: str) -> tuple[dict | None, str]:
    """
    Find an account by username in students, then teachers.

    Returns (row, table). The caller must never reveal which table was used.
    """
    cfg = get_config()
    # Legacy super-admin names map onto the single administrator row.
    if username.lower() in {n.lower() for n in cfg.ADMIN_LEGACY_USERNAMES}:
        row = db.query_one("SELECT * FROM students WHERE id = %s", (cfg.ADMIN_ID,))
        if row:
            return row, "students"

    row = db.query_one(
        "SELECT * FROM students WHERE lower(username) = lower(%s) LIMIT 1", (username,)
    )
    if row:
        return row, "students"
    row = db.query_one(
        "SELECT * FROM teachers WHERE lower(username) = lower(%s) LIMIT 1", (username,)
    )
    if row:
        return row, "teachers"
    return None, ""


def _public_user(row: dict) -> dict:
    """A user shape that is safe to send to the browser (no hashes)."""
    role = normalize_role(row.get("role"), bool(row.get("is_admin")))
    return {
        "id": row["id"],
        "username": row["username"],
        "fullName": row.get("fullname") or row["username"],
        "email": row.get("email"),
        "stream": row.get("stream"),
        "class": row.get("class"),
        "photo": row.get("photo"),
        "role": role,
        "role_title": role_title(role),
        "is_admin": bool(row.get("is_admin")),
        "payment_status": row.get("payment_status"),
        "must_reset_password": bool(row.get("must_reset_password")),
    }


def _set_session_cookie(response, raw_token: str):
    """Attach the HttpOnly session cookie (per-tab token is sent as a header)."""
    cfg = get_config()
    response.set_cookie(
        cfg.SESSION_COOKIE_NAME,
        raw_token,
        max_age=cfg.SESSION_ABSOLUTE_HOURS * 3600,
        httponly=True,
        secure=cfg.COOKIE_SECURE,
        samesite="Lax",
        path="/",
    )
    return response


def _onboarding_state(user_id: str) -> dict:
    """Read (or create) the onboarding row for a user."""
    row = db.query_one("SELECT * FROM user_onboarding WHERE user_id = %s", (user_id,))
    if not row:
        db.execute(
            "INSERT INTO user_onboarding (user_id, user_table) VALUES (%s, 'students') "
            "ON CONFLICT (user_id) DO NOTHING",
            (user_id,),
        )
        row = db.query_one("SELECT * FROM user_onboarding WHERE user_id = %s", (user_id,))
    return row or {}



def _registration_age_allowed(date_of_birth: str, guardian_email: str | None,
                              guardian_consent: bool) -> tuple[bool, str]:
    """Require verified guardian approval for learners under 18."""
    try:
        born = date.fromisoformat(date_of_birth)
    except (TypeError, ValueError):
        return False, "Enter a valid date of birth."
    today = date.today()
    if born > today or born < date(1900, 1, 1):
        return False, "Enter a valid date of birth."
    age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    if age < 13:
        return False, "Online self-registration is unavailable for children under 13."
    if age < 18 and (not guardian_email or not guardian_consent):
        return False, "A parent or guardian must provide an email address and approve registration."
    return True, ""


def _send_registration_email(recipient: str, subject: str, body: str) -> None:
    """Send verification through Resend or SMTP; never log credentials or tokens."""
    resend_key = os.getenv("RESEND_API_KEY", "").strip()
    resend_sender = os.getenv("RESEND_FROM", os.getenv("SMTP_FROM", "")).strip()
    if resend_key:
        if not resend_sender:
            raise RuntimeError("Resend sender address is not configured.")
        payload = json.dumps({
            "from": resend_sender,
            "to": [recipient],
            "subject": subject,
            "text": body,
        }).encode("utf-8")
        request = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload,
            headers={
                "Authorization": f"Bearer {resend_key}",
                "Content-Type": "application/json",
                "User-Agent": "Mengo-Hub-School/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                if not 200 <= response.status < 300:
                    raise RuntimeError("Email provider rejected the message.")
        except (urllib.error.URLError, TimeoutError) as exc:
            raise RuntimeError("Email provider could not be reached.") from exc
        return

    host = os.getenv("SMTP_HOST", "").strip()
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    sender = os.getenv("SMTP_FROM", username).strip()
    if not all((host, username, password, sender)):
        raise RuntimeError("Registration email delivery is not configured.")
    try:
        port = int(os.getenv("SMTP_PORT", "587").strip())
    except (TypeError, ValueError) as exc:
        raise RuntimeError("SMTP port must be a valid integer.") from exc
    if not 1 <= port <= 65535:
        raise RuntimeError("SMTP port must be between 1 and 65535.")
    tls_value = os.getenv("SMTP_USE_TLS", "true").strip().lower()
    if tls_value not in {"1", "true", "yes", "on", "0", "false", "no", "off"}:
        raise RuntimeError("SMTP_USE_TLS must be a recognised boolean value.")
    use_tls = tls_value in {"1", "true", "yes", "on"}
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = sender
    message["To"] = recipient
    message.set_content(body)
    context = ssl.create_default_context()
    with smtplib.SMTP(host, port, timeout=15) as server:
        server.ehlo()
        if use_tls:
            server.starttls(context=context)
            server.ehlo()
        server.login(username, password)
        server.send_message(message)


@auth_api.route("/api/auth/register", methods=["POST"])
def register_student():
    """Create a pending student registration; activate only after email checks."""
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site registration blocked"}), 403
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"success": False, "message": "Invalid request"}), 400

    full_name = clean_text(data.get("full_name"), 100)
    email = clean_text(data.get("email"), 254).lower()
    password = data.get("password")
    dob = clean_text(data.get("date_of_birth"), 10)
    guardian_email = clean_text(data.get("guardian_email"), 254).lower() or None
    guardian_consent = data.get("guardian_consent") is True
    if not full_name or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        return jsonify({"success": False, "message": "Enter your name and a valid email address."}), 400
    if not isinstance(password, str) or len(password) > MAX_PASSWORD_LENGTH:
        return jsonify({"success": False, "message": "Enter a valid password."}), 400
    problems = password_problems(password, email.split("@", 1)[0], full_name)
    if problems:
        return jsonify({"success": False, "message": " ".join(problems)}), 400
    if data.get("terms_accepted") is not True:
        return jsonify({"success": False, "message": "Accept the terms to continue."}), 400
    if guardian_email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", guardian_email):
        return jsonify({"success": False, "message": "Enter a valid guardian email."}), 400
    age_ok, age_message = _registration_age_allowed(dob, guardian_email, guardian_consent)
    if not age_ok:
        return jsonify({"success": False, "message": age_message}), 400
    if guardian_email == email:
        return jsonify({"success": False, "message": "Use a different email for the parent or guardian."}), 400

    ip = client_ip(request)
    allowed, retry = get_cache().hit(f"registration:ip:{ip}", 5, 3600)
    if not allowed:
        response = jsonify({"success": False, "message": "Too many registration attempts. Try again later."})
        response.headers["Retry-After"] = str(retry)
        return response, 429

    exists = db.query_one(
        "SELECT 1 FROM students WHERE lower(email)=lower(%s) UNION ALL "
        "SELECT 1 FROM teachers WHERE lower(email)=lower(%s) LIMIT 1",
        (email, email),
    )
    if exists or db.query_one("SELECT 1 FROM pending_registrations WHERE lower(email)=lower(%s)", (email,)):
        return jsonify({"success": False, "message": "An account or pending registration already uses that email."}), 409

    try:
        base_username = re.sub(r"[^a-z0-9._-]", "", email.split("@", 1)[0].lower())[:24] or "learner"
        username = f"{base_username}{secrets.randbelow(9000) + 1000}"
        email_token = new_token(32)
        guardian_token = new_token(32) if guardian_email else None
        pending = db.execute_returning(
            """
            INSERT INTO pending_registrations
                (email, username, fullname, password_hash, date_of_birth, guardian_email,
                 email_token_hash, guardian_token_hash, expires_at)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,now()+interval '24 hours')
            RETURNING id
            """,
            (email, username, full_name, hash_password(password), dob, guardian_email,
             hash_token(email_token), hash_token(guardian_token) if guardian_token else None),
        )
        if not pending:
            raise RuntimeError("Could not create pending registration.")
        base_url = os.getenv("PUBLIC_BASE_URL", request.url_root.rstrip("/")).rstrip("/")
        verify_url = f"{base_url}/verify-registration?kind=email&token={email_token}"
        _send_registration_email(
            email, "Verify your Mengo Hub learner account",
            f"Hello {full_name},\n\nVerify your email to continue registration:\n{verify_url}\n\nThis link expires in 24 hours. If you did not request this, ignore this email."
        )
        if guardian_email and guardian_token:
            guardian_url = f"{base_url}/verify-registration?kind=guardian&token={guardian_token}"
            _send_registration_email(
                guardian_email, "Parent/guardian approval for Mengo Hub",
                f"A learner has requested an account on Mengo Hub. Review and approve by opening this link:\n{guardian_url}\n\nThis link expires in 24 hours. If you did not expect this request, ignore this email."
            )
        return jsonify({
            "success": True,
            "pending": True,
            "message": "Check your email to verify your address. A parent or guardian must also approve if required."
        }), 202
    except Exception as exc:
        if 'pending' in locals() and pending:
            db.execute("DELETE FROM pending_registrations WHERE id=%s", (pending["id"],))
        log.error("Registration delivery failed: %s", type(exc).__name__)
        return jsonify({"success": False, "message": "Registration email could not be sent. Please try again later."}), 503


@auth_api.route("/api/auth/verify-registration", methods=["POST"])
def verify_registration():
    """Consume a verification link and activate the learner after required approvals."""
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site verification blocked"}), 403
    data = request.get_json(silent=True) or {}
    token = data.get("token", "")
    kind = data.get("kind", "")
    if kind not in {"email", "guardian"} or not isinstance(token, str) or len(token) < 32:
        return jsonify({"success": False, "message": "Invalid verification link."}), 400
    column = "email_token_hash" if kind == "email" else "guardian_token_hash"
    verified_column = "email_verified_at" if kind == "email" else "guardian_verified_at"
    pending = db.query_one(
        f"SELECT * FROM pending_registrations WHERE {column}=%s AND expires_at>now()",
        (hash_token(token),),
    )
    if not pending:
        return jsonify({"success": False, "message": "This verification link is invalid or expired."}), 400
    db.execute(
        f"UPDATE pending_registrations SET {verified_column}=COALESCE({verified_column},now()) WHERE id=%s",
        (pending["id"],),
    )
    pending = db.query_one("SELECT * FROM pending_registrations WHERE id=%s", (pending["id"],))
    if not pending or not pending.get("email_verified_at"):
        return jsonify({"success": True, "verified": True, "message": "Email verified. Waiting for required approval."})
    if pending.get("guardian_email") and not pending.get("guardian_verified_at"):
        return jsonify({"success": True, "verified": True, "message": "Email verified. Waiting for parent/guardian approval."})

    user_id = "R" + secrets.token_hex(4).upper()
    with db.connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO students
                    (id, username, password, fullname, email, role, is_admin,
                     payment_status, date_of_birth, is_active, must_reset_password,
                     createdat, updatedat)
                VALUES (%s,%s,%s,%s,%s,'student',0,'unpaid',%s,true,0,now(),now())
                """,
                (user_id, pending["username"], pending["password_hash"], pending["fullname"],
                 pending["email"], pending["date_of_birth"]),
            )
            cur.execute(
                "INSERT INTO trial_access (user_id, starts_at, ends_at, status) "
                "VALUES (%s, now(), now()+interval '14 days', 'active')",
                (user_id,),
            )
            cur.execute("DELETE FROM pending_registrations WHERE id=%s", (pending["id"],))
    audit.record(user_id, pending["username"], "public_registration", "students", "14-day trial")
    return jsonify({"success": True, "verified": True, "registered": True,
                    "username": pending["username"],
                    "message": "Your account is ready. Sign in with username " + pending["username"] + "."})


# ---------------------------------------------------------------------------
# login / logout
# ---------------------------------------------------------------------------
@auth_api.route("/api/login", methods=["POST"])
@auth_api.route("/api/auth/login", methods=["POST"])
def login():
    """Authenticate with username + password."""
    cfg = get_config()
    cache = get_cache()

    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site sign-in blocked"}), 403

    ip = client_ip(request)
    fail_key = f"login:fail:ip:{ip}"
    # Only failures count. A whole computer room can sign in from one school
    # address all morning, while a guessing script is still stopped here.
    try:
        failures = int(cache.get(fail_key) or 0)
    except (TypeError, ValueError):
        failures = 0
    if failures >= cfg.LOGIN_RATE_LIMIT:
        audit.record("-", "-", "rate_limited", "system", f"login from {ip}")
        response = jsonify({
            "success": False,
            "message": "Too many failed sign-in attempts from this device. "
                       "Please wait a few minutes.",
        })
        response.headers["Retry-After"] = str(cfg.LOGIN_RATE_WINDOW)
        return response, 429

    def note_failure() -> None:
        cache.hit(fail_key, cfg.LOGIN_RATE_LIMIT, cfg.LOGIN_RATE_WINDOW)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"success": False, "message": "Invalid request body"}), 400

    username = clean_text(data.get("username"), 64)
    password = data.get("password")

    if not username or not isinstance(password, str) or not password:
        return jsonify({"success": False, "message": "Enter your username and password"}), 400
    if len(password) > MAX_PASSWORD_LENGTH:
        return jsonify({"success": False, "message": "Username or password is incorrect"}), 401

    row, table = _find_account(username)
    generic = jsonify({"success": False, "message": "Username or password is incorrect"})
    if row is None:
        _spend_verify_time(password)
        note_failure()
        audit.record("-", username[:64], "failed_login", "unknown", "no such account")
        return generic, 401

    # -- lockout ---------------------------------------------------------
    lock_until = row.get("lockout_until")
    if isinstance(lock_until, datetime) and lock_until > utcnow():
        minutes = max(1, int((lock_until - utcnow()).total_seconds() // 60) + 1)
        audit.record(row["id"], row["username"], "lockout", table)
        return jsonify({
            "success": False,
            "message": f"Account temporarily locked. Try again in about {minutes} minute(s).",
            "locked": True,
        }), 423

    valid, needs_rehash = verify_password(password, row["password"])
    if not valid:
        note_failure()
        attempts = int(row.get("login_attempts") or 0) + 1
        lock_value = None
        if attempts >= cfg.LOGIN_MAX_ATTEMPTS:
            lock_value = utcnow() + timedelta(minutes=cfg.LOCKOUT_MINUTES)
        db.execute(
            f"UPDATE {table} SET login_attempts = %s, lockout_until = %s WHERE id = %s",
            (attempts, lock_value, row["id"]),
        )
        audit.record(row["id"], row["username"], "failed_login", table,
                     f"attempt {attempts}")
        await_min = cfg.LOCKOUT_MINUTES
        message = "Username or password is incorrect"
        if lock_value:
            message = f"Too many attempts. Account locked for {await_min} minutes."
            audit.record(row["id"], row["username"], "lockout", table)
        return jsonify({"success": False, "message": message}), 401

    # -- success ---------------------------------------------------------
    if needs_rehash:
        db.execute(f"UPDATE {table} SET password = %s WHERE id = %s",
                   (hash_password(password), row["id"]))
        log.info("Upgraded password hash for %s", row["id"])

    db.execute(
        f"UPDATE {table} SET login_attempts = 0, lockout_until = NULL WHERE id = %s",
        (row["id"],),
    )

    cache.delete(fail_key)
    role = normalize_role(row.get("role"), bool(row.get("is_admin")))
    must_onboard = bool(row.get("must_reset_password"))
    tokens = create_session(row["id"], table, role, must_onboard)
    audit.record(row["id"], row["username"], "login", table, f"role={role}")

    from ..roles import group_of
    from ..services import terms as terms_service

    payload = {
        "success": True,
        "message": f"Signed in as {row['username']}",
        "user": _public_user(row),
        "role": role,
        "role_title": role_title(role),
        "group": group_of(role),
        "is_admin": bool(row.get("is_admin")),
        "onboarding_required": must_onboard,
        "terms_required": not must_onboard and not terms_service.has_accepted({"id": row["id"]}),
        "session": tokens,
    }

    trial = db.query_one(
        "SELECT ends_at FROM trial_access WHERE user_id=%s AND status='active'",
        (row["id"],),
    ) if not row.get("is_admin") else None
    if trial and trial_is_active(trial.get("ends_at")):
        payload["trial_active"] = True
        payload["trial_days_remaining"] = trial_days_remaining(trial.get("ends_at"))
    elif row.get("payment_status") != "paid" and not row.get("is_admin"):
        payload["payment_required"] = True

    response = make_response(jsonify(payload), 200)
    return _set_session_cookie(response, tokens["session_token"])


@auth_api.route("/api/auth/logout", methods=["POST"])
@auth_api.route("/api/logout", methods=["POST"])
def logout():
    """End the current session only (other tabs stay signed in)."""
    row = current_session()
    if row:
        revoke_session(row["token_hash"], "logout")
        audit.record(row["user_id"], "-", "logout", row["user_table"])
    detach_session()

    cfg = get_config()
    response = make_response(jsonify({"success": True, "message": "Signed out"}), 200)
    response.delete_cookie(cfg.SESSION_COOKIE_NAME, path="/")
    return response


@auth_api.route("/api/auth/logout-all", methods=["POST"])
@login_required
def logout_all():
    """End every session for this account."""
    user = current_user()
    count = revoke_user_sessions(user["id"])
    audit.record(user["id"], user["username"], "logout_all", user["user_table"],
                 f"{count} session(s)")
    cfg = get_config()
    response = make_response(
        jsonify({"success": True, "message": f"Signed out of {count + 1} device(s)"}), 200
    )
    response.delete_cookie(cfg.SESSION_COOKIE_NAME, path="/")
    return response


@auth_api.route("/api/auth/me", methods=["GET"])
def me():
    """Who am I? Returns 401 when anonymous so the client can redirect."""
    user = current_user()
    if not user:
        return jsonify({"success": False, "authenticated": False,
                        "message": "Not signed in"}), 401
    payload = dict(user)
    payload.pop("csrf_token", None)
    payload["group"] = group_of(payload.get("role") or "student")
    session_row = current_session()
    return jsonify({
        "success": True,
        "authenticated": True,
        "user": payload,
        "csrf_token": session_row["csrf_token"] if session_row else None,
    })


@auth_api.route("/api/auth/roles", methods=["GET"])
def list_roles():
    """
    Public role list for the sign-in page.

    Only titles are exposed - no permissions, no account names.
    """
    from ..roles import all_roles

    return jsonify({
        "success": True,
        "roles": [{"key": r["key"], "title": r["title"]} for r in all_roles()],
    })


# ---------------------------------------------------------------------------
# onboarding
# ---------------------------------------------------------------------------
@auth_api.route("/api/auth/onboarding", methods=["GET"])
@login_required
def onboarding_status():
    """Current first-login progress for the signed-in user."""
    user = current_user()
    state = _onboarding_state(user["id"])
    return jsonify({
        "success": True,
        "must_reset_password": user["must_reset_password"],
        "terms_accepted": bool(state.get("terms_accepted_at")),
        "profile_completed": bool(state.get("profile_completed_at")),
        "completed": bool(state.get("completed_at")),
        "suggestions": suggest_password(user["fullname"]),
    })


@auth_api.route("/api/auth/onboarding/terms", methods=["POST"])
@login_required
def onboarding_terms():
    """Record acceptance of the acceptable-use terms (optional step)."""
    user = current_user()
    data = request.get_json(silent=True) or {}
    accepted = bool(data.get("accepted"))
    if not accepted:
        return jsonify({"success": True, "message": "Terms left for later",
                        "terms_accepted": False})
    db.execute(
        """
        INSERT INTO user_onboarding (user_id, user_table, terms_accepted_at)
        VALUES (%s, %s, now())
        ON CONFLICT (user_id) DO UPDATE SET terms_accepted_at = now(), updated_at = now()
        """,
        (user["id"], user["user_table"]),
    )
    audit.record(user["id"], user["username"], "terms_accepted", user["user_table"])
    return jsonify({"success": True, "terms_accepted": True})


@auth_api.route("/api/auth/onboarding/profile", methods=["POST"])
@login_required
def onboarding_profile():
    """Save optional personal details gathered on first login."""
    user = current_user()
    data = request.get_json(silent=True) or {}
    date_of_birth = clean_text(data.get("date_of_birth"), 10) or None
    ambitions = clean_text(data.get("ambitions"), 300) or None
    hobbies = clean_text(data.get("hobbies"), 300) or None
    table = "teachers" if user["user_table"] == "teachers" else "students"

    if date_of_birth and not _valid_date(date_of_birth):
        return jsonify({"success": False, "message": "Date of birth must be YYYY-MM-DD"}), 400

    db.execute(
        f"""
        UPDATE {table}
           SET ambitions = COALESCE(%s, ambitions),
               hobbies = COALESCE(%s, hobbies),
               date_of_birth = COALESCE(%s, date_of_birth),
               updatedat = now()
         WHERE id = %s
        """,
        (ambitions, hobbies, date_of_birth, user["id"]),
    )
    db.execute(
        """
        INSERT INTO user_onboarding (user_id, user_table, profile_completed_at)
        VALUES (%s, %s, now())
        ON CONFLICT (user_id) DO UPDATE SET profile_completed_at = now(), updated_at = now()
        """,
        (user["id"], user["user_table"]),
    )
    return jsonify({"success": True, "message": "Details saved"})


@auth_api.route("/api/auth/onboarding/password", methods=["POST"])
@login_required
def onboarding_password():
    """
    Set a new password on first login.

    The temporary password is archived in password_history so support can
    verify a recovery request later ("original issued password").
    """
    user = current_user()
    data = request.get_json(silent=True) or {}
    new_password = data.get("new_password")
    current = data.get("current_password")

    if not isinstance(new_password, str):
        return jsonify({"success": False, "message": "Enter a new password"}), 400
    if len(new_password) > MAX_PASSWORD_LENGTH:
        return jsonify({"success": False, "message": "Password is too long"}), 400

    row = db.query_one(
        f"SELECT password, must_reset_password FROM {user['user_table']} WHERE id = %s",
        (user["id"],),
    )
    if not row:
        return jsonify({"success": False, "message": "Account not found"}), 404

    # Normal changes require the current password; first-login does not,
    # because the user has just authenticated with it in this request.
    if not row.get("must_reset_password"):
        if not isinstance(current, str) or not verify_password(current, row["password"])[0]:
            return jsonify({"success": False, "message": "Current password is incorrect"}), 403

    problems = password_problems(new_password, user["username"], user["fullname"])
    if problems:
        return jsonify({"success": False, "message": " ".join(problems),
                        "problems": problems}), 400

    ok, _ = verify_password(new_password, row["password"])
    if ok:
        return jsonify({"success": False,
                        "message": "Choose a password you have not used before"}), 400

    # Archive the password being replaced.
    db.execute(
        "INSERT INTO password_history (user_id, password_hash, reason) "
        "VALUES (%s, %s, %s)",
        (user["id"], row["password"], "issued" if row.get("must_reset_password") else "previous"),
    )

    db.execute(
        f"UPDATE {user['user_table']} SET password = %s, must_reset_password = 0, "
        "updatedat = now() WHERE id = %s",
        (hash_password(new_password), user["id"]),
    )
    # Every other session must re-authenticate with the new password.
    current = current_session()
    revoke_user_sessions(user["id"], keep=current["token_hash"] if current else None)
    audit.record(user["id"], user["username"], "password_changed", user["user_table"])
    return jsonify({"success": True, "message": "Password updated"})


@auth_api.route("/api/auth/onboarding/complete", methods=["POST"])
@login_required
def onboarding_complete():
    """Mark first-login setup as finished."""
    user = current_user()
    if user["must_reset_password"]:
        return jsonify({
            "success": False,
            "message": "Choose a new password before continuing",
            "code": "password_required",
        }), 428
    db.execute(
        """
        INSERT INTO user_onboarding (user_id, user_table, completed_at)
        VALUES (%s, %s, now())
        ON CONFLICT (user_id) DO UPDATE SET completed_at = now(), updated_at = now()
        """,
        (user["id"], user["user_table"]),
    )
    return jsonify({"success": True, "message": "Setup complete",
                    "redirect": "/dashboard"})


# ---------------------------------------------------------------------------
# recovery
# ---------------------------------------------------------------------------
@auth_api.route("/api/auth/recover", methods=["POST"])
@auth_api.route("/api/recover", methods=["POST"])
def recover():
    """
    Reset a forgotten password using the original issued password.

    The school hands every new account a temporary password. When the user
    changes it, that temporary hash is archived with reason='issued'. If they
    later forget the new one, the old slip still proves identity.

    Staff can also reset any account from the admin console. Email codes are
    only sent when SMTP is configured.
    """
    cfg = get_config()
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    cache = get_cache()
    ip = client_ip(request)
    allowed, retry = cache.hit(f"recover:ip:{ip}", 5, 900)
    if not allowed:
        response = jsonify({"success": False,
                            "message": "Too many recovery attempts. Try later."})
        response.headers["Retry-After"] = str(retry)
        return response, 429

    data = request.get_json(silent=True) or {}
    username = clean_text(data.get("username"), 64)
    original = data.get("original_password")
    new_password = data.get("new_password")

    generic = jsonify({
        "success": False,
        "message": "We could not verify that recovery request.",
    })

    if not username or not isinstance(original, str) or not original:
        return generic, 400

    row, table = _find_account(username)
    if not row:
        return generic, 404

    history = db.query(
        "SELECT password_hash FROM password_history "
        "WHERE user_id = %s AND reason = 'issued' ORDER BY set_at DESC LIMIT 5",
        (row["id"],),
    )
    verified = any(verify_password(original, item["password_hash"])[0] for item in history)
    # The current password also counts as proof.
    verified = verified or verify_password(original, row["password"])[0]
    if not verified:
        audit.record(row["id"], row["username"], "recovery_failed", table)
        return generic, 403

    if not isinstance(new_password, str) or not new_password:
        # Step 1 passed: tell the client to ask for a new password.
        return jsonify({
            "success": True,
            "verified": True,
            "message": "Identity verified. Choose a new password.",
            "suggestions": suggest_password(row.get("fullname") or ""),
        })

    problems = password_problems(new_password, row["username"], row.get("fullname") or "")
    if problems:
        return jsonify({"success": False, "message": " ".join(problems),
                        "problems": problems}), 400

    db.execute(
        "INSERT INTO password_history (user_id, password_hash, reason) VALUES (%s, %s, 'previous')",
        (row["id"], row["password"]),
    )
    db.execute(
        f"UPDATE {table} SET password = %s, must_reset_password = 0, "
        "login_attempts = 0, lockout_until = NULL, updatedat = now() WHERE id = %s",
        (hash_password(new_password), row["id"]),
    )
    revoke_user_sessions(row["id"])
    audit.record(row["id"], row["username"], "password_recovered", table)
    return jsonify({"success": True, "message": "Password reset. You can sign in now."})


@auth_api.route("/api/auth/password/suggestions", methods=["POST"])
def password_suggestions():
    """Offer strong password ideas based on the person's name."""
    data = request.get_json(silent=True) or {}
    name = clean_text(data.get("fullname"), 80)
    return jsonify({"success": True, "suggestions": suggest_password(name)})


def _valid_date(value: str) -> bool:
    try:
        datetime.strptime(value, "%Y-%m-%d")
        return True
    except ValueError:
        return False
