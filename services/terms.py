"""Terms of use acceptance.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: One place that answers "has this account accepted the current terms?".

Acceptance is stored in user_onboarding (the table that already tracks a
first-login checklist), so no new relationship is needed. The version string
lets the school publish revised terms and ask everyone to accept again.
"""

from __future__ import annotations

from .. import db
from ..cache import get_cache
from ..logging_setup import get_logger
from ..security import client_ip, hash_token

log = get_logger("mhs.terms")

# Bump this when public/terms.html changes in a way users must accept again.
TERMS_VERSION = "2026-12-09"
TERMS_TITLE = "Terms of use and acceptable behaviour"


def accepted_at(user: dict) -> str | None:
    """Timestamp of the current acceptance, or None."""
    cache_key = f"terms:{user['id']}:{TERMS_VERSION}"
    cached = get_cache().get(cache_key)
    if cached is not None:
        return cached or None

    row = db.query_one(
        "SELECT terms_accepted_at, completed_at FROM user_onboarding WHERE user_id = %s",
        (user["id"],),
    )
    stamp = None
    if row and row.get("terms_accepted_at"):
        stamp = row["terms_accepted_at"]
    get_cache().set(cache_key, stamp, 300)
    return stamp


def has_accepted(user: dict) -> bool:
    return accepted_at(user) is not None


def accept(user: dict, request) -> None:
    """Record acceptance for this account (idempotent)."""
    db.execute(
        """
        INSERT INTO user_onboarding (user_id, user_table, terms_accepted_at, updated_at)
        VALUES (%s, %s, now(), now())
        ON CONFLICT (user_id) DO UPDATE
           SET terms_accepted_at = COALESCE(user_onboarding.terms_accepted_at, now()),
               updated_at = now()
        """,
        (user["id"], user.get("user_table") or "students"),
    )
    get_cache().delete(f"terms:{user['id']}:{TERMS_VERSION}")

    # A short audit trail: who agreed, when, from where. No secret is stored.
    try:
        db.execute(
            """
            INSERT INTO terms_acceptances
                (user_id, user_table, version, ip_hash, user_agent)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                user["id"],
                user.get("user_table") or "students",
                TERMS_VERSION,
                hash_token(client_ip(request)),
                (request.headers.get("User-Agent") or "")[:300],
            ),
        )
    except Exception as exc:  # the acceptance already counted; log and move on
        log.warning("Could not write terms audit row: %s", exc)
