"""Verified educational resource catalogue; unreviewed links are never exposed."""
from __future__ import annotations

import json
from datetime import date
from urllib.parse import urlparse

from ..config import BASE_DIR

CATALOG = BASE_DIR / "data" / "learning-resources" / "catalog.json"
LEVELS = {"S1", "S2", "S3", "S4", "S5", "S6"}
TYPES = {"video", "simulation", "article"}
ALLOWED_HOSTS = {
    "youtube.com", "www.youtube.com", "youtu.be",
    "phet.colorado.edu", "www.khanacademy.org", "khanacademy.org",
}


def validate_record(record: dict) -> bool:
    required = ("subject", "level", "topic", "provider", "url", "language",
                "resource_type", "purpose", "source", "reviewed_at")
    if not isinstance(record, dict) or any(not str(record.get(key, "")).strip() for key in required):
        return False
    if record.get("status") != "verified" or record.get("level") not in LEVELS:
        return False
    if record.get("resource_type") not in TYPES:
        return False
    parsed = urlparse(str(record.get("url", "")))
    if parsed.scheme != "https" or parsed.hostname not in ALLOWED_HOSTS:
        return False
    if parsed.username or parsed.password:
        return False
    try:
        date.fromisoformat(str(record["reviewed_at"]))
    except ValueError:
        return False
    return True


def list_resources(subject: str = "", level: str = "", topic: str = "") -> list[dict]:
    if not CATALOG.exists():
        return []
    payload = json.loads(CATALOG.read_text(encoding="utf-8"))
    records = payload.get("resources", []) if isinstance(payload, dict) else []
    verified = [record for record in records if validate_record(record)]
    subject = subject.casefold().strip()
    level = level.upper().strip()
    topic = topic.casefold().strip()
    filtered = [
        record for record in verified
        if (not subject or subject in str(record.get("subject", "")).casefold())
        and (not level or record.get("level") == level)
        and (not topic or topic in str(record.get("topic", "")).casefold())
    ]
    return sorted(filtered, key=lambda item: (
        str(item.get("subject", "")).casefold(),
        str(item.get("level", "")),
        str(item.get("topic", "")).casefold(),
    ))
