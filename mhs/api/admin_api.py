"""
Administration console API.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Account management, payments, reports, feature flags, audit review and
         session control - all behind a signed-in session with the
         `admin.access` permission.

The old console used a token that was embedded in public/admin.js, so anyone
who opened the file could act as an administrator. There is no static token any
more: every call here is authorised by the caller's session and role.
"""

from __future__ import annotations

import base64
import io
import json
import re
import secrets
from datetime import datetime

from flask import Blueprint, jsonify, request

from .. import db
from ..auth import admin_required, current_user, revoke_user_sessions
from ..cache import get_cache
from ..config import BASE_DIR, get_config
from ..logging_setup import get_logger
from ..roles import all_roles, can, normalize_role, role_title
from ..security import (
    clean_text,
    generate_temp_password,
    hash_password,
    is_valid_username,
    password_problems,
)
from ..services import audit

log = get_logger("mhs.api.admin")
admin_api = Blueprint("admin_api", __name__)


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _paginate() -> tuple[int, int]:
    try:
        limit = min(max(int(request.args.get("limit", 500)), 1), 2000)
    except ValueError:
        limit = 500
    try:
        offset = max(int(request.args.get("offset", 0)), 0)
    except ValueError:
        offset = 0
    return limit, offset


def _student_row(row: dict) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "fullName": row.get("fullname"),
        "email": row.get("email"),
        "stream": row.get("stream"),
        "class": row.get("class"),
        "role": row.get("role"),
        "role_key": normalize_role(row.get("role"), bool(row.get("is_admin"))),
        "photo": row.get("photo"),
        "is_admin": bool(row.get("is_admin")),
        "payment_status": row.get("payment_status"),
        "is_active": row.get("is_active", True),
        "createdAt": row.get("createdat"),
        "type": "student",
    }


def _teacher_row(row: dict) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "fullName": row.get("fullname"),
        "email": row.get("email"),
        "subjects": row.get("subjects"),
        "stream": row.get("stream"),
        "class": row.get("class"),
        "role": row.get("role"),
        "role_key": normalize_role(row.get("role"), bool(row.get("is_admin"))),
        "photo": row.get("photo"),
        "is_admin": bool(row.get("is_admin")),
        "payment_status": row.get("payment_status"),
        "is_active": row.get("is_active", True),
        "createdAt": row.get("createdat"),
        "type": "teacher",
    }


def _table_for(user_type: str) -> str:
    return "teachers" if str(user_type).lower().startswith("t") else "students"


def _may_manage_admins(user: dict) -> bool:
    """Only the system administrator may create, reset or disable an admin."""
    return can(user["role"], "system.configure")


# ---------------------------------------------------------------------------
# people
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/users", methods=["GET"])
@admin_required
def list_users():
    limit, offset = _paginate()
    students = db.query(
        f"""
        SELECT id, username, fullname, email, stream, class, role, photo,
               is_admin, payment_status, is_active, createdat
          FROM students {db.order_by_name('fullname')} LIMIT %s OFFSET %s
        """,
        (limit, offset),
    )
    teachers = db.query(
        f"""
        SELECT id, username, fullname, email, subjects, stream, class, role,
               photo, is_admin, payment_status, is_active, createdat
          FROM teachers {db.order_by_name('fullname')} LIMIT %s OFFSET %s
        """,
        (limit, offset),
    )
    users = [_student_row(row) for row in students] + [_teacher_row(row) for row in teachers]
    users.sort(key=lambda item: (item.get("fullName") or item["username"] or "").lower())
    return jsonify({"success": True, "users": users, "count": len(users)})


@admin_api.route("/api/admin/students", methods=["GET"])
@admin_required
def list_students():
    limit, offset = _paginate()
    rows = db.query(
        f"""
        SELECT id, username, fullname, email, stream, class, role, photo,
               is_admin, payment_status, is_active, createdat
          FROM students {db.order_by_name('fullname')} LIMIT %s OFFSET %s
        """,
        (limit, offset),
    )
    return jsonify({"success": True, "students": [_student_row(r) for r in rows]})


@admin_api.route("/api/admin/teachers", methods=["GET"])
@admin_required
def list_teachers():
    limit, offset = _paginate()
    rows = db.query(
        f"""
        SELECT id, username, fullname, email, subjects, stream, class, role,
               photo, is_admin, payment_status, is_active, createdat
          FROM teachers {db.order_by_name('fullname')} LIMIT %s OFFSET %s
        """,
        (limit, offset),
    )
    return jsonify({"success": True, "teachers": [_teacher_row(r) for r in rows]})


@admin_api.route("/api/admin/admins", methods=["GET"])
@admin_required
def list_admins():
    rows = db.query(
        f"""
        SELECT id, username, fullname, email, role, photo, payment_status, createdat
          FROM students WHERE is_admin = 1 {db.order_by_name('fullname')}
        """
    )
    return jsonify({"success": True, "admins": [_student_row(r) for r in rows]})


@admin_api.route("/api/admin/add-account", methods=["POST"])
@admin_required
def add_account():
    """Create a student or staff account and return its one-time password."""
    data = request.get_json(silent=True) or {}
    user_type = _table_for(data.get("type", "student"))
    user_id = clean_text(data.get("id"), 40).upper()
    username = clean_text(data.get("username"), 32)
    fullname = clean_text(data.get("fullName") or data.get("fullname"), 120)
    email = clean_text(data.get("email"), 160) or None
    role_raw = clean_text(data.get("role"), 80)
    role_key = normalize_role(role_raw or ("teacher" if user_type == "teachers" else "student"))
    stream = clean_text(data.get("stream"), 40)
    klass = clean_text(data.get("class"), 40)
    guardian = clean_text(data.get("guardian_username"), 32)
    if guardian and not is_valid_username(guardian):
        return jsonify({
            "success": False,
            "message": "The guardian username is not valid",
        }), 400
    is_admin = 1 if str(data.get("is_admin", "0")).lower() in {"1", "true", "yes"} else 0
    payment_status = clean_text(data.get("payment_status"), 20) or "unpaid"

    # A head teacher with console access must not be able to create a system
    # administrator. Only an existing system administrator may do that.
    if (is_admin or role_key == "system_admin") and not _may_manage_admins(current_user()):
        return jsonify({
            "success": False,
            "message": "Only the system administrator can create an admin account",
            "code": "forbidden",
        }), 403

    if not user_id or not username or not fullname:
        return jsonify({"success": False, "message": "ID, username and full name are required"}), 400
    if not is_valid_username(username):
        return jsonify({"success": False, "message": "Username must be 3-32 letters, numbers, dot, underscore or hyphen"}), 400
    if db.query_one("SELECT id FROM students WHERE id = %s", (user_id,)) or db.query_one(
        "SELECT id FROM teachers WHERE id = %s", (user_id,)
    ):
        return jsonify({"success": False, "message": f"ID {user_id} is already in use"}), 409
    if db.query_one("SELECT id FROM students WHERE lower(username) = lower(%s)", (username,)) or db.query_one(
        "SELECT id FROM teachers WHERE lower(username) = lower(%s)", (username,)
    ):
        return jsonify({"success": False, "message": "That username is already taken"}), 409

    password = data.get("password") or ""
    generated = False
    if not password:
        password = generate_temp_password()
        generated = True
    else:
        problems = password_problems(password, username, fullname)
        if problems:
            return jsonify({"success": False, "message": " ".join(problems)}), 400

    db.execute(
        f"""
        INSERT INTO {user_type}
            (id, username, password, fullname, email, stream, class, role,
             is_admin, payment_status, must_reset_password, login_attempts)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 1, 0)
        """,
        (user_id, username, hash_password(password), fullname, email, stream,
         klass, role_title(role_key) if role_raw else role_key, is_admin, payment_status),
    )
    if guardian and user_type == "students":
        # Link the new learner to a parent account, so the parent dashboard
        # shows only this child.
        db.execute(
            "UPDATE students SET guardian_username = %s WHERE id = %s",
            (guardian, user_id),
        )
    audit.record(current_user()["id"], current_user()["username"], "account_created",
                 "system", f"{user_type}:{user_id}")

    payload = {
        "success": True,
        "message": f"Account {username} created",
        "user": {"id": user_id, "username": username, "role": role_key, "type": user_type},
        "must_change_password": True,
    }
    if generated:
        # Shown once to the administrator so it can be handed over securely.
        payload["temporary_password"] = generated
    return jsonify(payload), 201


@admin_api.route("/api/admin/users/<user_id>/reset-password", methods=["POST"])
@admin_required
def reset_password(user_id: str):
    """Issue a fresh temporary password and sign the account out everywhere."""
    data = request.get_json(silent=True) or {}
    table = _table_for(data.get("user_type", "student"))
    row = db.query_one(
        f"SELECT id, username, is_admin FROM {table} WHERE id = %s", (user_id,)
    )
    if not row:
        return jsonify({"success": False, "message": "Account not found"}), 404
    if row.get("is_admin") and not _may_manage_admins(current_user()):
        return jsonify({
            "success": False,
            "message": "Only the system administrator can reset an admin password",
            "code": "forbidden",
        }), 403

    temp = generate_temp_password()
    db.execute(
        f"UPDATE {table} SET password = %s, must_reset_password = 1, "
        "login_attempts = 0, lockout_until = NULL, updatedat = now() WHERE id = %s",
        (hash_password(temp), user_id),
    )
    revoke_user_sessions(user_id)
    audit.record(current_user()["id"], current_user()["username"], "password_reset",
                 "system", f"{table}:{user_id}")
    return jsonify({
        "success": True,
        "message": "Temporary password issued",
        "temporary_password": temp,
        "must_change_password": True,
    })


@admin_api.route("/api/admin/users/<user_id>/status", methods=["POST"])
@admin_required
def set_account_status(user_id: str):
    """Enable or disable an account."""
    data = request.get_json(silent=True) or {}
    table = _table_for(data.get("user_type", "student"))
    active = bool(data.get("active"))
    target = db.query_one(
        f"SELECT id, is_admin FROM {table} WHERE id = %s", (user_id,)
    )
    if not target:
        return jsonify({"success": False, "message": "Account not found"}), 404
    if target.get("is_admin") and not _may_manage_admins(current_user()):
        return jsonify({
            "success": False,
            "message": "Only the system administrator can change an admin account",
            "code": "forbidden",
        }), 403
    if user_id == current_user()["id"] and not active:
        return jsonify({"success": False, "message": "You cannot disable your own account"}), 400
    updated = db.execute(
        f"UPDATE {table} SET is_active = %s, updatedat = now() WHERE id = %s",
        (active, user_id),
    )
    if not updated:
        return jsonify({"success": False, "message": "Account not found"}), 404
    if not active:
        revoke_user_sessions(user_id)
    audit.record(current_user()["id"], current_user()["username"],
                 "account_enabled" if active else "account_disabled",
                 "system", f"{table}:{user_id}")
    return jsonify({"success": True, "active": active})


@admin_api.route("/api/admin/roles", methods=["GET"])
@admin_required
def list_roles():
    return jsonify({"success": True, "roles": all_roles()})


# ---------------------------------------------------------------------------
# payments and reports
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/payments", methods=["GET"])
@admin_required
def list_payments():
    limit, offset = _paginate()
    rows = db.query(
        """
        SELECT id, student_id, amount, status, transaction_id, payment_method, created_at
          FROM payments ORDER BY created_at DESC LIMIT %s OFFSET %s
        """,
        (limit, offset),
    )
    for row in rows:
        row["user_id"] = row["student_id"]
        row["user_type"] = "student"
    return jsonify({"success": True, "payments": rows})


@admin_api.route("/api/admin/update-payment", methods=["POST"])
@admin_required
def update_payment():
    data = request.get_json(silent=True) or {}
    user_id = clean_text(data.get("user_id"), 40)
    table = _table_for(data.get("user_type", "student"))
    status = clean_text(data.get("status"), 20).lower()
    if status not in {"paid", "unpaid", "pending"}:
        return jsonify({"success": False, "message": "Status must be paid, unpaid or pending"}), 400
    updated = db.execute(
        f"UPDATE {table} SET payment_status = %s, updatedat = now() WHERE id = %s",
        (status, user_id),
    )
    if not updated:
        return jsonify({"success": False, "message": "Account not found"}), 404
    audit.record(current_user()["id"], current_user()["username"], "payment_updated",
                 "system", f"{table}:{user_id}={status}")
    return jsonify({"success": True, "message": f"Payment status set to {status}"})


@admin_api.route("/api/admin/reports", methods=["GET"])
@admin_required
def reports():
    row = db.query_one(
        """
        SELECT
          (SELECT COUNT(*) FROM students WHERE is_admin = 0)             AS student_count,
          (SELECT COUNT(*) FROM teachers)                                AS teacher_count,
          (SELECT COUNT(*) FROM students WHERE is_admin = 1)             AS admin_count,
          (SELECT COUNT(*) FROM students WHERE payment_status <> 'paid') AS unresolved_payments,
          (SELECT COUNT(*) FROM user_sessions WHERE revoked_at IS NULL
             AND expires_at > now())                                     AS active_sessions
        """
    ) or {}
    row["recent_logs"] = audit.recent(20)
    return jsonify({"success": True, "report": row})


@admin_api.route("/api/admin/suspicious", methods=["GET"])
@admin_required
def suspicious():
    feedback = db.query(
        """
        SELECT id, user_id, feedback_text AS message, rating, created_at
          FROM feedback ORDER BY created_at DESC LIMIT 20
        """
    )
    return jsonify({
        "success": True,
        "suspicious": {
            "loginAttempts": audit.failed_logins(50),
            "bruteForce": audit.brute_force_suspects(5),
            "suspiciousFeedback": feedback,
        },
    })


@admin_api.route("/api/logs", methods=["GET"])
@admin_api.route("/api/admin/audit", methods=["GET"])
@admin_required
def logs():
    try:
        limit = min(max(int(request.args.get("limit", 100)), 1), 500)
    except ValueError:
        limit = 100
    rows = audit.recent(limit)
    for row in rows:
        row["loginTime"] = row["logintime"]
        row["userId"] = row["userid"]
        row["userType"] = row["usertype"]
        row["ipAddress"] = row["ipaddress"]
    return jsonify({"success": True, "logs": rows})


# ---------------------------------------------------------------------------
# sessions
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/sessions", methods=["GET"])
@admin_required
def list_sessions():
    rows = db.query(
        """
        SELECT id, user_id, user_table, role, ip, user_agent, created_at,
               last_seen, expires_at
          FROM user_sessions
         WHERE revoked_at IS NULL AND expires_at > now()
         ORDER BY last_seen DESC LIMIT 200
        """
    )
    return jsonify({"success": True, "sessions": rows, "count": len(rows)})


@admin_api.route("/api/admin/sessions/<session_id>", methods=["DELETE"])
@admin_required
def revoke_one_session(session_id: str):
    updated = db.execute(
        "UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'admin' "
        "WHERE id = %s AND revoked_at IS NULL",
        (session_id,),
    )
    if not updated:
        return jsonify({"success": False, "message": "Session not found"}), 404
    return jsonify({"success": True, "message": "Session revoked"})


# ---------------------------------------------------------------------------
# feature flags
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/feature-toggles", methods=["GET"])
@admin_required
def get_toggles():
    rows = db.query("SELECT feature_name, is_enabled FROM feature_toggles")
    features = {row["feature_name"]: bool(row["is_enabled"]) for row in rows}
    defaults = {
        "ai_assistant": True,
        "quizzes": True,
        "payments": True,
        "messages": True,
        "audio_library": False,
        "certificates": False,
    }
    for key, value in defaults.items():
        features.setdefault(key, value)
    return jsonify({"success": True, "features": features})


@admin_api.route("/api/admin/feature-toggles", methods=["POST"])
@admin_required
def set_toggles():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict) or not data:
        return jsonify({"success": False, "message": "Send feature flags as JSON"}), 400

    user = current_user()
    # Turning a module off is a system-wide change. Console access alone is
    # not enough: a head teacher must not be able to close the fee desk.
    if not can(user["role"], "system.configure"):
        return jsonify({"success": False, "code": "forbidden",
                        "message": "Only the system administrator can change feature flags"}), 403
    for name, value in data.items():
        if name == "csrf_token":
            continue
        safe = re.sub(r"[^a-z0-9_]", "", str(name).lower())[:60]
        if not safe:
            continue
        db.execute(
            """
            INSERT INTO feature_toggles (feature_name, is_enabled, is_global, updated_by)
            VALUES (%s, %s, 1, %s)
            ON CONFLICT (feature_name)
            DO UPDATE SET is_enabled = EXCLUDED.is_enabled,
                          updated_by = EXCLUDED.updated_by,
                          updated_at = now()
            """,
            (safe, bool(value), user["id"]),
        )
        get_cache().delete(f"feature:{safe}")
    audit.record(user["id"], user["username"], "features_updated", "system",
                 ", ".join(str(k) for k in data.keys()))
    return jsonify({"success": True, "message": "Feature flags updated"})


# ---------------------------------------------------------------------------
# email configuration
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/email-config", methods=["GET", "POST"])
@admin_required
def email_config():
    if request.method == "GET":
        row = db.query_one(
            "SELECT config_value FROM system_configuration WHERE config_key = 'email'"
        )
        config = {}
        if row:
            try:
                config = json.loads(row["config_value"])
            except (ValueError, TypeError):
                config = {}
        config.pop("smtp_password", None)  # never return the secret
        return jsonify({"success": True, "config": config})

    user = current_user()
    if not can(user["role"], "system.configure"):
        return jsonify({"success": False, "code": "forbidden",
                        "message": "Only the system administrator can change email settings"}), 403

    data = request.get_json(silent=True) or {}
    config = data.get("config") or {}
    if not isinstance(config, dict):
        return jsonify({"success": False, "message": "config must be an object"}), 400
    safe_config = {
        "provider": clean_text(data.get("provider"), 40),
        "smtp_server": clean_text(config.get("smtp_server"), 160),
        "smtp_port": clean_text(config.get("smtp_port"), 6),
        "sender_email": clean_text(config.get("sender_email"), 160),
    }
    db.execute(
        """
        INSERT INTO system_configuration (config_key, config_value, config_type, description)
        VALUES ('email', %s, 'json', 'Outgoing email settings')
        ON CONFLICT (config_key)
        DO UPDATE SET config_value = EXCLUDED.config_value, updated_at = now()
        """,
        (json.dumps(safe_config),),
    )
    return jsonify({"success": True, "message": "Email settings saved"})


@admin_api.route("/api/admin/email-config/test", methods=["POST"])
@admin_required
def test_email_config():
    row = db.query_one(
        "SELECT config_value FROM system_configuration WHERE config_key = 'email'"
    )
    if not row:
        return jsonify({
            "success": False,
            "message": "No email server configured yet. Save settings first.",
        }), 200
    return jsonify({
        "success": False,
        "message": "Email delivery is not enabled on this deployment. "
                   "Add SMTP credentials in .env to turn it on.",
    }), 200


# ---------------------------------------------------------------------------
# media
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/upload-photo", methods=["POST"])
@admin_required
def upload_photo():
    data = request.get_json(silent=True) or {}
    user_type = _table_for(data.get("user_type", "student"))
    user_id = clean_text(data.get("user_id"), 40)
    file_data = data.get("fileData") or ""
    filename = clean_text(data.get("filename"), 120) or "photo.png"

    match = re.match(r"^data:image/(png|jpeg|jpg|gif|webp);base64,(.+)$", file_data, re.S)
    if not match:
        return jsonify({"success": False, "message": "Invalid image data"}), 400
    extension = "jpg" if match.group(1) in {"jpeg", "jpg"} else match.group(1)

    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except Exception:
        return jsonify({"success": False, "message": "Image could not be decoded"}), 400
    if len(raw) > 4 * 1024 * 1024:
        return jsonify({"success": False, "message": "Image must be under 4 MB"}), 413

    # Verify it really is an image before writing anything to disk.
    try:
        from PIL import Image

        with Image.open(io.BytesIO(raw)) as image:
            image.verify()
    except Exception:
        return jsonify({"success": False, "message": "That file is not a valid image"}), 400

    folder = BASE_DIR / "public" / "images" / ("teachers" if user_type == "teachers" else "students")
    folder.mkdir(parents=True, exist_ok=True)
    safe_name = f"{user_id}_{secrets.token_hex(6)}.{extension}"
    (folder / safe_name).write_bytes(raw)

    photo_path = f"images/{folder.name}/{safe_name}"
    updated = db.execute(
        f"UPDATE {user_type} SET photo = %s, updatedat = now() WHERE id = %s",
        (photo_path, user_id),
    )
    if not updated:
        (folder / safe_name).unlink(missing_ok=True)
        return jsonify({"success": False, "message": "Account not found"}), 404
    return jsonify({"success": True, "message": "Photo updated", "photo": photo_path})


# ---------------------------------------------------------------------------
# account check and library views
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/validate-certificate", methods=["GET"])
@admin_required
def validate_certificate():
    """
    Report one account's access facts for the console.

    The old console expected this route. It sends no hash and no password:
    only whether the account exists, whether it is an admin, and whether an
    access certificate is on record.
    """
    user_id = clean_text(request.args.get("user_id"), 40).upper()
    if not user_id:
        return jsonify({"success": False, "message": "Enter a user ID"}), 400

    for table, kind in (("students", "student"), ("teachers", "teacher")):
        row = db.query_one(
            f"SELECT id, username, fullname, role, is_admin, certificate, "
            f"is_active FROM {table} WHERE upper(id) = %s",
            (user_id,),
        )
        if not row:
            continue
        return jsonify({
            "success": True,
            "user_id": row["id"],
            "username": row["username"],
            "fullname": row.get("fullname"),
            "type": kind,
            "role": row.get("role"),
            "is_admin": bool(row.get("is_admin")),
            "has_certificate": bool(row.get("certificate")),
            "is_active": bool(row.get("is_active", True)),
            "message": "Admin access" if row.get("is_admin") else "No admin access",
        })
    return jsonify({"success": False, "message": "Account not found"}), 404


def _library_rows(table: str, limit: int = 50) -> tuple[list[dict], int]:
    """Read a media or workflow table without failing on old schemas."""
    allowed = {"three_d_models", "audio_files", "workflow_triggers",
               "workflow_execution_logs"}
    if table not in allowed:
        return [], 0
    try:
        rows = db.query(f"SELECT * FROM {table} LIMIT %s", (limit,))
        total = int(db.scalar(f"SELECT COUNT(*) FROM {table}") or 0)
        return rows, total
    except Exception as exc:
        log.warning("Could not read %s: %s", table, exc)
        return [], 0


@admin_api.route("/api/admin/library", methods=["GET"])
@admin_required
def library():
    """Counts and recent rows for the media and automation views."""
    models, model_count = _library_rows("three_d_models")
    audio, audio_count = _library_rows("audio_files")
    return jsonify({
        "success": True,
        "models": models,
        "model_count": model_count,
        "audio": audio,
        "audio_count": audio_count,
    })


@admin_api.route("/api/admin/webhooks", methods=["GET"])
@admin_required
def webhooks():
    """Read-only status of the stored automation triggers and their runs."""
    triggers, trigger_count = _library_rows("workflow_triggers")
    runs, run_count = _library_rows("workflow_execution_logs")
    return jsonify({
        "success": True,
        "enabled": False,
        "message": "No automation service is connected. These are stored trigger records only.",
        "triggers": triggers,
        "trigger_count": trigger_count,
        "runs": runs,
        "run_count": run_count,
    })


# ---------------------------------------------------------------------------
# maintenance
# ---------------------------------------------------------------------------
@admin_api.route("/api/admin/system-refresh", methods=["POST"])
@admin_required
def system_refresh():
    """Refresh cached values without restarting the server."""
    cache = get_cache()
    for key in ("dash:counts", "updates:recent"):
        cache.delete(key)
    return jsonify({
        "success": True,
        "message": "Caches cleared",
        "cache_backend": cache.backend_name,
        "database": db.health(),
        "time": datetime.utcnow().isoformat(),
    })


@admin_api.route("/api/admin/overview", methods=["GET"])
@admin_required
def overview():
    """One call that fills the console's landing page."""
    report = reports().get_json()["report"]
    return jsonify({
        "success": True,
        "overview": report,
        "cache": get_cache().stats(),
        "environment": get_config().ENV,
        "offline_ai": __import__("mhs.services.ai_local", fromlist=["status"]).status(),
    })
