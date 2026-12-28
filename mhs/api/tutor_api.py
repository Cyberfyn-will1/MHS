"""Interactive tutor endpoints and learner-owned milestone tracking."""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from .. import db
from ..auth import current_user, login_required
from ..cache import get_cache
from ..security import clean_text, is_same_origin
from ..services import ai_local, curriculum

tutor_api = Blueprint("tutor_api", __name__)
PHASES = {"foundation", "practice", "mastery"}
MILESTONES = {"lesson_started", "concept_understood", "practice_completed", "mastery_checked"}
MILESTONE_PHASES = {
    "lesson_started": "foundation",
    "concept_understood": "foundation",
    "practice_completed": "practice",
    "mastery_checked": "mastery",
}
MILESTONE_PREREQUISITES = {
    "lesson_started": None,
    "concept_understood": "lesson_started",
    "practice_completed": "concept_understood",
    "mastery_checked": "practice_completed",
}


def milestone_progression(milestone_key: str, completed_keys) -> dict:
    """Return the server-owned phase and prerequisite decision for a milestone."""
    if milestone_key not in MILESTONE_PHASES:
        return {"phase": None, "required": None, "allowed": False}
    completed = set(completed_keys or ())
    required = MILESTONE_PREREQUISITES[milestone_key]
    return {
        "phase": MILESTONE_PHASES[milestone_key],
        "required": required,
        "allowed": milestone_key in completed or required is None or required in completed,
    }


def _is_known_curriculum_topic(subject_name: str, topic_title: str) -> bool:
    """Only record progress against a subject/topic pair in the local topic bank."""
    for subject in curriculum.list_subjects():
        if subject.get("name") != subject_name:
            continue
        record = curriculum.get_subject(subject.get("slug", ""))
        if record and any(
            item.get("title") == topic_title for item in record.get("topics", [])
        ):
            return True
    return False


@tutor_api.route("/api/tutor/status", methods=["GET"])
@login_required
def tutor_status():
    return jsonify({"success": True, **ai_local.status()})


@tutor_api.route("/api/tutor/teach", methods=["POST"])
@login_required
def tutor_teach():
    """Teach from a topic loaded server-side from the MHS topic bank."""
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403
    user = current_user()
    allowed, retry = get_cache().hit(f"tutor:{user['id']}", 20, 3600)
    if not allowed:
        response = jsonify({"success": False, "message": "Tutor limit reached for this hour."})
        response.headers["Retry-After"] = str(retry)
        return response, 429
    data = request.get_json(silent=True) or {}
    slug = clean_text(data.get("subject_slug"), 80)
    class_level = clean_text(data.get("class_level"), 3).upper()
    topic_id = clean_text(data.get("topic_id"), 120)
    question = clean_text(data.get("question"), 1200)
    if not slug or class_level not in curriculum.LEVELS or not topic_id or not question:
        return jsonify({"success": False, "message": "Choose a class, subject and topic, then ask a question."}), 400
    detail = curriculum.subject_detail(slug, class_level)
    if not detail:
        return jsonify({"success": False, "message": "Subject not found."}), 404
    topic = next((item for item in detail["topics"] if item.get("id") == topic_id), None)
    if not topic:
        return jsonify({"success": False, "message": "That topic is not available in the selected class."}), 404

    summary = (
        f"Topic: {topic['title']} ({topic['class']})\n"
        f"Summary: {topic['summary']}\n"
        f"Key points: {', '.join(topic.get('keyPoints') or [])}\n"
        f"Rule: {topic.get('rule', {}).get('label', '')} — {topic.get('rule', {}).get('expr', '')}\n"
        f"Worked solution: {topic.get('solution', '')}\n"
        f"Exam pitfall: {topic.get('pitfall', '')}\n"
        f"Steps: " + " ".join(step.get("text", "") for step in topic.get("steps", []))
    )[:5000]
    prompt = (
        "You are the Mengo Hub School learning tutor for secondary-school learners. "
        "Use ONLY the supplied MHS topic-bank material for factual claims. This material "
        "is not independently certified as a complete official NCDC syllabus. If the "
        "material does not answer the question, say what is missing instead of inventing "
        "facts. Explain one step at a time, ask one short checking question, and use "
        "age-appropriate language. Do not ask for personal information.\n\n"
        f"Subject: {detail['name']}\nClass: {class_level}\n{summary}\n"
        f"Learner question: {question}"
    )
    result = ai_local.chat(prompt)
    if not result.get("ok"):
        return jsonify({
            "success": False, "code": "ai_unavailable",
            "topic": {"title": topic["title"], "summary": topic["summary"],
                      "keyPoints": topic.get("keyPoints") or []},
            "message": "The AI tutor is unavailable. You can still revise this topic summary and record your learning milestones."
        }), 503
    return jsonify({"success": True, "reply": result["reply"],
                    "topic": {"title": topic["title"], "summary": topic["summary"]}})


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
    if not subject or not topic or key not in MILESTONE_PHASES:
        return jsonify({"success": False, "message": "Invalid learning milestone."}), 400
    expected_phase = MILESTONE_PHASES[key]
    if phase != expected_phase:
        return jsonify({
            "success": False,
            "code": "milestone_phase_mismatch",
            "message": "The milestone phase does not match the learning path.",
        }), 400
    if not _is_known_curriculum_topic(subject, topic):
        return jsonify({
            "success": False,
            "code": "curriculum_topic_not_found",
            "message": "Choose a subject and topic from the MHS study catalogue.",
        }), 404

    existing = db.query(
        """SELECT milestone_key FROM learning_milestones
             WHERE user_id=%s AND subject=%s AND topic=%s""",
        (user["id"], subject, topic),
    )
    completed = {row["milestone_key"] for row in existing}
    progression = milestone_progression(key, completed)
    if not progression["allowed"]:
        return jsonify({
            "success": False,
            "code": "milestone_prerequisite_missing",
            "required": progression["required"],
            "message": "Complete the previous learning step before recording this milestone.",
        }), 409

    db.execute(
        """INSERT INTO learning_milestones (user_id, subject, topic, phase, milestone_key)
           VALUES (%s,%s,%s,%s,%s) ON CONFLICT (user_id,subject,topic,milestone_key) DO NOTHING""",
        (user["id"], subject, topic, progression["phase"], key),
    )
    return jsonify({"success": True, "saved": True})
