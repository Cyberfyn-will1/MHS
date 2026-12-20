"""
School day, sleep reminders and the nightly close.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: Tell every page what part of the school day it is, and close the portal
         at night so learners go to sleep.

Rules (school time, EAT):
    22:30  wind-down reminder - "finish and get ready for bed"
    23:10  the portal closes  - learners and staff see a sleep page
    05:30  the portal opens again

Administrators (permission "system.configure") keep access, so a night fix is
never blocked. Set CURFEW_ENABLED=0 in .env to switch the close off.
"""

from __future__ import annotations

import os
from datetime import datetime, time, timedelta

WIND_DOWN = time(22, 30)
CLOSED = time(23, 10)
REOPEN = time(5, 30)


def enabled() -> bool:
    """The nightly close is on unless the school turns it off."""
    return os.environ.get("CURFEW_ENABLED", "1").strip().lower() not in {
        "0", "false", "no", "off",
    }


def _clock(now: datetime | None = None) -> datetime:
    return now or datetime.now()


def _at(day: datetime, moment: time) -> datetime:
    return datetime.combine(day.date(), moment)


def status(now: datetime | None = None) -> dict:
    """
    Where we are in the school day.

    phase: "open" (normal), "wind_down" (22:30 reminder), "closed" (23:10-05:30).
    """
    current = _clock(now)
    clock = current.time()

    if not enabled():
        return {
            "phase": "open",
            "enabled": False,
            "message": "The portal is open all night (night close is switched off).",
            "reopen_at": None,
            "minutes_left": None,
        }

    if WIND_DOWN <= clock < CLOSED:
        left = int((_at(current, CLOSED) - current).total_seconds() // 60)
        return {
            "phase": "wind_down",
            "enabled": True,
            "message": "It is past 10:30 PM. Finish this page and get ready for bed. "
                       f"The portal closes at 11:10 PM, in {left} minute(s).",
            "reopen_at": _at(current, REOPEN).isoformat(),
            "minutes_left": left,
        }

    if clock >= CLOSED or clock < REOPEN:
        # After midnight the portal opens again at 05:30 the same morning.
        reopen = _at(current, REOPEN) if clock < REOPEN else _at(
            current + timedelta(days=1), REOPEN
        )
        return {
            "phase": "closed",
            "enabled": True,
            "message": "It is 11:10 PM. The portal is closed for the night. "
                       "Go and sleep - it opens again at 5:30 AM.",
            "reopen_at": reopen.isoformat(),
            "minutes_left": int((reopen - current).total_seconds() // 60),
        }

    return {
        "phase": "open",
        "enabled": True,
        "message": "",
        "reopen_at": None,
        "minutes_left": None,
    }


def health_reminders(now: datetime | None = None) -> list[dict]:
    """
    A short, role-free list of healthy study habits for the current hour.

    These are reminders only; no personal health data is read or stored.
    """
    clock = (_clock(now)).time()
    items = [
        {"key": "water", "text": "Drink water. A glass every hour keeps you sharp."},
        {"key": "eyes", "text": "Look away from the screen for 20 seconds, every 20 minutes."},
        {"key": "posture", "text": "Sit with your back straight and both feet on the floor."},
    ]
    if clock >= time(21, 0) or clock < time(5, 30):
        items.insert(0, {
            "key": "sleep",
            "text": "It is late. Sleep by 10:30 PM - your brain stores what you "
                    "studied while you sleep.",
        })
    return items
