"""
Audit trail.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Record security-relevant events (logins, lockouts, password changes,
         admin actions) in one place so incidents can be reconstructed.

Events go to the existing loginlogs table, which every admin view already
reads. Writing an audit line must never break the request that caused it, so
failures are logged and swallowed.
"""

from __future__ import annotations

from .. import db
from ..logging_setup import get_logger

log = get_logger("mhs.audit")


def record(
    user_id: str,
    username: str,
    action: str,
    user_type: str = "system",
    detail: str = "",
) -> None:
    """Append one audit event. Never raises."""
    try:
        db.execute(
            """
            INSERT INTO loginlogs
                (userid, usertype, username, ipaddress, action, detail, request_id)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (user_id or "-", user_type, username or "-", _ip(), action, detail[:500], _rid()),
        )
    except Exception as exc:  # pragma: no cover - depends on DB state
        log.error("Could not write audit event %s: %s", action, exc)


def _ip() -> str:
    try:
        from flask import request

        from .security import client_ip

        return client_ip(request)
    except Exception:
        return "unknown"


def _rid() -> str:
    try:
        from flask import g

        return getattr(g, "request_id", "-")
    except Exception:
        return "-"


def recent(limit: int = 100) -> list[dict]:
    """Most recent audit events, newest first."""
    return db.query(
        """
        SELECT id, userid, usertype, username, ipaddress, action, detail,
               request_id, logintime
          FROM loginlogs
         ORDER BY logintime DESC
         LIMIT %s
        """,
        (min(max(limit, 1), 500),),
    )


def failed_logins(limit: int = 50) -> list[dict]:
    """Recent failed login attempts for the security console."""
    return db.query(
        """
        SELECT username, ipaddress, action, logintime
          FROM loginlogs
         WHERE action IN ('failed_login', 'lockout')
         ORDER BY logintime DESC
         LIMIT %s
        """,
        (min(max(limit, 1), 200),),
    )


def brute_force_suspects(threshold: int = 5) -> list[dict]:
    """Usernames with several recent failures from one address."""
    return db.query(
        """
        SELECT username, ipaddress, COUNT(*) AS attempts,
               MAX(logintime) AS last_seen
          FROM loginlogs
         WHERE action = 'failed_login'
           AND logintime > now() - interval '24 hours'
         GROUP BY username, ipaddress
        HAVING COUNT(*) >= %s
         ORDER BY attempts DESC
         LIMIT 50
        """,
        (threshold,),
    )
