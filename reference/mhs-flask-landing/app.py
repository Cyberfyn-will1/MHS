"""Mengo Hub landing page — Flask. Drop `app.py` routes into your existing app (or run as-is).

    pip install flask
    python app.py          # http://127.0.0.1:5000
"""
from flask import Flask, render_template

app = Flask(__name__, static_folder="static", template_folder="templates")

# Safe demonstration data (no real student records). Swap for DB queries later.
TIMETABLE = [
    {"time": "08:00", "subject": "Mathematics", "teacher": "Mr. Ssemakula", "room": "B12"},
    {"time": "09:00", "subject": "Physics", "teacher": "Ms. Nakato", "room": "Lab 2"},
    {"time": "10:00", "subject": "English", "teacher": "Mrs. Kizza", "room": "A4"},
    {"time": "11:20", "subject": "Chemistry", "teacher": "Mr. Lubega", "room": "Lab 1"},
    {"time": "12:20", "subject": "History", "teacher": "Ms. Namuli", "room": "C3"},
    {"time": "14:00", "subject": "Computer Studies", "teacher": "Mr. Okello", "room": "ICT"},
]
UPDATES = [
    {"title": "Sports day", "date": "Fri", "body": "Sports day is on Friday at 2:00 PM — main field."},
    {"title": "Library hours", "date": "Mon", "body": "Library now open until 6:30 PM on weekdays."},
    {"title": "Mid-term exams", "date": "Next wk", "body": "Timetable released on the Updates page."},
]
FEATURES = [
    {"icon": "📚", "title": "Assignments", "desc": "View and submit assignments"},
    {"icon": "📅", "title": "Timetable", "desc": "Check class schedule"},
    {"icon": "💬", "title": "Chat Teachers", "desc": "Consult with teachers"},
    {"icon": "📝", "title": "Updates", "desc": "School news & updates"},
]
STATS = [
    {"id": "stat-1", "label": "Students", "value": "1,240", "hint": "Active this term", "tone": "blue", "copy_from": None},
    {"id": None, "label": "Teachers", "value": "86", "hint": "Across 14 departments", "tone": "purple", "copy_from": "#stat-1"},
    {"id": None, "label": "Classes", "value": "42", "hint": "S1 – S6 streams", "tone": "green", "copy_from": None},
    {"id": None, "label": "Assignments", "value": "318", "hint": "Submitted this week", "tone": "amber", "copy_from": None},
]
ABOUT = [
    ("Student dashboard", "Assignments, timetable, subjects, updates and messages."),
    ("Teacher tools", "Assignment creation, marking, chat groups and announcements."),
    ("Administration", "Accounts, payments, certificates, audit logs and system health."),
]
NAV = [("/", "Home"), ("/features", "Features"), ("/pricing", "Pricing"), ("/faq", "FAQ"),
       ("/dashboard-modern", "Dashboard"), ("/admin", "Admin")]


@app.route("/")
def home():
    return render_template("index.html", active="/", nav=NAV, timetable=TIMETABLE,
                           updates=UPDATES, features=FEATURES, stats=STATS, about=ABOUT)


# Your existing routes (features, pricing, faq, dashboard-modern, login, admin, teacher-chat,
# feedback) stay as they are — the cube and nav already point at those paths.

if __name__ == "__main__":
    app.run(debug=True)
