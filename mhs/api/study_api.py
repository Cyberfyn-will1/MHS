"""
Study studio API: subjects, summaries, quiz generation and marking.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: Serve the UNEB-aligned topic bank to signed-in learners, and mark
         practice on the server. The browser never receives a correct answer
         before it submits, and every result is stored against the learner.
"""

from __future__ import annotations

import json

from flask import Blueprint, jsonify, request

from .. import db
from ..auth import current_user, login_required, onboarding_complete_required
from ..security import clean_text, is_same_origin
from ..services import curriculum, learning_resources

study_api = Blueprint("study_api", __name__)


@study_api.route("/api/study/subjects", methods=["GET"])
@login_required
def subjects():
    class_level = clean_text(request.args.get("class"), 3).upper() or None
    query = clean_text(request.args.get("q"), 60)
    rows = curriculum.list_subjects(class_level, query)
    return jsonify({"success": True, "subjects": rows, "count": len(rows),
                    "levels": curriculum.LEVELS, "stats": curriculum.stats()})


@study_api.route("/api/study/subject/<slug>", methods=["GET"])
@login_required
def subject(slug):
    class_level = clean_text(request.args.get("class"), 3).upper() or None
    detail = curriculum.subject_detail(clean_text(slug, 80), class_level)
    if not detail:
        return jsonify({"success": False, "message": "Subject not found"}), 404
    return jsonify({"success": True, "subject": detail})


@study_api.route("/api/study/search", methods=["GET"])
@login_required
def search():
    query = clean_text(request.args.get("q"), 60)
    return jsonify({"success": True, "results": curriculum.search(query)})


@study_api.route("/api/study/resources", methods=["GET"])
@login_required
def resources():
    """Return only reviewed educational links, with optional topic filters."""
    subject_name = clean_text(request.args.get("subject"), 80)
    level = clean_text(request.args.get("level"), 3).upper()
    topic = clean_text(request.args.get("topic"), 160)
    if level and level not in curriculum.LEVELS:
        return jsonify({"success": False, "message": "Choose a class from S1 to S6."}), 400
    items = learning_resources.list_resources(subject_name, level, topic)
    return jsonify({"success": True, "resources": items, "count": len(items)})


@study_api.route("/api/study/quiz", methods=["POST"])
@login_required
@onboarding_complete_required
def start_quiz():
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    data = request.get_json(silent=True) or {}
    slug = clean_text(data.get("subject"), 80)
    class_level = (clean_text(data.get("class"), 3) or "").upper() or None
    try:
        limit = min(max(int(data.get("limit", 6)), 3), 12)
    except (TypeError, ValueError):
        limit = 6

    quiz = curriculum.build_quiz(slug, class_level, limit)
    if not quiz:
        return jsonify({"success": False, "message": "Choose a subject with topics"}), 400

    user = current_user()
    curriculum.store_quiz(user["id"], quiz)

    # The key stays in the cache; only questions travel to the browser.
    quiz.pop("key", None)
    quiz.pop("answers", None)
    return jsonify({"success": True, "quiz": quiz})


@study_api.route("/api/study/quiz/submit", methods=["POST"])
@login_required
@onboarding_complete_required
def submit_quiz():
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    data = request.get_json(silent=True) or {}
    quiz_id = clean_text(data.get("quizId"), 120)
    answers = data.get("answers")
    if not quiz_id or not isinstance(answers, list) or not answers or len(answers) > 40:
        return jsonify({"success": False, "message": "No answers submitted"}), 400

    user = current_user()
    key = curriculum.load_quiz_key(user["id"], quiz_id)
    if not key:
        return jsonify({
            "success": False,
            "message": "This quiz has expired. Start a new practice set.",
            "code": "quiz_expired",
        }), 410

    marked = curriculum.mark_quiz(quiz_id, answers, key)
    subject_name = clean_text(data.get("subject"), 80) or quiz_id.rsplit("-", 1)[0]

    if marked["total"]:
        # weaknesses is a JSON column: store the list, not a joined string.
        db.execute(
            """
            INSERT INTO student_performance (student_id, subject, score, weaknesses)
            VALUES (%s, %s, %s, %s)
            """,
            (user["id"], subject_name, marked["score"],
             json.dumps(marked["weaknesses"][:20])),
        )

    return jsonify({
        "success": True,
        "score": marked["score"],
        "correct": marked["correct"],
        "total": marked["total"],
        "results": marked["results"],
        "message": f"You scored {marked['score']}% ({marked['correct']}/{marked['total']})",
    })


@study_api.route("/api/study/progress", methods=["GET"])
@login_required
def progress():
    user = current_user()
    rows = db.query(
        """
        SELECT subject, score, created_at
          FROM student_performance
         WHERE student_id = %s
         ORDER BY created_at DESC
         LIMIT 12
        """,
        (user["id"],),
    )
    average = db.scalar(
        "SELECT ROUND(AVG(score)::numeric, 1) FROM student_performance WHERE student_id = %s",
        (user["id"],),
    )
    return jsonify({"success": True, "history": rows, "average": average})
