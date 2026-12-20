"""
Role dashboard API.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Updated: 2026-12-09 - one small card shape for every panel, staff roles added,
         and every number comes from a real table (no filler).

Purpose: Serve one dashboard payload tailored to the signed-in role. The card
         list comes from roles.py, so the head teacher, a dean, a teacher, a
         bursar and a student each receive a different, short set of panels.

Data is computed with cheap aggregate queries and cached briefly, because the
dashboard is the most frequently refreshed page in a school system.
"""

from __future__ import annotations

import json

from flask import Blueprint, jsonify, send_from_directory

from .. import db
from ..auth import current_user, login_required
from ..cache import get_cache
from ..config import PUBLIC_DIR, get_config
from ..roles import STAFF_SQL, can, cards_for, group_of, role_title
from ..services import terms, wellbeing

dashboard_api = Blueprint("dashboard_api", __name__)

# Every card key that `_build_cards` draws. A test checks that no role asks for
# a card that is missing here, so a new role can never get an empty panel.
IMPLEMENTED_CARDS = frozenset({
    "school_overview", "fees_summary", "results_summary", "top_performers",
    "attendance_today", "staff_overview", "at_risk", "my_class", "my_subjects",
    "study_progress", "my_results", "due_work", "announcements",
    "admissions_pending", "library_desk", "health_visits", "ict_tickets",
    "system_health", "audit_events", "accounts", "cache", "simulation_lab",
    "careers_pathways", "quality_checks", "department", "my_class_results",
    "my_classes_taught", "my_marking", "library_loans", "front_desk",
    "teaching_learning", "student_progress", "staff_development", "key_actions",
    "payments_today", "exams_overview", "missing_marks", "discipline",
    "house_summary", "my_children", "child_progress", "child_fees",
    "audio_library",
})


@dashboard_api.route("/dashboard", methods=["GET"])
@dashboard_api.route("/role-dashboard", methods=["GET"])
def dashboard_page():
    """Serve the dashboard shell; JavaScript fills in the panels."""
    return send_from_directory(PUBLIC_DIR, "dashboard-shell.html")


def _safe_rows(sql: str, params=None) -> list[dict]:
    """A dashboard card must never take the page down."""
    try:
        return db.query(sql, params)
    except Exception:
        return []


def _safe_one(sql: str, params=None) -> dict:
    try:
        return db.query_one(sql, params) or {}
    except Exception:
        return {}


def _counts() -> dict:
    """School-wide numbers shared by several cards (cached for 30 s)."""
    cache = get_cache()
    cached = cache.get("dash:counts")
    if cached:
        try:
            return json.loads(cached)
        except (TypeError, ValueError):
            pass

    row = _safe_one(
        f"""
        SELECT
          (SELECT COUNT(*) FROM students WHERE is_admin = 0)             AS students,
          (SELECT COUNT(*) FROM teachers WHERE {STAFF_SQL})              AS teachers,
          (SELECT COUNT(DISTINCT class) FROM students WHERE is_admin = 0
             AND class IS NOT NULL AND class <> '' AND class <> 'All')  AS classes,
          (SELECT COUNT(*) FROM students WHERE is_admin = 0
             AND payment_status = 'paid')                               AS paid,
          (SELECT COUNT(*) FROM updates)                                AS updates
        """
    )
    cache.set("dash:counts", json.dumps(row, default=int), 30)
    return row


def _card(key: str, title: str, **extra) -> dict:
    return {"key": key, "title": title, **extra}


def _hero(user: dict) -> dict | None:
    """A short, real headline for the top of the dashboard."""
    role = user["role"]
    group = group_of(role)

    if group == "student":
        perf = _safe_one(
            "SELECT COUNT(*) AS sets, ROUND(AVG(score)::numeric, 1) AS average "
            "FROM student_performance WHERE student_id = %s",
            (user["id"],),
        )
        due = _safe_one(
            "SELECT COUNT(*) AS n FROM assignments "
            "WHERE due_date IS NOT NULL AND due_date >= CURRENT_DATE"
        )
        return {
            "eyebrow": user.get("class") or "Student",
            "line": "Your summaries, results and practice are ready.",
            "stats": [
                {"label": "Average", "value": f"{perf.get('average') or 0}%"},
                {"label": "Practice sets", "value": int(perf.get("sets") or 0)},
                {"label": "Due soon", "value": int(due.get("n") or 0)},
            ],
            "cta": {"label": "Continue studying", "href": "/study"},
        }

    if group == "teacher":
        klass = user.get("class") or ""
        size = _safe_one(
            "SELECT COUNT(*) AS n FROM students WHERE is_admin = 0 AND class = %s",
            (klass,),
        ) if klass else {}
        mine = _safe_one(
            "SELECT COUNT(*) AS n FROM assignments WHERE teacher_id = %s",
            (user["id"],),
        )
        return {
            "eyebrow": role_title(role),
            "line": "Your classes, marking and students at a glance.",
            "stats": [
                {"label": "Class", "value": klass or "All"},
                {"label": "Learners", "value": int(size.get("n") or 0)},
                {"label": "Assignments", "value": int(mine.get("n") or 0)},
            ],
            "cta": {"label": "Open messages", "href": "/messages"},
        }

    if role == "parent":
        kids = _safe_one(
            "SELECT COUNT(*) AS n FROM students "
            "WHERE is_admin = 0 AND lower(guardian_username) = lower(%s)",
            (user["username"],),
        )
        return {
            "eyebrow": "Parent / Guardian",
            "line": "Your children's attendance, results and fees in one place.",
            "stats": [
                {"label": "Children", "value": int(kids.get("n") or 0)},
            ],
            "cta": {"label": "Open messages", "href": "/messages"},
        }

    if role in {"headteacher", "deputy_headteacher"}:
        counts = _counts()
        return {
            "eyebrow": "School command centre",
            "line": "A live view of the whole school.",
            "stats": [
                {"label": "Students", "value": counts.get("students", 0)},
                {"label": "Staff", "value": counts.get("teachers", 0)},
                {"label": "Classes", "value": counts.get("classes", 0)},
            ],
            "cta": {"label": "Open console", "href": "/admin"},
        }

    # Every other staff role (bursar, nurse, librarian, coach, head of
    # department and so on) still gets a real headline, built from the same
    # school totals. No invented numbers and no empty banner.
    counts = _counts()
    title = role_title(role)
    return {
        "eyebrow": title,
        "line": "A live view of the records your role may see.",
        "stats": [
            {"label": "Students", "value": counts.get("students", 0)},
            {"label": "Staff", "value": counts.get("teachers", 0)},
            {"label": "Classes", "value": counts.get("classes", 0)},
        ],
        "cta": {"label": "Open messages", "href": "/messages"},
    }


def _items(rows: list[dict], title_key: str, meta_key: str | None = None,
           badge_key: str | None = None, limit: int = 6) -> list[dict]:
    items = []
    for row in rows[:limit]:
        items.append({
            "title": str(row.get(title_key) or "—"),
            "meta": str(row.get(meta_key) or "") if meta_key else "",
            "badge": str(row.get(badge_key) or "") if badge_key else "",
        })
    return items


def _build_cards(card_keys: list[str], user: dict) -> list[dict]:
    counts = _counts()
    cards: list[dict] = []

    for key in card_keys:
        if key == "school_overview":
            cards.append(_card(
                key, "School overview",
                stats=[
                    {"label": "Students", "value": counts.get("students", 0)},
                    {"label": "Teachers", "value": counts.get("teachers", 0)},
                    {"label": "Classes", "value": counts.get("classes", 0)},
                    {"label": "Updates", "value": counts.get("updates", 0)},
                ],
            ))
        elif key == "fees_summary":
            row = _safe_one(
                """
                SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0) AS collected,
                       COUNT(*) FILTER (WHERE status = 'pending')             AS pending
                  FROM payments
                """
            )
            cards.append(_card(
                key, "Fees",
                stats=[
                    {"label": "Recorded (UGX)", "value": f"{int(row.get('collected') or 0):,}"},
                    {"label": "Students paid", "value": counts.get("paid", 0)},
                    {"label": "Pending", "value": row.get("pending", 0)},
                ],
                link={"href": "/payment", "label": "Payments"},
            ))
        elif key == "results_summary":
            row = _safe_one(
                """
                SELECT ROUND(AVG(score)::numeric, 1) AS average, COUNT(*) AS entries
                  FROM student_performance
                """
            )
            best = _safe_rows(
                """
                SELECT subject, ROUND(AVG(score)::numeric, 1) AS average
                  FROM student_performance GROUP BY subject
                 ORDER BY average DESC LIMIT 4
                """
            )
            cards.append(_card(
                key, "Academic performance",
                stats=[
                    {"label": "Average score", "value": f"{row.get('average') or 0}%"},
                    {"label": "Results recorded", "value": row.get("entries", 0)},
                ],
                items=_items(best, "subject", "average", limit=4),
                empty="No quiz results recorded yet",
                link={"href": "/study", "label": "Open"},
            ))
        elif key == "top_performers":
            rows = _safe_rows(
                """
                SELECT COALESCE(s.fullname, p.student_id) AS name,
                       COALESCE(s.class, '') AS class,
                       ROUND(AVG(p.score)::numeric, 1) AS average
                  FROM student_performance p
                  LEFT JOIN students s ON s.id = p.student_id
                 WHERE s.id IS NULL OR s.is_admin = 0
                 GROUP BY s.fullname, s.class, p.student_id
                 ORDER BY average DESC LIMIT 5
                """
            )
            cards.append(_card(
                key, "Top performers",
                items=_items(rows, "name", "class", "average"),
                empty="No results recorded yet",
            ))
        elif key == "attendance_today":
            row = _safe_one(
                """
                SELECT COUNT(*) FILTER (WHERE status = 'present') AS present,
                       COUNT(*) FILTER (WHERE status = 'absent')  AS absent,
                       COUNT(*)                                   AS total
                  FROM attendance WHERE date = CURRENT_DATE
                """
            )
            total = int(row.get("total") or 0)
            rate = round(int(row.get("present") or 0) / total * 100) if total else 0
            cards.append(_card(
                key, "Attendance today",
                kind="ring",
                ring={"value": rate, "label": "Present",
                      "cap": f"{int(row.get('present') or 0)} of {total}" if total else "No register"},
                stats=[
                    {"label": "Present", "value": row.get("present", 0)},
                    {"label": "Absent", "value": row.get("absent", 0)},
                ],
                note="" if total else "No class register entered for today yet.",
            ))
        elif key == "staff_overview":
            cards.append(_card(
                key, "Staff",
                stats=[{"label": "On the staff list", "value": counts.get("teachers", 0)}],
                items=_items(
                    _safe_rows(
                        "SELECT fullname, role FROM teachers "
                        f"WHERE {STAFF_SQL} ORDER BY lower(fullname) LIMIT 6"
                    ),
                    "fullname", "role",
                ),
                empty="No staff records yet",
            ))
        elif key == "at_risk":
            rows = _safe_rows(
                """
                SELECT COALESCE(s.fullname, p.student_id) AS name,
                       p.subject, p.score
                  FROM student_performance p
                  LEFT JOIN students s ON s.id = p.student_id
                 WHERE p.score < 50
                 ORDER BY p.score ASC, p.created_at DESC LIMIT 6
                """
            )
            cards.append(_card(
                key, "Needs support",
                items=_items(rows, "name", "subject", "score"),
                empty="No low scores recorded",
            ))
        elif key == "my_class":
            rows = _safe_rows(
                """
                SELECT fullname, stream, payment_status
                  FROM students
                 WHERE is_admin = 0 AND class = %s
                 ORDER BY lower(fullname) LIMIT 8
                """,
                (user.get("class") or "",),
            )
            cards.append(_card(
                key, f"My class · {user.get('class') or 'unassigned'}",
                items=_items(rows, "fullname", "stream", "payment_status"),
                empty="No learners in this class yet",
            ))
        elif key == "my_subjects":
            rows = _safe_rows(
                """
                SELECT subject, COUNT(*) AS questions
                  FROM quiz_questions GROUP BY subject ORDER BY subject LIMIT 8
                """
            )
            cards.append(_card(
                key, "Subjects",
                items=_items(rows, "subject", "questions"),
                empty="No practice questions yet",
                link={"href": "/study", "label": "Open"},
            ))
        elif key == "study_progress":
            row = _safe_one(
                """
                SELECT COUNT(*) AS attempts, ROUND(AVG(score)::numeric, 1) AS average
                  FROM student_performance WHERE student_id = %s
                """,
                (user["id"],),
            )
            subjects = _safe_rows(
                """
                SELECT subject, ROUND(AVG(score)::numeric, 0) AS average
                  FROM student_performance WHERE student_id = %s
                 GROUP BY subject ORDER BY subject LIMIT 6
                """,
                (user["id"],),
            )
            cards.append(_card(
                key, "Subject progress",
                kind="bars",
                stats=[
                    {"label": "Practice sets", "value": row.get("attempts", 0)},
                    {"label": "Average", "value": f"{row.get('average') or 0}%"},
                ],
                bars=[
                    {"title": str(s.get("subject") or "Subject"),
                     "percent": int(s.get("average") or 0),
                     "meta": f"{int(s.get('average') or 0)}%"}
                    for s in subjects
                ],
                note="" if subjects else "Read a summary, then try the practice set.",
                link={"href": "/study", "label": "Continue"},
            ))
        elif key == "my_results":
            rows = _safe_rows(
                """
                SELECT subject, score, to_char(created_at, 'DD Mon') AS when
                  FROM student_performance WHERE student_id = %s
                 ORDER BY created_at DESC LIMIT 5
                """,
                (user["id"],),
            )
            cards.append(_card(
                key, "My results",
                items=_items(rows, "subject", "when", "score"),
                empty="Take a practice set to see results here",
            ))
        elif key == "due_work":
            rows = _safe_rows(
                """
                SELECT title, subject, to_char(due_date, 'DD Mon') AS due
                  FROM assignments
                 WHERE due_date IS NOT NULL AND due_date >= CURRENT_DATE
                 ORDER BY due_date ASC LIMIT 5
                """
            )
            cards.append(_card(
                key, "Due this week",
                items=_items(rows, "title", "subject", "due"),
                empty="No assignments due",
            ))
        elif key == "announcements":
            rows = _safe_rows(
                """
                SELECT title, message, to_char(created_at, 'DD Mon') AS when
                  FROM updates ORDER BY created_at DESC LIMIT 4
                """
            )
            cards.append(_card(
                key, "School updates",
                items=[{"title": r["title"], "meta": r.get("when") or "",
                        "badge": ""} for r in rows],
                empty="No updates yet",
            ))
        elif key == "admissions_pending":
            row = _safe_one(
                "SELECT COUNT(*) AS owing FROM students WHERE is_admin = 0 AND payment_status <> 'paid'"
            )
            rows = _safe_rows(
                """
                SELECT fullname, class, payment_status FROM students
                 WHERE is_admin = 0 AND payment_status <> 'paid'
                 ORDER BY lower(fullname) LIMIT 5
                """
            )
            cards.append(_card(
                key, "Admissions and fees",
                stats=[{"label": "Accounts not settled", "value": row.get("owing", 0)}],
                items=_items(rows, "fullname", "class", "payment_status"),
                empty="Every account is settled",
            ))
        elif key == "library_desk":
            row = _safe_one(
                """
                SELECT (SELECT COUNT(*) FROM documents)   AS documents,
                       (SELECT COUNT(*) FROM past_papers) AS papers,
                       (SELECT COUNT(*) FROM audio_files) AS audio
                """
            )
            cards.append(_card(
                key, "Library desk",
                stats=[
                    {"label": "Documents", "value": row.get("documents", 0)},
                    {"label": "Past papers", "value": row.get("papers", 0)},
                    {"label": "Audio", "value": row.get("audio", 0)},
                ],
                link={"href": "/audio", "label": "Open library"},
            ))
        elif key == "health_visits":
            row = _safe_one(
                "SELECT COUNT(*) FILTER (WHERE status = 'absent') AS absent "
                "FROM attendance WHERE date = CURRENT_DATE"
            )
            rows = _safe_rows(
                """
                SELECT s.fullname, s.class FROM attendance a
                  JOIN students s ON s.id = a.student_id
                 WHERE a.date = CURRENT_DATE AND a.status = 'absent'
                 ORDER BY lower(s.fullname) LIMIT 5
                """
            )
            cards.append(_card(
                key, "Health follow-up",
                stats=[{"label": "Absent today", "value": row.get("absent", 0)}],
                items=_items(rows, "fullname", "class"),
                empty="No absences recorded today",
            ))
        elif key == "ict_tickets":
            row = _safe_one(
                "SELECT COUNT(*) AS samples FROM system_health_metrics"
            )
            cards.append(_card(
                key, "ICT support",
                stats=[{"label": "Health samples", "value": row.get("samples", 0)}],
                link={"href": "/admin", "label": "Console"},
            ))
        elif key == "system_health":
            health = db.health()
            cards.append(_card(
                key, "System health",
                stats=[
                    {"label": "Database", "value": "online" if health.get("ok") else "offline"},
                    {"label": "Latency", "value": f"{health.get('latency_ms', 0)} ms"},
                    {"label": "Cache", "value": get_cache().backend_name},
                    {"label": "Mode", "value": get_config().ENV},
                ],
            ))
        elif key == "audit_events":
            from ..services import audit

            cards.append(_card(
                key, "Security events",
                items=[{"title": str(row.get("action") or ""),
                        "meta": str(row.get("username") or ""),
                        "badge": ""} for row in audit.recent(6)],
                empty="No events recorded",
            ))
        elif key == "accounts":
            cards.append(_card(
                key, "Accounts",
                stats=[
                    {"label": "Students", "value": counts.get("students", 0)},
                    {"label": "Staff", "value": counts.get("teachers", 0)},
                ],
                link={"href": "/admin", "label": "Manage"},
            ))
        elif key == "cache":
            cards.append(_card(
                key, "Cache",
                stats=[{"label": "Backend", "value": get_cache().backend_name}],
            ))
        elif key == "simulation_lab":
            row = _safe_one("SELECT COUNT(*) AS models FROM three_d_models")
            extra = []
            if row.get("models"):
                extra.append({"label": "School models", "value": row.get("models", 0)})
            cards.append(_card(
                key, "Simulations",
                stats=extra or None,
                note="PhET labs for physics, chemistry, biology and maths run in the browser.",
                link={"href": "/simulations", "label": "Open lab"},
            ))
        elif key == "careers_pathways":
            rows = _safe_rows(
                """
                SELECT fullname, ambitions FROM students
                 WHERE is_admin = 0 AND ambitions IS NOT NULL AND ambitions <> ''
                 ORDER BY lower(fullname) LIMIT 5
                """
            )
            row = _safe_one(
                "SELECT COUNT(*) AS set_count FROM students "
                "WHERE is_admin = 0 AND ambitions IS NOT NULL AND ambitions <> ''"
            )
            cards.append(_card(
                key, "Careers guidance",
                stats=[{"label": "Learners with a goal", "value": row.get("set_count", 0)}],
                items=_items(rows, "fullname", "ambitions"),
                empty="No learner has written a career goal yet",
            ))
        elif key == "quality_checks":
            attendance = _safe_one(
                "SELECT COUNT(*) FILTER (WHERE status = 'present') AS present, "
                "COUNT(*) AS total FROM attendance WHERE date = CURRENT_DATE"
            )
            marking = _safe_one(
                "SELECT COUNT(*) AS records, "
                "ROUND(AVG(marks_awarded)::numeric, 1) AS average "
                "FROM teacher_marking_records"
            )
            total = int(attendance.get("total") or 0)
            rate = round(int(attendance.get("present") or 0) / total * 100) if total else 0
            cards.append(_card(
                key, "Quality check",
                stats=[
                    {"label": "Attendance rate", "value": f"{rate}%"},
                    {"label": "Marked scripts", "value": marking.get("records", 0)},
                    {"label": "Marking average", "value": f"{marking.get('average') or 0}%"},
                ],
                note="" if total else "No register entered today yet.",
            ))
        elif key == "department":
            rows = _safe_rows(
                """
                SELECT COALESCE(class, 'Unassigned') AS class,
                       COUNT(*) AS learners
                  FROM students WHERE is_admin = 0
                 GROUP BY class ORDER BY learners DESC LIMIT 6
                """
            )
            cards.append(_card(
                key, "Classes in the department",
                items=_items(rows, "class", "learners"),
                empty="No classes registered yet",
            ))
        elif key == "my_class_results":
            row = _safe_one(
                """
                SELECT ROUND(AVG(p.score)::numeric, 1) AS average, COUNT(*) AS entries
                  FROM student_performance p
                  JOIN students s ON s.id = p.student_id
                 WHERE s.class = %s
                """,
                (user.get("class") or "",),
            )
            rows = _safe_rows(
                """
                SELECT s.fullname, ROUND(AVG(p.score)::numeric, 1) AS average
                  FROM student_performance p
                  JOIN students s ON s.id = p.student_id
                 WHERE s.class = %s
                 GROUP BY s.fullname ORDER BY average ASC LIMIT 5
                """,
                (user.get("class") or "",),
            )
            cards.append(_card(
                key, "My class results",
                stats=[
                    {"label": "Class average", "value": f"{row.get('average') or 0}%"},
                    {"label": "Results recorded", "value": row.get("entries", 0)},
                ],
                items=_items(rows, "fullname", "average"),
                empty="No results for this class yet",
            ))
        elif key == "my_classes_taught":
            rows = _safe_rows(
                """
                SELECT title, COALESCE(class, stream, 'All classes') AS class,
                       to_char(due_date, 'DD Mon') AS due
                  FROM assignments WHERE teacher_id = %s
                 ORDER BY created_at DESC LIMIT 5
                """,
                (user["id"],),
            )
            row = _safe_one(
                "SELECT COUNT(*) AS total FROM assignments WHERE teacher_id = %s",
                (user["id"],),
            )
            cards.append(_card(
                key, "My classes and work",
                stats=[{"label": "Assignments set", "value": row.get("total", 0)}],
                items=_items(rows, "title", "class", "due"),
                empty="You have not set an assignment yet",
                link={"href": "/study", "label": "Open"},
            ))
        elif key == "my_marking":
            row = _safe_one(
                """
                SELECT COUNT(*) AS records,
                       ROUND(AVG(marks_awarded)::numeric, 1) AS average
                  FROM teacher_marking_records WHERE teacher_id = %s
                """,
                (user["id"],),
            )
            rows = _safe_rows(
                """
                SELECT COALESCE(feedback, 'Marked script') AS feedback,
                       marks_awarded AS marks
                  FROM teacher_marking_records WHERE teacher_id = %s
                 ORDER BY marking_time DESC NULLS LAST LIMIT 4
                """,
                (user["id"],),
            )
            cards.append(_card(
                key, "Marking",
                stats=[
                    {"label": "Scripts marked", "value": row.get("records", 0)},
                    {"label": "Average mark", "value": f"{row.get('average') or 0}%"},
                ],
                items=_items(rows, "feedback", "marks"),
                empty="No scripts marked yet",
            ))
        elif key == "library_loans":
            rows = _safe_rows(
                """
                SELECT COALESCE(d.title, 'Document') AS title,
                       to_char(dl.downloaded_at, 'DD Mon') AS when
                  FROM document_downloads dl
                  LEFT JOIN documents d ON d.id = dl.document_id
                 ORDER BY dl.downloaded_at DESC LIMIT 6
                """
            )
            cards.append(_card(
                key, "Recent loans and downloads",
                items=_items(rows, "title", "when"),
                empty="No document has been borrowed yet",
            ))
        elif key == "front_desk":
            row = _safe_one(
                """
                SELECT (SELECT COUNT(*) FROM students WHERE must_reset_password = 1) AS students,
                       (SELECT COUNT(*) FROM teachers WHERE must_reset_password = 1) AS staff,
                       (SELECT COUNT(*) FROM messages WHERE is_read = 0)          AS unread
                """
            )
            cards.append(_card(
                key, "Front desk",
                stats=[
                    {"label": "New accounts to set up",
                     "value": int(row.get("students") or 0) + int(row.get("staff") or 0)},
                    {"label": "Unread messages", "value": row.get("unread", 0)},
                ],
            ))
        elif key == "teaching_learning":
            row = _safe_one(
                """
                SELECT COUNT(*) AS records,
                       COUNT(DISTINCT teacher_id) AS teachers,
                       ROUND(AVG(marks_awarded)::numeric, 1) AS average
                  FROM teacher_marking_records
                """
            )
            recent = _safe_rows(
                """
                SELECT COALESCE(m.feedback, 'Marked script') AS note,
                       COALESCE(t.fullname, m.teacher_id) AS teacher,
                       to_char(m.marking_time, 'DD Mon') AS "when"
                  FROM teacher_marking_records m
                  LEFT JOIN teachers t ON t.id = m.teacher_id
                 ORDER BY m.marking_time DESC NULLS LAST LIMIT 5
                """
            )
            cards.append(_card(
                key, "Teaching and learning",
                stats=[
                    {"label": "Scripts marked", "value": row.get("records", 0)},
                    {"label": "Teachers marking", "value": row.get("teachers", 0)},
                    {"label": "Marking average", "value": f"{row.get('average') or 0}%"},
                ],
                items=_items(recent, "note", "teacher", "when"),
                empty="No marked script recorded yet",
                note="Counts come from the marking records, not from lesson visits.",
            ))
        elif key == "student_progress":
            row = _safe_one(
                """
                SELECT COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE average >= 50) AS on_track
                  FROM (
                        SELECT p.student_id, AVG(p.score) AS average
                          FROM student_performance p
                          LEFT JOIN students s ON s.id = p.student_id
                         WHERE s.id IS NULL OR s.is_admin = 0
                         GROUP BY p.student_id
                       ) scored
                """
            )
            total = int(row.get("total") or 0)
            on_track = int(row.get("on_track") or 0)
            rate = round(on_track / total * 100) if total else 0
            cards.append(_card(
                key, "Student progress",
                kind="ring",
                ring={"value": rate, "label": "On track",
                      "cap": f"{on_track} of {total} learners" if total else "No results yet"},
                stats=[
                    {"label": "On track (50%+)", "value": on_track},
                    {"label": "Behind", "value": max(0, total - on_track)},
                ],
                note="" if total else "No learner has a recorded result yet.",
            ))
        elif key == "staff_development":
            row = _safe_one(
                f"""
                SELECT (SELECT COUNT(*) FROM teachers WHERE {STAFF_SQL}) AS staff,
                       (SELECT COUNT(DISTINCT teacher_id)
                          FROM teacher_marking_records) AS marking
                """
            )
            cards.append(_card(
                key, "Staff development",
                stats=[
                    {"label": "Staff on record", "value": row.get("staff", 0)},
                    {"label": "Staff who marked work",
                     "value": row.get("marking", 0)},
                ],
                note="There is no CPD attendance table yet, so this panel counts staff records and marking activity only.",
                link={"href": "/admin", "label": "Staff list"},
            ))
        elif key == "key_actions":
            missing = _safe_one(
                """
                SELECT COUNT(*) AS n FROM students s
                 WHERE s.is_admin = 0
                   AND NOT EXISTS (SELECT 1 FROM student_performance p
                                    WHERE p.student_id = s.id)
                """
            )
            owing = _safe_one(
                "SELECT COUNT(*) AS n FROM students "
                "WHERE is_admin = 0 AND payment_status <> 'paid'"
            )
            unread = _safe_one(
                "SELECT COUNT(*) AS n FROM messages WHERE is_read = 0"
            )
            cards.append(_card(
                key, "Key actions",
                items=[
                    {"title": "Learners without any result",
                     "meta": "Open results entry",
                     "badge": int(missing.get("n") or 0)},
                    {"title": "Accounts not settled",
                     "meta": "Open fees",
                     "badge": int(owing.get("n") or 0)},
                    {"title": "Unread messages",
                     "meta": "Open messages",
                     "badge": int(unread.get("n") or 0)},
                ],
                empty="Nothing is waiting for you",
                link={"href": "/admin", "label": "Open console"},
            ))
        elif key == "payments_today":
            row = _safe_one(
                """
                SELECT COUNT(*) AS records,
                       COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0) AS total
                  FROM payments WHERE created_at::date = CURRENT_DATE
                """
            )
            rows = _safe_rows(
                """
                SELECT COALESCE(s.fullname, p.student_id) AS name,
                       p.amount, p.status, to_char(p.created_at, 'DD Mon HH24:MI') AS "when"
                  FROM payments p
                  LEFT JOIN students s ON s.id = p.student_id
                 ORDER BY p.created_at DESC LIMIT 5
                """
            )
            cards.append(_card(
                key, "Payments today",
                stats=[
                    {"label": "Records today", "value": row.get("records", 0)},
                    {"label": "Collected today (UGX)",
                     "value": f"{int(row.get('total') or 0):,}"},
                ],
                items=_items(rows, "name", "when", "amount"),
                empty="No payment recorded today",
                link={"href": "/payment", "label": "Payments"},
            ))
        elif key == "exams_overview":
            row = _safe_one(
                """
                SELECT COUNT(*) AS papers,
                       COUNT(*) FILTER (WHERE is_published = 1) AS published
                  FROM exams
                """
            )
            rows = _safe_rows(
                """
                SELECT exam_name, COALESCE(subject, '') AS subject,
                       COALESCE(exam_type, '') AS kind
                  FROM exams ORDER BY created_at DESC LIMIT 5
                """
            )
            cards.append(_card(
                key, "Examinations",
                stats=[
                    {"label": "Exam papers", "value": row.get("papers", 0)},
                    {"label": "Published", "value": row.get("published", 0)},
                ],
                items=_items(rows, "exam_name", "subject", "kind"),
                empty="No exam paper created yet",
            ))
        elif key == "missing_marks":
            row = _safe_one(
                """
                SELECT COUNT(*) AS n FROM students s
                 WHERE s.is_admin = 0
                   AND NOT EXISTS (SELECT 1 FROM student_performance p
                                    WHERE p.student_id = s.id)
                """
            )
            rows = _safe_rows(
                """
                SELECT s.fullname, COALESCE(s.class, '') AS class
                  FROM students s
                 WHERE s.is_admin = 0
                   AND NOT EXISTS (SELECT 1 FROM student_performance p
                                    WHERE p.student_id = s.id)
                 ORDER BY lower(s.fullname) LIMIT 6
                """
            )
            cards.append(_card(
                key, "Missing marks",
                stats=[{"label": "Learners with no result", "value": row.get("n", 0)}],
                items=_items(rows, "fullname", "class"),
                empty="Every learner has at least one result",
            ))
        elif key == "discipline":
            row = _safe_one(
                "SELECT COUNT(*) AS n FROM attendance "
                "WHERE status = 'absent' AND date >= CURRENT_DATE - 6"
            )
            rows = _safe_rows(
                """
                SELECT s.fullname, COALESCE(s.class, '') AS class, COUNT(*) AS misses
                  FROM attendance a JOIN students s ON s.id = a.student_id
                 WHERE a.status = 'absent' AND a.date >= CURRENT_DATE - 6
                 GROUP BY s.fullname, s.class
                 ORDER BY misses DESC LIMIT 6
                """
            )
            cards.append(_card(
                key, "Discipline follow-up",
                stats=[{"label": "Absences this week", "value": row.get("n", 0)}],
                items=_items(rows, "fullname", "class", "misses"),
                empty="No absence recorded this week",
                note="Built from the class register. A separate discipline case register does not exist yet.",
            ))
        elif key == "house_summary":
            rows = _safe_rows(
                """
                SELECT COALESCE(NULLIF(stream, ''), 'Unassigned') AS house,
                       COUNT(*) AS learners,
                       COUNT(*) FILTER (WHERE payment_status = 'paid') AS paid
                  FROM students WHERE is_admin = 0
                 GROUP BY stream ORDER BY learners DESC LIMIT 6
                """
            )
            cards.append(_card(
                key, "Houses and streams",
                stats=[{"label": "Groups", "value": len(rows)}],
                items=_items(rows, "house", "learners", "paid"),
                empty="No stream recorded on the student list",
            ))
        elif key == "my_children":
            rows = _safe_rows(
                """
                SELECT fullname, COALESCE(class, '') AS class,
                       COALESCE(payment_status, '') AS fees
                  FROM students
                 WHERE is_admin = 0 AND lower(guardian_username) = lower(%s)
                 ORDER BY lower(fullname)
                """,
                (user["username"],),
            )
            cards.append(_card(
                key, "My children",
                stats=[{"label": "Linked learners", "value": len(rows)}],
                items=_items(rows, "fullname", "class", "fees"),
                empty="The school has not linked a learner to this account yet",
            ))
        elif key == "child_progress":
            row = _safe_one(
                """
                SELECT COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE a.status = 'present') AS present
                  FROM attendance a JOIN students s ON s.id = a.student_id
                 WHERE s.is_admin = 0 AND lower(s.guardian_username) = lower(%s)
                """,
                (user["username"],),
            )
            rows = _safe_rows(
                """
                SELECT COALESCE(s.fullname, p.student_id) AS name,
                       ROUND(AVG(p.score)::numeric, 1) AS average
                  FROM student_performance p
                  JOIN students s ON s.id = p.student_id
                 WHERE lower(s.guardian_username) = lower(%s)
                 GROUP BY s.fullname, p.student_id
                 ORDER BY lower(COALESCE(s.fullname, p.student_id)) LIMIT 6
                """,
                (user["username"],),
            )
            total = int(row.get("total") or 0)
            rate = round(int(row.get("present") or 0) / total * 100) if total else 0
            cards.append(_card(
                key, "Attendance and results",
                kind="ring",
                ring={"value": rate, "label": "Attendance",
                      "cap": f"{int(row.get('present') or 0)} of {total} days" if total else "No register yet"},
                stats=[{"label": "Results recorded", "value": len(rows)}],
                items=_items(rows, "name", "average"),
                note="" if total else "No attendance register for your child yet.",
            ))
        elif key == "child_fees":
            row = _safe_one(
                """
                SELECT COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'paid'), 0) AS paid,
                       COUNT(*) FILTER (WHERE p.status = 'pending') AS pending
                  FROM payments p JOIN students s ON s.id = p.student_id
                 WHERE lower(s.guardian_username) = lower(%s)
                """,
                (user["username"],),
            )
            rows = _safe_rows(
                """
                SELECT fullname, COALESCE(payment_status, 'unknown') AS status
                  FROM students
                 WHERE is_admin = 0 AND lower(guardian_username) = lower(%s)
                 ORDER BY lower(fullname)
                """,
                (user["username"],),
            )
            cards.append(_card(
                key, "School fees",
                stats=[
                    {"label": "Paid (UGX)", "value": f"{int(row.get('paid') or 0):,}"},
                    {"label": "Pending payments", "value": row.get("pending", 0)},
                ],
                items=_items(rows, "fullname", "status"),
                empty="No fee record for this account yet",
            ))
        elif key == "audio_library":
            row = _safe_one("SELECT COUNT(*) AS n FROM audio_files")
            rows = _safe_rows(
                """
                SELECT COALESCE(filename, 'Audio') AS title, COALESCE(audio_type, '') AS kind,
                       to_char(created_at, 'DD Mon') AS "when"
                  FROM audio_files ORDER BY created_at DESC LIMIT 5
                """
            )
            cards.append(_card(
                key, "Audio library",
                stats=[{"label": "Audio files", "value": row.get("n", 0)}],
                items=_items(rows, "title", "kind", "when"),
                empty="No audio file uploaded yet",
            ))
        else:
            cards.append(_card(key, key.replace("_", " ").title(), items=[]))

    return cards


@dashboard_api.route("/api/dashboard", methods=["GET"])
@login_required
def dashboard():
    """The signed-in user's dashboard: identity, role and its panels."""
    user = current_user()
    return jsonify({
        "success": True,
        "user": {
            "id": user["id"],
            "fullname": user["fullname"],
            "username": user["username"],
            "role": user["role"],
            "role_title": user["role_title"],
            "group": group_of(user["role"]),
            "class": user.get("class"),
            "photo": user.get("photo"),
            "onboarding_required": user["must_reset_password"],
            "terms_required": not terms.has_accepted(user),
        },
        "hero": _hero(user),
        "cards": _build_cards(cards_for(user["role"]), user),
        "wellbeing": wellbeing.status(),
        "night_bypass": can(user["role"], "system.configure"),
        "generated_at": db.scalar("SELECT now()"),
    })
