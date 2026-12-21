"""
Offline AI API.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Expose the local GGUF model over HTTP, rate limited per user.
"""

from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..auth import current_user, login_required
from ..cache import get_cache
from ..security import clean_text, is_same_origin
from ..services import ai_local

ai_api = Blueprint("ai_api", __name__)


@ai_api.route("/api/ai/status", methods=["GET"])
@login_required
def ai_status():
    return jsonify({"success": True, **ai_local.status()})


@ai_api.route("/api/ai/chat", methods=["POST"])
@login_required
def ai_chat():
    """Ask the offline model a question."""
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    user = current_user()
    allowed, retry = get_cache().hit(f"ai:{user['id']}", 30, 3600)
    if not allowed:
        response = jsonify({"success": False,
                            "message": "You have reached the AI limit for this hour."})
        response.headers["Retry-After"] = str(retry)
        return response, 429

    data = request.get_json(silent=True) or {}
    prompt = clean_text(data.get("message") or data.get("prompt"), 4000)
    if not prompt:
        return jsonify({"success": False, "message": "Ask a question first"}), 400

    result = ai_local.chat(prompt)
    if not result.get("ok"):
        return jsonify({
            "success": False,
            "message": result.get("message", "Offline model unavailable"),
            "code": "ai_unavailable",
        }), 503
    return jsonify({"success": True, "reply": result["reply"]})
