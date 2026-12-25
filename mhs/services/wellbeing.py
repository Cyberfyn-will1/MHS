"""School day, sleep reminders and the nightly close.

All schedule decisions use Africa/Kampala wall-clock time (EAT), independent
of the UTC timezone used by hosted runtimes. Naive datetimes are interpreted
as Kampala local time.

Rules: 22:40 wind-down, 23:10 portal close, 04:00 reopening.
Administrators with permission "system.configure" retain access.
Set CURFEW_ENABLED=0 to disable the nightly close.
"""
from __future__ import annotations

import os
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

KAMPALA = ZoneInfo("Africa/Kampala")
WIND_DOWN = time(22, 40)
CLOSED = time(23, 10)
REOPEN = time(4, 0)


def enabled() -> bool:
    return os.environ.get("CURFEW_ENABLED", "1").strip().lower() not in {
        "0", "false", "no", "off",
    }


def _clock(now: datetime | None = None) -> datetime:
    if now is None:
        now = datetime.now(KAMPALA)
    if now.tzinfo is None:
        return now.replace(tzinfo=KAMPALA)
    return now.astimezone(KAMPALA)


def _at(day: datetime, moment: time) -> datetime:
    return datetime.combine(day.date(), moment, tzinfo=KAMPALA)


def status(now: datetime | None = None) -> dict:
    current = _clock(now)
    # Tests and legacy adapters may inject a naive datetime directly.
    if current.tzinfo is None:
        current = current.replace(tzinfo=KAMPALA)
    else:
        current = current.astimezone(KAMPALA)
    clock = current.timetz().replace(tzinfo=None)

    if not enabled():
        return {
            "phase": "open", "enabled": False,
            "message": "The portal is open all night (night close is switched off).",
            "reopen_at": None, "minutes_left": None,
        }

    if WIND_DOWN <= clock < CLOSED:
        left = max(0, int((_at(current, CLOSED) - current).total_seconds() // 60))
        return {
            "phase": "wind_down", "enabled": True,
            "message": "It is past 10:40 PM. Finish your work and get ready for bed. "
                       f"The portal closes at 11:10 PM, in {left} minute(s).",
            "reopen_at": _at(current + timedelta(days=1), REOPEN).isoformat(),
            "minutes_left": left,
        }

    if clock >= CLOSED or clock < REOPEN:
        reopen = _at(current, REOPEN) if clock < REOPEN else _at(
            current + timedelta(days=1), REOPEN
        )
        return {
            "phase": "closed", "enabled": True,
            "message": "It is 11:10 PM. The portal is closed for the night. "
                       "It opens again at 4:00 AM.",
            "reopen_at": reopen.isoformat(),
            "minutes_left": max(0, int((reopen - current).total_seconds() // 60)),
        }

    return {
        "phase": "open", "enabled": True, "message": "",
        "reopen_at": None, "minutes_left": None,
    }


def health_reminders(now: datetime | None = None) -> list[dict]:
    clock = _clock(now).time().replace(tzinfo=None)
    items = [
        {"key": "water", "text": "Drink water regularly while studying."},
        {"key": "eyes", "text": "Look away from the screen regularly to rest your eyes."},
        {"key": "posture", "text": "Take a moment to sit comfortably and stretch."},
    ]
    if clock >= time(21, 0) or clock < REOPEN:
        items.insert(0, {
            "key": "sleep",
            "text": "It is late. The portal winds down at 10:40 PM and closes at 11:10 PM.",
        })
    return items
