"""
Terms of use API.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: Report whether the signed-in account has accepted the current terms,
         and record acceptance. A user cannot open the rest of the system until
         the checkbox is accepted.
"""

from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..auth import current_user, login_required
from ..security import is_same_origin
from ..services import terms

terms_api = Blueprint("terms_api", __name__)


@terms_api.route("/api/terms", methods=["GET"])
def terms_status():
    user = current_user()
    if not user:
        return jsonify({
            "success": True,
            "authenticated": False,
            "version": terms.TERMS_VERSION,
            "title": terms.TERMS_TITLE,
            "accepted": False,
        })
    return jsonify({
        "success": True,
        "authenticated": True,
        "version": terms.TERMS_VERSION,
        "title": terms.TERMS_TITLE,
        "accepted": terms.has_accepted(user),
        "acceptedAt": terms.accepted_at(user),
    })


@terms_api.route("/api/terms/accept", methods=["POST"])
@login_required
def accept_terms():
    if not is_same_origin(request):
        return jsonify({"success": False, "message": "Cross-site request blocked"}), 403

    data = request.get_json(silent=True) or {}
    if data.get("agree") is not True:
        return jsonify({
            "success": False,
            "message": "Tick the box to accept the terms before you continue.",
        }), 400

    user = current_user()
    terms.accept(user, request)
    return jsonify({
        "success": True,
        "version": terms.TERMS_VERSION,
        "accepted": True,
        "message": "Terms accepted. Welcome to Mengo Hub.",
    })
