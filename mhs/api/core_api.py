"""
Core school API: the data every signed-in page needs.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Announcements, assignments, timetable, people directory, messages,
         feedback, payments and system status.

Every route states its own access rule in one decorator, so there is no way to
reach private data by forgetting a check in the HTML.
"""

from __future__ import annotations

import json
from pathlib import Path

from flask import Blueprint, jsonify, request

from .. import db
from ..auth import (
    current_user,
    login_required,
    onboarding_complete_required,
    own_record_or,
    permission_required,
)
from ..cache import get_cache
from ..config import BASE_DIR, get_config
from ..logging_setup import get_logger
from ..roles import STAFF_SQL, can, group_of, role_title
from ..security import clean_text, is_same_origin

log = get_logger("mhs.api.core")
core_api = Blueprint("core_api", __name__)

BIBLE_QUOTES = [
    {"quote": "For I know the plans I have for you, declares the Lord, plans to prosper "
              "you and not to harm you, plans to give you hope and a future.",
     "reference": "Jeremiah 29:11"},
    {"quote": "Trust in the Lord with all your heart and lean not on your own understanding.",
     "reference": "Proverbs 3:5"},
    {"quote": "Be strong and courageous. Do not be afraid; do not be discouraged, for the "
              "Lord your God will be with you wherever you go.", "reference": "Joshua 1:9"},
    {"quote": "The Lord is my shepherd, I lack nothing.", "reference": "Psalm 23:1"},
    {"quote": "I can do all things through Christ who strengthens me.",
     "reference": "Philippians 4:13"},
]


# ---------------------------------------------------------------------------
# public status
# ---------------------------------------------------------------------------
@core_api.route("/api/status", methods=["GET"])
def status():
    """
    Public, non-sensitive health summary used by the landing page.

    The database result is shared for a few seconds so a busy landing page
    does not turn every visitor into a query.
    """
    cache = get_cache()
    summary = None
    cached = cache.get("status:summary")
    if cached:
        try:
            summary = json.loads(cached)
        except (ValueError, TypeError):
            summary = None
    if summary is None:
        summary = {
            "database": bool(db.health().get("ok")),
            "time": str(db.scalar("SELECT now()")),
        }
        cache.set("status:summary", json.dumps(summary), 3)

    return jsonify({
        "success": True,
        "service": "MHS",
        "site": get_config().SITE_NAME,
        "environment": get_config().ENV,
        "time": summary.get("time"),
        "database": summary.get("database"),
        "cache": cache.stats(),
        "author": get_config().AUTHOR_NAME,
    })


@core_api.route("/api/health", methods=["GET"])
@core_api.route("/health", methods=["GET"])
def health():
    """
    Readiness probe for a load balancer or uptime monitor.

    The database result is shared for two seconds (?deep=1 forces a fresh
    check) so thousands of probes cannot become thousands of queries.
    """
    cache = get_cache()
    database = None
    if not request.args.get("deep"):
        cached = cache.get("health:db")
        if cached:
            try:
                database = json.loads(cached)
            except (ValueError, TypeError):
                database = None
    if database is None:
        database = db.health()
        cache.set("health:db", json.dumps(database, default=str), 2)
    healthy = bool(database.get("ok"))
    return jsonify({
        "status": "ok" if healthy else "degraded",
        "database": database,
        "cache": cache.stats(),
        "version": "1.0.0",
    }), (200 if healthy else 503)


@core_api.route("/api/bible-quotes", methods=["GET"])
def bible_quotes():
    return jsonify({"success": True, "quotes": BIBLE_QUOTES})


@core_api.route("/api/offline/status", methods=["GET"])
def offline_status():
    """Tell the browser what still works without a connection."""
    from ..services import ai_local

    return jsonify({
        "success": True,
        "offline_ready": True,
        "cached_pages": ["/", "/login", "/dashboard"],
        "local_ai": ai_local.status(),
        "sync_endpoint": "/api/offline/sync",
    })


# ---------------------------------------------------------------------------
# announcements
# ---------------------------------------------------------------------------
@core_api.route("/api/updates", methods=["GET"])
def list_updates():
    limit = min(max(int(request.args.get("limit", 50)), 1), 200)
    rows = db.query(
        """
        SELECT id, user_id, fullname, role, title, message, created_at
          FROM updates ORDER BY created_at DESC LIMIT %s
        """,
        (limit,),
    )
    return jsonify({"success": True, "updates": rows})


@core_api.route("/api/updates", methods=["POST"])
@login_required
@onboarding_complete_required
def create_update():
    user = current_user()
    if not can(user["role"], "staff.view") and not user["is_admin"]:
        return jsonify({"success": False, "message": "Only staff can post announcements"}), 403
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    data = request.get_json(silent=True) or {}
    title = clean_text(data.get("title"), 160)
    message = clean_text(data.get("message"), 4000)
    if not title or not message:
        return jsonify({"success": False, "message": "Title and message are required"}), 400

    row = db.execute_returning(
        """
        INSERT INTO updates (user_id, fullname, role, title, message)
        VALUES (%s, %s, %s, %s, %s) RETURNING id, created_at
        """,
        (user["id"], user["fullname"], role_title(user["role"]), title, message),
    )
    get_cache().delete("updates:recent")
    return jsonify({"success": True, "message": "Announcement posted", "update": row}), 201


# ---------------------------------------------------------------------------
# assignments
# ---------------------------------------------------------------------------
@core_api.route("/api/assignments", methods=["GET"])
@login_required
def list_assignments():
    user = current_user()
    stream = clean_text(request.args.get("stream"), 40)
    klass = clean_text(request.args.get("class"), 40)

    sql = ["SELECT id, teacher_id, teacher_name, stream, class, subject, title,",
           "       description, due_date, created_at FROM assignments WHERE 1=1"]
    params: list = []
    if stream:
        sql.append("AND stream = %s")
        params.append(stream)
    if klass:
        sql.append("AND class = %s")
        params.append(klass)

    # Students only see work set for their own class/stream.
    if user["role"] == "student":
        sql.extend(["AND (stream IS NULL OR stream = '' OR stream = %s)",
                    "AND (class IS NULL OR class = '' OR class = %s)"])
        params.extend([user.get("stream") or "", user.get("class") or ""])

    sql.append("ORDER BY created_at DESC LIMIT 200")
    return jsonify({"success": True, "assignments": db.query(" ".join(sql), params)})


@core_api.route("/api/assignments", methods=["POST"])
@permission_required("academics.manage")
def create_assignment():
    user = current_user()
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    data = request.get_json(silent=True) or {}
    subject = clean_text(data.get("subject"), 80)
    title = clean_text(data.get("title"), 160)
    description = clean_text(data.get("description"), 4000)
    if not subject or not title or not description:
        return jsonify({"success": False, "message": "Subject, title and description are required"}), 400

    row = db.execute_returning(
        """
        INSERT INTO assignments
            (teacher_id, teacher_name, stream, class, subject, title, description, due_date)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING id, created_at
        """,
        (
            user["id"],
            user["fullname"],
            clean_text(data.get("stream"), 40) or user.get("stream"),
            clean_text(data.get("class"), 40) or user.get("class"),
            subject,
            title,
            description,
            clean_text(data.get("due_date"), 20) or None,
        ),
    )
    return jsonify({"success": True, "message": "Assignment posted", "assignment": row}), 201


# ---------------------------------------------------------------------------
# timetable
# ---------------------------------------------------------------------------
@core_api.route("/api/timetable/<stream>", methods=["GET"])
@login_required
def timetable(stream: str):
    """Read a timetable JSON file, with a safe fallback."""
    safe_stream = "".join(ch for ch in stream if ch.isalnum() or ch in "-_ ")[:40]
    folder = BASE_DIR / "data" / "timetables"
    path = folder / f"{safe_stream}.json"
    if not path.exists():
        path = folder / "default.json"
    if not path.exists():
        return jsonify({"success": True, "timetable": [], "stream": safe_stream,
                        "message": "No timetable published yet"})
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        log.error("Timetable %s is not valid JSON: %s", path, exc)
        return jsonify({"success": False, "message": "Timetable file is invalid"}), 500
    return jsonify({"success": True, "timetable": payload, "stream": safe_stream})


# ---------------------------------------------------------------------------
# people directory
# ---------------------------------------------------------------------------
@core_api.route("/api/teachers", methods=["GET"])
@login_required
def list_teachers():
    rows = db.query(
        f"""
        SELECT id, fullname, subjects, quote, stream, class, photo, role
          FROM teachers WHERE {STAFF_SQL} {db.order_by_name('fullname')}
        """
    )
    return jsonify({"success": True, "teachers": rows})


@core_api.route("/api/students", methods=["GET"])
@permission_required("students.view")
def list_students():
    limit = min(max(int(request.args.get("limit", 500)), 1), 2000)
    rows = db.query(
        f"""
        SELECT id, fullname, stream, class, role, photo
          FROM students WHERE is_admin = 0
         {db.order_by_name('fullname')} LIMIT %s
        """,
        (limit,),
    )
    return jsonify({"success": True, "students": rows})


@core_api.route("/api/user/<user_id>", methods=["GET"])
@own_record_or("students.view")
def get_user(user_id: str):
    """Your own profile, or any profile when you can view students."""
    for table, role in (("students", "student"), ("teachers", "teacher")):
        row = db.query_one(
            f"""
            SELECT id, username, fullname, email, stream, class, role, photo,
                   is_admin, payment_status, ambitions, hobbies, createdat
              FROM {table} WHERE id = %s
            """,
            (user_id,),
        )
        if row:
            return jsonify({"success": True, "user": row, "role": role,
                            "role_title": role_title(row.get("role") or role)})
    return jsonify({"success": False, "message": "User not found"}), 404


# ---------------------------------------------------------------------------
# messages
# ---------------------------------------------------------------------------
@core_api.route("/api/messages", methods=["GET"])
@login_required
def get_messages():
    user = current_user()
    student_id = clean_text(request.args.get("student_id"), 40)
    teacher_id = clean_text(request.args.get("teacher_id"), 40)
    if not student_id or not teacher_id:
        return jsonify({"success": False, "message": "student_id and teacher_id are required"}), 400
    # Only the two people in the thread may read it. Leadership with console
    # access may read it for an investigation.
    if user["id"] not in {student_id, teacher_id} and not can(user["role"], "admin.access"):
        return jsonify({"success": False, "message": "Forbidden"}), 403

    rows = db.query(
        """
        SELECT id, student_id, teacher_id, from_role, sender_id, message,
               attachment_name, is_read, created_at
          FROM messages
         WHERE student_id = %s AND teacher_id = %s
         ORDER BY created_at ASC LIMIT 500
        """,
        (student_id, teacher_id),
    )
    return jsonify({"success": True, "messages": rows})


@core_api.route("/api/messages", methods=["POST"])
@login_required
@onboarding_complete_required
def send_message():
    user = current_user()
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    data = request.get_json(silent=True) or {}
    student_id = clean_text(data.get("student_id"), 40)
    teacher_id = clean_text(data.get("teacher_id"), 40)
    message = clean_text(data.get("message"), 4000)
    if not student_id or not teacher_id or not message:
        return jsonify({"success": False, "message": "Missing message details"}), 400
    if user["id"] not in {student_id, teacher_id}:
        return jsonify({"success": False, "message": "You can only message on your own thread"}), 403

    # A learner cannot open a chat with staff on their own. A class teacher or
    # someone above must allow it first (see /api/chat-permissions).
    if group_of(user["role"]) == "student":
        allowed = db.query_one(
            "SELECT 1 AS ok FROM chat_permissions "
            "WHERE student_id = %s AND staff_id = %s",
            (user["id"], teacher_id),
        )
        if not allowed:
            return jsonify({
                "success": False,
                "code": "chat_not_allowed",
                "message": "Your class teacher has not allowed this chat yet.",
            }), 403

    from_role = "teacher" if user["id"] == teacher_id else "student"
    db.execute(
        """
        INSERT INTO messages
            (student_id, teacher_id, from_role, sender_id, message, attachment_name)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (student_id, teacher_id, from_role, user["id"], message,
         clean_text(data.get("attachment_name"), 120) or None),
    )
    return jsonify({"success": True, "message": "Message sent"}), 201


@core_api.route("/api/messages/reply", methods=["POST"])
@login_required
@onboarding_complete_required
def reply_message():
    """Reply inside a thread; only the teacher side may reply here."""
    user = current_user()
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    data = request.get_json(silent=True) or {}
    message_id = data.get("message_id")
    reply = clean_text(data.get("reply"), 4000)
    if not message_id or not reply:
        return jsonify({"success": False, "message": "Missing reply details"}), 400

    original = db.query_one("SELECT * FROM messages WHERE id = %s", (message_id,))
    if not original:
        return jsonify({"success": False, "message": "Message not found"}), 404
    if user["id"] != original["teacher_id"] and not can(user["role"], "admin.access"):
        return jsonify({"success": False, "message": "Forbidden"}), 403

    db.execute(
        """
        INSERT INTO messages (student_id, teacher_id, from_role, sender_id, message)
        VALUES (%s, %s, 'teacher', %s, %s)
        """,
        (original["student_id"], original["teacher_id"], user["id"], reply),
    )
    db.execute("UPDATE messages SET is_read = 1 WHERE id = %s", (message_id,))
    return jsonify({"success": True, "message": "Reply sent"}), 201


# ---------------------------------------------------------------------------
# class chat and stream chat
# ---------------------------------------------------------------------------
def _chat_rooms(user: dict) -> dict:
    """
    The two rooms this account belongs to, worked out from its own class.

    A class of "S1A" gives the stream room "S1A" and the class room "S1". The
    caller never sends a room key, so a learner cannot open another class.
    """
    raw = clean_text(user.get("class"), 40).upper().replace(" ", "")
    if not raw or raw == "ALL":
        return {}
    klass = raw.rstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZ") or raw
    return {"stream": raw, "class": klass}


@core_api.route("/api/class-chat", methods=["GET"])
@login_required
def get_class_chat():
    """Read the class room or the stream room of the signed-in account."""
    user = current_user()
    room = clean_text(request.args.get("room"), 10).lower() or "class"
    if room not in {"class", "stream"}:
        return jsonify({"success": False, "message": "Unknown room"}), 400

    rooms = _chat_rooms(user)
    if not rooms:
        return jsonify({"success": True, "room": room, "room_key": "",
                        "messages": [],
                        "message": "Your account has no class yet."})

    rows = db.query(
        """
        SELECT id, sender_id, sender_name, sender_role, message, created_at
          FROM class_messages
         WHERE room = %s AND room_key = %s
         ORDER BY created_at ASC LIMIT 200
        """,
        (room, rooms[room]),
    )
    return jsonify({"success": True, "room": room, "room_key": rooms[room],
                    "messages": rows})


@core_api.route("/api/class-chat", methods=["POST"])
@login_required
@onboarding_complete_required
def send_class_chat():
    """Write one message to the class room or the stream room."""
    user = current_user()
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    data = request.get_json(silent=True) or {}
    room = clean_text(data.get("room"), 10).lower() or "class"
    message = clean_text(data.get("message"), 2000)
    if room not in {"class", "stream"}:
        return jsonify({"success": False, "message": "Unknown room"}), 400
    if not message:
        return jsonify({"success": False, "message": "Write a message first"}), 400

    rooms = _chat_rooms(user)
    if not rooms:
        return jsonify({"success": False,
                        "message": "Your account has no class yet"}), 400

    db.execute(
        """
        INSERT INTO class_messages
            (room, room_key, sender_id, sender_name, sender_role, message)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (room, rooms[room], user["id"], user["fullname"],
         user.get("role_title") or role_title(user["role"]), message),
    )
    return jsonify({"success": True, "message": "Message sent"}), 201


# ---------------------------------------------------------------------------
# chat permission
# ---------------------------------------------------------------------------
# A class teacher or anyone above may allow a learner to write to them.
GRANT_ROLES = {
    "class_teacher", "hod", "dean", "assistant_dean", "dos", "assistant_dos",
    "deputy_headteacher", "headteacher", "system_admin",
}


def _may_grant(user: dict) -> bool:
    return user["role"] in GRANT_ROLES or can(user["role"], "system.configure")


@core_api.route("/api/chat-permissions", methods=["GET"])
@login_required
def get_chat_permissions():
    """
    Staff see the learners they may allow. A learner sees the staff who
    already allowed the chat, so the message picker holds only real contacts.
    """
    user = current_user()

    if group_of(user["role"]) == "student":
        rows = db.query(
            """
            SELECT cp.staff_id,
                   COALESCE(NULLIF(t.fullname, ''), 'Staff') AS fullname,
                   COALESCE(NULLIF(t.role, ''), 'Teacher')   AS role
              FROM chat_permissions cp
              LEFT JOIN teachers t ON t.id = cp.staff_id
             WHERE cp.student_id = %s
             ORDER BY lower(COALESCE(t.fullname, ''))
            """,
            (user["id"],),
        )
        return jsonify({"success": True, "granted": rows})

    if not _may_grant(user):
        return jsonify({"success": True, "can_grant": False, "students": []})

    # A class teacher handles their own class; leadership sees every learner.
    klass = clean_text(user.get("class"), 40) or ""
    where = "AND s.class = %s" if user["role"] == "class_teacher" and klass else ""
    params = (user["id"], klass) if where else (user["id"],)
    rows = db.query(
        f"""
        SELECT s.id, s.fullname, s.class, s.stream,
               (cp.student_id IS NOT NULL) AS granted
          FROM students s
          LEFT JOIN chat_permissions cp
            ON cp.student_id = s.id AND cp.staff_id = %s
         WHERE s.is_admin = 0 {where}
         ORDER BY lower(s.fullname) LIMIT 80
        """,
        params,
    )
    return jsonify({"success": True, "can_grant": True, "students": rows})


@core_api.route("/api/chat-permissions", methods=["POST"])
@login_required
def set_chat_permission():
    """Allow or stop one learner's chat with the signed-in staff member."""
    user = current_user()
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    if not _may_grant(user):
        return jsonify({"success": False,
                        "message": "Only a class teacher or above can allow chat."}), 403

    data = request.get_json(silent=True) or {}
    student_id = clean_text(data.get("student_id"), 40)
    granted = bool(data.get("granted"))
    if not student_id:
        return jsonify({"success": False, "message": "Missing learner"}), 400

    # A chat thread is stored against a teacher record. An office account that
    # is not on the staff list cannot be the other side of it.
    if not db.query_one("SELECT 1 AS ok FROM teachers WHERE id = %s", (user["id"],)):
        return jsonify({"success": False,
                        "message": "Use a class teacher account to allow chat."}), 400

    student = db.query_one(
        "SELECT id, fullname, class FROM students WHERE id = %s AND is_admin = 0",
        (student_id,),
    )
    if not student:
        return jsonify({"success": False, "message": "Learner not found"}), 404
    if user["role"] == "class_teacher" and \
            (user.get("class") or "") != (student.get("class") or ""):
        return jsonify({"success": False,
                        "message": "This learner is not in your class."}), 403

    if granted:
        db.execute(
            """
            INSERT INTO chat_permissions (student_id, staff_id, granted_by)
            VALUES (%s, %s, %s)
            ON CONFLICT (student_id, staff_id) DO NOTHING
            """,
            (student_id, user["id"], user["id"]),
        )
    else:
        db.execute(
            "DELETE FROM chat_permissions WHERE student_id = %s AND staff_id = %s",
            (student_id, user["id"]),
        )
    return jsonify({
        "success": True,
        "granted": granted,
        "message": "Chat allowed" if granted else "Chat turned off",
    })


# ---------------------------------------------------------------------------
# feedback
# ---------------------------------------------------------------------------
@core_api.route("/api/feedback", methods=["POST"])
@core_api.route("/api/feedbacks", methods=["POST"])
def submit_feedback():
    """Accept feedback from anyone (signed in or not), rate limited."""
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    from ..security import client_ip

    allowed, retry = get_cache().hit(f"feedback:ip:{client_ip(request)}", 5, 3600)
    if not allowed:
        response = jsonify({"success": False, "message": "Too many submissions. Try later."})
        response.headers["Retry-After"] = str(retry)
        return response, 429

    data = request.get_json(silent=True) or {}
    message = clean_text(data.get("message") or data.get("feedback"), 4000)
    if len(message) < 3:
        return jsonify({"success": False, "message": "Please write a short message"}), 400

    user = current_user()
    if not user:
        # Guests have no account row, so keep their contact details in the text.
        name = clean_text(data.get("fullName"), 120)
        email = clean_text(data.get("email"), 160)
        if name or email:
            message = f"[from {name or 'guest'} <{email or 'no email'}>] {message}"[:4000]
    try:
        rating = int(data.get("rating", 0) or 0)
    except (TypeError, ValueError):
        rating = 0
    rating = rating if 1 <= rating <= 5 else None

    db.execute(
        """
        INSERT INTO feedback (user_id, user_type, feedback_text, rating)
        VALUES (%s, %s, %s, %s)
        """,
        (user["id"] if user else "guest", user["user_table"] if user else "guest",
         message, rating),
    )
    return jsonify({"success": True, "message": "Thank you for the feedback"}), 201


@core_api.route("/api/feedbacks", methods=["GET"])
@permission_required("admin.access")
def list_feedback():
    limit = min(max(int(request.args.get("limit", 100)), 1), 500)
    rows = db.query(
        """
        SELECT f.id, f.user_id, f.user_type, f.feedback_text, f.rating, f.created_at,
               COALESCE(s.fullname, t.fullname, 'Guest') AS fullname,
               COALESCE(s.email, t.email) AS email
          FROM feedback f
          LEFT JOIN students s ON s.id = f.user_id
          LEFT JOIN teachers t ON t.id = f.user_id
         ORDER BY f.created_at DESC LIMIT %s
        """,
        (limit,),
    )
    # Keep both the new column names and the ones the old admin page expects.
    for row in rows:
        row["message"] = row["feedback_text"]
        row["fullName"] = row["fullname"]
    return jsonify({"success": True, "feedback": rows})


# ---------------------------------------------------------------------------
# payments
# ---------------------------------------------------------------------------
@core_api.route("/api/pay", methods=["POST"])
@login_required
def pay():
    """
    Record a payment request.

    No online gateway is connected yet, so this creates a pending record the
    bursar can confirm in the admin console. It never marks an account paid.
    """
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    user = current_user()
    data = request.get_json(silent=True) or {}
    try:
        amount = float(data.get("amount", 0))
    except (TypeError, ValueError):
        amount = 0
    if amount <= 0 or amount > 5_000_000:
        return jsonify({"success": False, "message": "Enter a valid amount"}), 400

    method = clean_text(data.get("method"), 40) or "manual"
    transaction_id = f"REQ-{user['id']}-{int(__import__('time').time())}"
    db.execute(
        """
        INSERT INTO payments (student_id, amount, status, transaction_id, payment_method)
        VALUES (%s, %s, 'pending', %s, %s)
        """,
        (user["id"], amount, transaction_id, method),
    )
    return jsonify({
        "success": True,
        "message": "Payment request recorded. The bursar will confirm it.",
        "transaction_id": transaction_id,
        "status": "pending",
    }), 201


# ---------------------------------------------------------------------------
# feature flags
# ---------------------------------------------------------------------------
def feature_enabled(name: str, default: bool = True) -> bool:
    """Read a feature flag, cached for a short time."""
    cache = get_cache()
    key = f"feature:{name}"
    cached = cache.get(key)
    if cached is not None:
        return str(cached) == "1"
    row = db.query_one(
        "SELECT is_enabled FROM feature_toggles WHERE feature_name = %s", (name,)
    )
    value = bool(row["is_enabled"]) if row else default
    cache.set(key, "1" if value else "0", 30)
    return value


@core_api.route("/api/features/<name>", methods=["GET"])
def feature_state(name: str):
    safe = "".join(ch for ch in name if ch.isalnum() or ch == "_")[:60]
    return jsonify({"success": True, "feature": safe, "enabled": feature_enabled(safe)})


@core_api.route("/api/premium/audio/generate", methods=["POST"])
@login_required
def audio_generate():
    """Placeholder that answers clearly instead of a 404."""
    return jsonify({
        "success": False,
        "message": "Audio generation is not enabled on this deployment.",
        "code": "feature_disabled",
    }), 501
