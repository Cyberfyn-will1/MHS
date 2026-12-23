"""Interactive tutor endpoints and learner-owned milestone tracking."""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from .. import db
from ..auth import current_user, login_required
from ..cache import get_cache
from ..security import clean_text, is_same_origin
from ..services import ai_local

tutor_api = Blueprint("tutor_api", __name__)
PHASES = {"foundation", "practice", "mastery"}
MILESTONES = {"lesson_started", "concept_understood", "practice_completed", "mastery_checked"}


@tutor_api.route("/api/tutor/status", methods=["GET"])
@login_required
def tutor_status():
    return jsonify({"success": True, **ai_local.status()})


@tutor_api.route("/api/tutor/teach", methods=["POST"])
@login_required
def tutor_teach():
    """Teach from a supplied, verified curriculum summary; AI is optional."""
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    user = current_user()
    allowed, retry = get_cache().hit(f"tutor:{user['id']}", 20, 3600)
    if not allowed:
        response = jsonify({"success": False, "message": "Tutor limit reached for this hour."})
        response.headers["Retry-After"] = str(retry)
        return response, 429
    data = request.get_json(silent=True) or {}
    subject = clean_text(data.get("subject"), 80)
    topic = clean_text(data.get("topic"), 160)
    context = clean_text(data.get("verified_summary"), 5000)
    question = clean_text(data.get("question"), 1200)
    if not subject or not topic or not context or not question:
        return jsonify({"success": False, "message": "Choose a subject and topic, provide its verified summary, and ask a question."}), 400
    prompt = (
        "You are the Mengo Hub School learning tutor for secondary-school learners. "
        "Teach safely, patiently, and age-appropriately. Use ONLY the verified source "
        "summary below for factual claims. If it does not contain the answer, say what "
        "is missing instead of inventing facts. Explain one step at a time, ask one "
        "short checking question, and do not give dangerous instructions. Do not ask "
        "for personal information.\n\n"
        f"Subject: {subject}\nTopic: {topic}\n"
        f"Verified curriculum summary:\n{context}\n\nLearner question: {question}"
    )
    result = ai_local.chat(prompt)
    if not result.get("ok"):
        return jsonify({"success": False, "code": "ai_unavailable",
                        "message": "The offline tutor is unavailable on this server. Your lesson progress can still be saved."}), 503
    return jsonify({"success": True, "reply": result["reply"]})


@tutor_api.route("/api/tutor/milestones", methods=["GET"])
@login_required
def list_milestones():
    user = current_user()
    rows = db.query(
        """SELECT subject, topic, phase, milestone_key, achieved_at
             FROM learning_milestones WHERE user_id=%s
             ORDER BY achieved_at DESC LIMIT 100""",
        (user["id"],),
    )
    return jsonify({"success": True, "milestones": rows})


@tutor_api.route("/api/tutor/milestones", methods=["POST"])
@login_required
def save_milestone():
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    user = current_user()
    data = request.get_json(silent=True) or {}
    subject = clean_text(data.get("subject"), 80)
    topic = clean_text(data.get("topic"), 160)
    phase = clean_text(data.get("phase"), 20)
    key = clean_text(data.get("milestone_key"), 40)
    if not subject or not topic or phase not in PHASES or key not in MILESTONES:
        return jsonify({"success": False, "message": "Invalid learning milestone."}), 400
    db.execute(
        """INSERT INTO learning_milestones (user_id, subject, topic, phase, milestone_key)
           VALUES (%s,%s,%s,%s,%s) ON CONFLICT (user_id,subject,topic,milestone_key) DO NOTHING""",
        (user["id"], subject, topic, phase, key),
    )
    return jsonify({"success": True, "saved": True})
