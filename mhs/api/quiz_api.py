"""
Quiz API with server-side grading.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Serve quiz questions without their answers, then mark submissions on
         the server.

The old implementation trusted a `correct` flag sent by the browser, which
meant any student could score 100%. Here the client sends only its chosen
answers; the correct answers never leave the server until after marking.
"""

from __future__ import annotations

import json

from flask import Blueprint, jsonify, request

from .. import db
from ..auth import current_user, login_required, onboarding_complete_required
from ..security import clean_text, is_same_origin

quiz_api = Blueprint("quiz_api", __name__)


def _parse_options(raw) -> list[str]:
    """Options may be stored as JSON, as a pipe-separated string, or as text."""
    if isinstance(raw, list):
        return [str(item) for item in raw]
    if not raw:
        return []
    text = str(raw)
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return [str(item) for item in parsed]
    except (ValueError, TypeError):
        pass
    for separator in ("|", "\n", ";"):
        if separator in text:
            return [part.strip() for part in text.split(separator) if part.strip()]
    return [text]


@quiz_api.route("/api/quiz/subjects", methods=["GET"])
@login_required
def quiz_subjects():
    rows = db.query(
        "SELECT subject, COUNT(*) AS questions FROM quiz_questions "
        "GROUP BY subject ORDER BY subject"
    )
    return jsonify({"success": True, "subjects": rows})


@quiz_api.route("/api/quiz/questions", methods=["GET"])
@login_required
def quiz_questions():
    """Questions for one subject, without the answer key."""
    subject = clean_text(request.args.get("subject"), 80)
    limit = min(max(int(request.args.get("limit", 10)), 1), 50)
    if not subject:
        return jsonify({"success": False, "message": "Choose a subject"}), 400

    rows = db.query(
        """
        SELECT id, subject, question, options, difficulty
          FROM quiz_questions
         WHERE lower(subject) = lower(%s)
         ORDER BY random() LIMIT %s
        """,
        (subject, limit),
    )
    questions = [
        {
            "id": row["id"],
            "subject": row["subject"],
            "question": row["question"],
            "options": _parse_options(row["options"]),
            "difficulty": row["difficulty"],
        }
        for row in rows
    ]
    return jsonify({"success": True, "questions": questions, "count": len(questions)})


@quiz_api.route("/api/quiz/submit", methods=["POST"])
@login_required
@onboarding_complete_required
def quiz_submit():
    """
    Mark a completed quiz.

    Body: {"subject": "Biology", "answers": [{"question_id": 1, "answer": "..."}]}
    """
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    data = request.get_json(silent=True) or {}
    subject = clean_text(data.get("subject"), 80)
    answers = data.get("answers")
    if not subject or not isinstance(answers, list) or not answers:
        return jsonify({"success": False, "message": "No answers submitted"}), 400
    if len(answers) > 100:
        return jsonify({"success": False, "message": "Too many answers"}), 400

    ids = []
    chosen: dict[int, str] = {}
    for item in answers:
        if not isinstance(item, dict):
            continue
        try:
            question_id = int(item.get("question_id"))
        except (TypeError, ValueError):
            continue
        ids.append(question_id)
        chosen[question_id] = clean_text(item.get("answer"), 500)

    if not ids:
        return jsonify({"success": False, "message": "No valid answers submitted"}), 400

    rows = db.query(
        "SELECT id, question, correct_answer, explanation FROM quiz_questions "
        "WHERE id = ANY(%s)",
        (ids,),
    )

    results = []
    correct_count = 0
    weaknesses: list[str] = []
    for row in rows:
        given = chosen.get(row["id"], "")
        expected = str(row["correct_answer"] or "").strip()
        is_correct = given.strip().lower() == expected.lower()
        if is_correct:
            correct_count += 1
        else:
            weaknesses.append(row["question"][:120])
        results.append({
            "question_id": row["id"],
            "question": row["question"],
            "your_answer": given,
            "correct_answer": expected,
            "correct": is_correct,
            "explanation": row["explanation"],
        })

    total = len(results)
    score = round((correct_count / total) * 100, 1) if total else 0.0
    user = current_user()

    db.execute(
        """
        INSERT INTO student_performance (student_id, subject, score, weaknesses)
        VALUES (%s, %s, %s, %s)
        """,
        # weaknesses is a JSON column, so store a JSON list.
        (user["id"], subject, score, json.dumps(weaknesses[:20])),
    )

    return jsonify({
        "success": True,
        "score": score,
        "correct": correct_count,
        "total": total,
        "results": results,
        "message": f"You scored {score}% ({correct_count}/{total})",
    })


@quiz_api.route("/api/quiz/history", methods=["GET"])
@login_required
def quiz_history():
    user = current_user()
    rows = db.query(
        """
        SELECT subject, score, created_at FROM student_performance
         WHERE student_id = %s ORDER BY created_at DESC LIMIT 50
        """,
        (user["id"],),
    )
    return jsonify({"success": True, "history": rows})
