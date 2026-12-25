"""
Wellbeing API: school day status, sleep reminder and healthy habits.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: Give every signed-in page the current school-day phase, so the page can
         show the 10:40 PM reminder and the 11:10 PM close without guessing the
         time from the browser clock.
"""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from flask import Blueprint, jsonify, request

from ..auth import current_user
from ..roles import can
from ..services import wellbeing

wellbeing_api = Blueprint("wellbeing_api", __name__)


@wellbeing_api.route("/api/wellbeing", methods=["GET"])
def wellbeing_status():
    """
    Current phase for this person.

    A signed-in user with "system.configure" is never locked out. In development
    an administrator may pass ?time=23:30 to check the night screens.
    """
    user = current_user()
    bypass = bool(user and can(user["role"], "system.configure"))

    moment = None
    probe = request.args.get("time")
    if bypass and probe:
        try:
            moment = datetime.strptime(probe, "%H:%M")
            moment = datetime.combine(datetime.now(ZoneInfo("Africa/Kampala")).date(), moment.time(), tzinfo=ZoneInfo("Africa/Kampala"))
        except ValueError:
            moment = None

    state = wellbeing.status(moment)
    return jsonify({
        "success": True,
        "authenticated": bool(user),
        "server_time": datetime.now(ZoneInfo("Africa/Kampala")).isoformat(timespec="seconds"),
        **state,
        "bypass": bypass,
        "reminders": wellbeing.health_reminders(moment),
    })
