"""
Sessions, login, onboarding and authorisation helpers.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Everything that decides "who is making this request, and may they?".

Sessions live in the database (table user_sessions). The browser holds a
random token. That gives us three things the old client-side cookie could not:
  1. real revocation (logout or "sign out everywhere" kills the row),
  2. per-tab sessions - each tab keeps its own token in sessionStorage and
     sends it as X-Session-Token, so logging in on one tab never disturbs
     another tab's session,
  3. no password or role information in anything the browser can edit.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import g, jsonify, request

from . import db
from .config import get_config
from .logging_setup import get_logger
from .roles import can as role_can
from .roles import normalize_role, role_title
from .security import (
    client_ip,
    hash_password,
    hash_token,
    new_token,
    verify_password,
)

log = get_logger("mhs.auth")


# ---------------------------------------------------------------------------
# Bootstrap administrator
# ---------------------------------------------------------------------------
def bootstrap_admin() -> None:
    """
    Make sure the single super administrator exists and can log in.

    Credentials come from .env (ADMIN_USERNAME / ADMIN_PASSWORD). If the row
    exists but the password no longer matches, it is re-hashed. This replaces
    the old hard-coded override that let 'Newton' bypass the database.
    """
    cfg = get_config()
    existing = db.query_one(
        "SELECT id, username, password FROM students WHERE id = %s", (cfg.ADMIN_ID,)
    )

    if existing:
        ok, _ = verify_password(cfg.ADMIN_PASSWORD, existing["password"])
        if not ok or existing["username"] != cfg.ADMIN_USERNAME:
            db.execute(
                """
                UPDATE students
                   SET username = %s, password = %s, role = %s, is_admin = 1,
                       payment_status = 'paid', must_reset_password = 0,
                       login_attempts = 0, lockout_until = NULL
                 WHERE id = %s
                """,
                (cfg.ADMIN_USERNAME, hash_password(cfg.ADMIN_PASSWORD),
                 "System Administrator", cfg.ADMIN_ID),
            )
            log.info("Administrator account synchronised from .env (id=%s)", cfg.ADMIN_ID)
        else:
            # Keep the flags correct even when the password already matches,
            # so the bootstrap account never shows the new-user checklist.
            db.execute(
                """
                UPDATE students
                   SET role = 'System Administrator', is_admin = 1,
                       payment_status = 'paid', must_reset_password = 0
                 WHERE id = %s
                """,
                (cfg.ADMIN_ID,),
            )
        return

    db.execute(
        """
        INSERT INTO students
            (id, username, password, fullname, email, stream, class, role,
             is_admin, payment_status, login_attempts, must_reset_password)
        VALUES (%s, %s, %s, %s, %s, 'All', 'All', %s, 1, 'paid', 0, 0)
        """,
        (
            cfg.ADMIN_ID,
            cfg.ADMIN_USERNAME,
            hash_password(cfg.ADMIN_PASSWORD),
            "System Administrator",
            "admin@mengohub.local",
            "System Administrator",
        ),
    )
    log.info("Administrator account created (id=%s)", cfg.ADMIN_ID)


# ---------------------------------------------------------------------------
# Session storage
# ---------------------------------------------------------------------------
def create_session(user_id: str, user_table: str, role: str, must_onboard: bool = False) -> dict:
    """Create a database-backed session and return its tokens."""
    cfg = get_config()
    raw_token = new_token(32)
    csrf_token = new_token(24)
    session_id = new_token(12)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=cfg.SESSION_ABSOLUTE_HOURS)

    db.execute(
        """
        INSERT INTO user_sessions
            (id, user_id, user_table, token_hash, csrf_token, role, ip,
             user_agent, expires_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            session_id,
            user_id,
            user_table,
            hash_token(raw_token),
            csrf_token,
            role,
            client_ip(request),
            (request.headers.get("User-Agent") or "")[:300],
            expires_at,
        ),
    )
    return {
        "session_id": session_id,
        "session_token": raw_token,
        "csrf_token": csrf_token,
        "expires_at": expires_at.isoformat(),
    }


def find_session(raw_token: str) -> dict | None:
    """Look up a live session by its raw token."""
    if not raw_token:
        return None
    row = db.query_one(
        """
        SELECT * FROM user_sessions
         WHERE token_hash = %s
           AND revoked_at IS NULL
           AND expires_at > now()
        """,
        (hash_token(raw_token),),
    )
    if not row:
        return None

    cfg = get_config()
    now_utc = datetime.now(timezone.utc)
    last_seen = row.get("last_seen")
    if isinstance(last_seen, datetime):
        # PostgreSQL returns timezone-aware values for TIMESTAMPTZ columns.
        if last_seen.tzinfo is None:
            last_seen = last_seen.replace(tzinfo=timezone.utc)
        idle_limit = now_utc - timedelta(minutes=cfg.SESSION_IDLE_MINUTES)
        if last_seen < idle_limit:
            revoke_session(row["token_hash"], reason="idle timeout")
            return None

    # Touch the session at most once a minute to avoid a write per request.
    if not isinstance(last_seen, datetime) or (now_utc - last_seen).total_seconds() > 60:
        db.execute("UPDATE user_sessions SET last_seen = now() WHERE id = %s", (row["id"],))
    return row


def revoke_session(token_hash: str, reason: str = "logout") -> None:
    """Mark one session as finished."""
    db.execute(
        "UPDATE user_sessions SET revoked_at = now(), revoked_reason = %s "
        "WHERE token_hash = %s AND revoked_at IS NULL",
        (reason[:80], token_hash),
    )


def revoke_user_sessions(user_id: str, keep: str | None = None) -> int:
    """Sign a user out everywhere (optionally keeping the current session)."""
    if keep:
        return db.execute(
            "UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'global logout' "
            "WHERE user_id = %s AND token_hash <> %s AND revoked_at IS NULL",
            (user_id, keep),
        )
    return db.execute(
        "UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'global logout' "
        "WHERE user_id = %s AND revoked_at IS NULL",
        (user_id,),
    )


def current_session() -> dict | None:
    """Resolve the session for this request (cached on flask.g)."""
    if "session_row" in g:
        return g.session_row

    cfg = get_config()
    raw_token = request.headers.get("X-Session-Token") or request.cookies.get(
        cfg.SESSION_COOKIE_NAME
    )
    row = find_session(raw_token) if raw_token else None
    g.session_row = row
    g.session_raw_token = raw_token
    return row


def detach_session() -> dict | None:
    """Forget the cached session (used after login/logout)."""
    g.pop("session_row", None)
    g.pop("identity", None)
    return None


# ---------------------------------------------------------------------------
# Identity
# ---------------------------------------------------------------------------
def load_user(user_id: str, user_table: str) -> dict | None:
    """Load a user row from the correct table without the password column."""
    table = "teachers" if user_table == "teachers" else "students"
    return db.query_one(
        f"""
        SELECT id, username, fullname, email, stream, class, role, photo,
               is_admin, payment_status, must_reset_password, createdat
          FROM {table}
         WHERE id = %s
        """,
        (user_id,),
    )


def current_user() -> dict | None:
    """
    The signed-in user as a plain dictionary, or None.

    The role is normalised through the registry so free-text legacy roles such
    as "Director of Studies" still get the right dashboard.
    """
    if "identity" in g:
        return g.identity

    row = current_session()
    if not row:
        g.identity = None
        return None

    user = load_user(row["user_id"], row["user_table"])
    if not user:
        g.identity = None
        return None

    role = normalize_role(user.get("role"), bool(user.get("is_admin")))
    identity = {
        "id": user["id"],
        "username": user["username"],
        "fullname": user.get("fullname") or user["username"],
        "email": user.get("email"),
        "stream": user.get("stream"),
        "class": user.get("class"),
        "photo": user.get("photo"),
        "role": role,
        "role_title": role_title(role),
        "raw_role": user.get("role"),
        "is_admin": bool(user.get("is_admin")),
        "payment_status": user.get("payment_status"),
        "must_reset_password": bool(user.get("must_reset_password")),
        "session_id": row["id"],
        "csrf_token": row["csrf_token"],
        "user_table": row["user_table"],
    }
    g.identity = identity
    return identity


# ---------------------------------------------------------------------------
# Decorators
# ---------------------------------------------------------------------------
def login_required(view):
    """Reject anonymous requests with 401 (JSON for APIs)."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        if current_user() is None:
            return jsonify({"success": False, "message": "Authentication required",
                            "code": "auth_required"}), 401
        return view(*args, **kwargs)

    return wrapper


def onboarding_complete_required(view):
    """Block feature routes until first-login setup is finished."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        user = current_user()
        if user is None:
            return jsonify({"success": False, "message": "Authentication required"}), 401
        if user["must_reset_password"]:
            return jsonify({
                "success": False,
                "message": "Finish setting up your account first",
                "code": "onboarding_required",
            }), 428
        return view(*args, **kwargs)

    return wrapper


def permission_required(permission: str):
    """Require a permission from the role registry."""

    def decorator(view):
        @wraps(view)
        @login_required
        def wrapper(*args, **kwargs):
            user = current_user()
            if not role_can(user["role"], permission):
                return jsonify({
                    "success": False,
                    "message": "You do not have permission to do that",
                    "code": "forbidden",
                }), 403
            return view(*args, **kwargs)

        return wrapper

    return decorator


def admin_required(view):
    """Require access to the administration console."""
    return permission_required("admin.access")(view)


def own_record_or(permission: str, id_arg: str = "user_id"):
    """Allow access to your own record, or to anyone's with `permission`."""

    def decorator(view):
        @wraps(view)
        @login_required
        def wrapper(*args, **kwargs):
            user = current_user()
            target = kwargs.get(id_arg) or request.view_args.get(id_arg)
            if target == user["id"] or role_can(user["role"], permission):
                return view(*args, **kwargs)
            return jsonify({"success": False, "message": "Forbidden"}), 403

        return wrapper

    return decorator


def csrf_valid() -> bool:
    """
    Validate the CSRF token for a state-changing request.

    Login and recovery are exempt because no session exists yet; they are
    protected by the same-origin check instead.
    """
    row = current_session()
    if not row:
        return True  # anonymous routes validate origin separately
    from .security import safe_equals

    sent = request.headers.get("X-CSRF-Token") or (request.get_json(silent=True) or {}).get(
        "csrf_token"
    )
    return safe_equals(sent, row["csrf_token"])


def require_csrf() -> tuple | None:
    """Return a Flask response tuple when CSRF validation fails."""
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return None
    if not csrf_valid():
        return jsonify({
            "success": False,
            "message": "Your session token expired. Refresh the page and try again.",
            "code": "csrf_failed",
        }), 403
    return None
