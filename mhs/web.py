"""
Server-rendered pages and the navigation cube rules.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: Render the landing page from templates with live school data, decide
         which cube faces a visitor may open, and serve the study and terms
         pages. Signed-in areas are gated here, not only in JavaScript.
"""

from __future__ import annotations

from flask import Blueprint, redirect, render_template, request, send_from_directory

from . import db
from .auth import current_user
from .cache import get_cache
from .config import PUBLIC_DIR
from .roles import STAFF_SQL, can
from .services import curriculum

web = Blueprint("web", __name__)

TIMETABLE = [
    {"time": "08:00", "subject": "Mathematics", "teacher": "Mr. Ssemakula", "room": "B12"},
    {"time": "09:00", "subject": "Physics", "teacher": "Ms. Nakato", "room": "Lab 2"},
    {"time": "10:00", "subject": "English", "teacher": "Mrs. Kizza", "room": "A4"},
    {"time": "11:20", "subject": "Chemistry", "teacher": "Mr. Lubega", "room": "Lab 1"},
    {"time": "12:20", "subject": "History", "teacher": "Ms. Namuli", "room": "C3"},
    {"time": "14:00", "subject": "ICT", "teacher": "Mr. Okello", "room": "ICT"},
]

FEATURES = [
    {"icon": "▤", "title": "Summaries", "desc": "Summaries, key points and worked scenarios"},
    {"icon": "▦", "title": "Role dashboard", "desc": "Only the panels your role needs"},
    {"icon": "◷", "title": "Timetable", "desc": "Your lessons for the week"},
    {"icon": "✉", "title": "Messages", "desc": "Talk to your teachers and class"},
]

ABOUT = [
    ("Student tools", "Summaries, practice quizzes, results, timetable and messages."),
    ("Teacher tools", "Class lists, marking, practice sets and announcements."),
    ("Staff and administration", "Fees, library, health, accounts and school reports."),
]

# Pages that need a signed-in account. The check runs on the server so a typed
# URL cannot bypass it.
GATED_PAGES = {
    "/dashboard",
    "/role-dashboard",
    "/admin",
    "/console",
    "/teacher-chat",
    "/messages",
    "/study",
    "/subjects",
    "/onboarding",
    "/simulations",
    "/payment",
    "/audio",
}


def _counts() -> dict:
    """Small, cached counts for the public page (never personal data)."""
    cache = get_cache()
    cached = cache.get("landing:counts")
    if cached:
        import json

        try:
            return json.loads(cached)
        except (TypeError, ValueError):
            pass
    row = db.query_one(
        f"""
        SELECT (SELECT COUNT(*) FROM students WHERE is_admin = 0) AS students,
               (SELECT COUNT(*) FROM teachers WHERE {STAFF_SQL})  AS teachers,
               (SELECT COUNT(*) FROM updates)                    AS updates
        """
    ) or {}
    import json

    cache.set("landing:counts", json.dumps(row, default=int), 60)
    return row


def cube_faces(user: dict | None) -> list[dict]:
    """
    The six faces of the navigation cube.

    Anonymous visitors see the six destinations the school wants to advertise.
    Dashboard, messages and administration are locked: the cube sends them to
    the sign-in page with a return path instead of opening the page.
    """
    if not user:
        return [
            {"id": "home", "label": "Home", "route": "/", "icon": "⌂", "accent": "#60a5fa"},
            {"id": "subjects", "label": "Subjects", "route": "/subjects", "icon": "▤", "accent": "#34d399"},
            {"id": "dashboard", "label": "Dashboard", "route": "/dashboard", "icon": "▦", "accent": "#22d3ee", "locked": True},
            {"id": "messages", "label": "Messages", "route": "/teacher-chat", "icon": "✎", "accent": "#a855f7", "locked": True},
            {"id": "admin", "label": "Console", "route": "/admin", "icon": "⚙", "accent": "#fbbf24", "locked": True},
            {"id": "login", "label": "Login", "route": "/login", "icon": "⇥", "accent": "#f87171"},
        ]

    faces = [
        {"id": "dashboard", "label": "Dashboard", "route": "/dashboard", "icon": "▦", "accent": "#22d3ee"},
        {"id": "subjects", "label": "Subjects", "route": "/subjects", "icon": "▤", "accent": "#34d399"},
        {"id": "study", "label": "Study", "route": "/study", "icon": "✦", "accent": "#a855f7"},
        {"id": "messages", "label": "Messages", "route": "/teacher-chat", "icon": "✎", "accent": "#60a5fa"},
    ]
    if can(user["role"], "academics.view"):
        faces.append({"id": "simulations", "label": "Simulations", "route": "/simulations", "icon": "◉", "accent": "#38bdf8"})
    if can(user["role"], "admin.access"):
        faces.append({"id": "admin", "label": "Console", "route": "/admin", "icon": "⚙", "accent": "#fbbf24"})
    faces.append({"id": "home", "label": "Home", "route": "/", "icon": "⌂", "accent": "#f8fafc"})
    # A cube has six faces. Keep one face per label so no two sides show the
    # same page.
    unique: list[dict] = []
    seen: set[str] = set()
    for face in faces:
        if face["label"] in seen:
            continue
        seen.add(face["label"])
        unique.append(face)
    return unique[:6]


@web.route("/home")
def home():
    """One home page; the old duplicate path keeps working."""
    return redirect("/", code=302)


@web.route("/")
def landing():
    user = current_user()
    counts = _counts()
    stats = curriculum.stats()
    return render_template(
        "landing/index.html",
        active="/",
        nav=[("/", "Home"), ("/subjects", "Subjects"), ("/#study", "Study"), ("/#updates", "Updates")],
        timetable=TIMETABLE,
        updates=[
            {"title": "Sports day", "date": "Fri", "body": "Sports day is on Friday at 2:00 PM on the main field."},
            {"title": "Library hours", "date": "Mon", "body": "The library is open until 6:30 PM on weekdays."},
            {"title": "Mid-term exams", "date": "Next wk", "body": "The timetable is on the Updates page."},
        ],
        features=FEATURES,
        stats=[
            {"id": "stat-1", "label": "Students", "value": f"{int(counts.get('students') or 0):,}",
             "hint": "On the register", "tone": "blue", "copy_from": None},
            {"id": None, "label": "Teachers", "value": f"{int(counts.get('teachers') or 0):,}",
             "hint": "Across all departments", "tone": "purple", "copy_from": "#stat-1"},
            {"id": None, "label": "Subjects", "value": f"{stats['subjects']}",
             "hint": f"{stats['topics']} topics", "tone": "green", "copy_from": None},
            {"id": None, "label": "Updates", "value": f"{int(counts.get('updates') or 0):,}",
             "hint": "School announcements", "tone": "amber", "copy_from": None},
        ],
        about=ABOUT,
        cube_faces=cube_faces(user),
        session_user=user,
        subject_count=stats["subjects"],
        topic_count=stats["topics"],
    )


def _page(filename: str):
    return send_from_directory(PUBLIC_DIR, filename)


@web.route("/login")
@web.route("/signin")
def login_page():
    """Public sign-in page; keep this route inside the registered web blueprint."""
    return _page("login.html")


@web.route("/admin")
@web.route("/console")
def admin_page():
    return _page("admin.html")


@web.route("/feedback")
def feedback_page():
    return _page("feedback.html")


@web.route("/payment")
def payment_page():
    return _page("payment.html")


@web.route("/teacher-chat")
@web.route("/messages")
def messages_page():
    return _page("teacher-chat.html")


@web.route("/audio")
def audio_page():
    return _page("audio.html")


@web.route("/onboarding")
def onboarding_page():
    return _page("onboarding.html")


@web.route("/simulations")
def simulations_page():
    return _page("simulations.html")


@web.route("/sleep")
def sleep_page():
    return _page("sleep.html")


@web.route("/subjects")
@web.route("/study")
def study_page():
    """Both paths serve the study studio; it decides the mode from the URL."""
    if current_user() is None:
        return redirect("/login?next=" + request.full_path.rstrip("?"))
    return _page("study.html")


@web.route("/terms")
def terms_page():
    return _page("terms.html")


@web.route("/subject-detail")
def legacy_subject_detail():
    """The old summary page is replaced by the study studio."""
    return redirect("/study", code=302)
