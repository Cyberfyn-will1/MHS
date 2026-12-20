"""
Security primitives: passwords, tokens, CSRF, origin checks, input hygiene.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Keep every security decision in one reviewed place.

Design notes (why these choices):
  * Argon2id is the current OWASP-recommended password hash. New passwords use
    it. Old bcrypt hashes are still accepted and upgraded on the next login.
  * Session tokens are random 256-bit values. Only their SHA-256 hash is
    stored, so a database leak cannot be replayed as a login.
  * CSRF is defended twice: SameSite=Lax cookies plus a per-session token that
    must be sent in the X-CSRF-Token header for any state-changing request.
"""

from __future__ import annotations

import hashlib
import re
import secrets
import string
from datetime import datetime
from urllib.parse import urlparse

from .config import get_config
from .logging_setup import get_logger

log = get_logger("mhs.security")

try:  # Argon2 is the preferred hasher.
    from argon2 import PasswordHasher
    from argon2.exceptions import InvalidHashError, VerifyMismatchError

    _ARGON2 = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
    ARGON2_AVAILABLE = True
except Exception:  # pragma: no cover - only if the wheel is missing
    _ARGON2 = None
    ARGON2_AVAILABLE = False
    log.warning("argon2-cffi is not installed; falling back to bcrypt hashing")

import bcrypt


def hash_password(password: str) -> str:
    """Hash a plain password for storage."""
    if ARGON2_AVAILABLE:
        return _ARGON2.hash(password)
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode()


def verify_password(password: str, stored: str) -> tuple[bool, bool]:
    """
    Check a password against a stored hash.

    Returns (is_valid, needs_rehash). `needs_rehash` is True when the stored
    hash uses an older algorithm or weaker parameters, so the caller can
    transparently upgrade it after a successful login.
    """
    if not stored:
        return False, False

    if stored.startswith("$argon2"):
        if not ARGON2_AVAILABLE:
            return False, False
        try:
            _ARGON2.verify(stored, password)
        except (VerifyMismatchError, InvalidHashError, Exception):
            return False, False
        return True, _ARGON2.check_needs_rehash(stored)

    if stored.startswith(("$2a$", "$2b$", "$2y$")):
        try:
            ok = bcrypt.checkpw(password.encode("utf-8"), stored.encode("utf-8"))
        except ValueError:
            return False, False
        return ok, bool(ok)  # move bcrypt hashes to Argon2id on success

    # Unknown format: try bcrypt anyway, never crash the login route.
    try:
        ok = bcrypt.checkpw(password.encode("utf-8"), stored.encode("utf-8"))
    except Exception:
        return False, False
    return ok, bool(ok)


def password_problems(password: str, username: str = "", fullname: str = "") -> list[str]:
    """
    Return a list of policy violations (empty list means the password is fine).

    The rules are deliberately practical for a school: long enough to resist
    guessing, mixed character classes, and not built from the person's name.
    """
    problems: list[str] = []
    if len(password) < 10:
        problems.append("Use at least 10 characters.")
    if not re.search(r"[a-z]", password):
        problems.append("Add a lowercase letter.")
    if not re.search(r"[A-Z]", password):
        problems.append("Add an uppercase letter.")
    if not re.search(r"\d", password):
        problems.append("Add a number.")
    if not re.search(r"[^\w\s]", password):
        problems.append("Add a symbol such as ! or #.")
    lowered = password.lower()
    for token in (username.lower(), fullname.lower()):
        if token and len(token) >= 4 and token in lowered:
            problems.append("Do not include your own name or username.")
            break
    if lowered in {"password123", "qwerty12345", "letmein123", "admin12345"}:
        problems.append("This password is too common.")
    return problems


def suggest_password(fullname: str = "", count: int = 3) -> list[str]:
    """
    Build memorable but strong password suggestions from a person's name.

    Example: "Newton Paul" -> "New7on!Paul42" (random digits make each one unique).
    """
    letters = "".join(ch for ch in fullname if ch.isalpha())
    base = (letters[:5] or "Mengo").capitalize()
    leet = base.replace("a", "@").replace("e", "3").replace("i", "1").replace("o", "0")
    symbols = "!@#$%&*?-_"
    out: list[str] = []
    for _ in range(count):
        tail = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(3))
        out.append(f"{leet}{secrets.choice(symbols)}{tail}{secrets.randbelow(90) + 10}")
    return out


def generate_temp_password(length: int = 14) -> str:
    """Random temporary password that always satisfies the policy."""
    alphabet = string.ascii_letters + string.digits + "!@#$%&*?-_"
    while True:
        candidate = "".join(secrets.choice(alphabet) for _ in range(length))
        if not password_problems(candidate):
            return candidate


def new_token(nbytes: int = 32) -> str:
    """URL-safe random token (used for session ids and CSRF tokens)."""
    return secrets.token_urlsafe(nbytes)


def hash_token(raw: str) -> str:
    """One-way hash for storing session/device tokens."""
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def safe_equals(left: str | None, right: str | None) -> bool:
    """Constant-time string comparison."""
    if left is None or right is None:
        return False
    return secrets.compare_digest(str(left), str(right))


def client_ip(request) -> str:
    """
    Best-effort client address.

    X-Forwarded-For is only trusted when TRUST_PROXY=1, because otherwise a
    client could fake it and escape rate limiting.
    """
    if get_config().IS_PRODUCTION and _trust_proxy():
        forwarded = request.headers.get("X-Forwarded-For", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.remote_addr or "unknown"


def _trust_proxy() -> bool:
    import os

    return os.getenv("TRUST_PROXY", "0").strip().lower() in {"1", "true", "yes"}


def is_same_origin(request) -> bool:
    """
    True when a browser request comes from this same site.

    Requests with no Origin/Referer (curl, mobile app) are allowed here and
    are still protected by session + CSRF checks.
    """
    origin = request.headers.get("Origin") or request.headers.get("Referer")
    if not origin:
        return True
    host = urlparse(origin).netloc
    if not host:
        return False
    return host == request.host


def clean_text(value: object, max_length: int = 2000) -> str:
    """Trim and bound any free-text value taken from a request."""
    if value is None:
        return ""
    text = str(value).replace("\x00", "").strip()
    return text[:max_length]


def is_valid_username(username: str) -> bool:
    """Letters, numbers, dot, underscore and hyphen, 3-32 characters."""
    return bool(re.fullmatch(r"[A-Za-z0-9._-]{3,32}", username or ""))


def utcnow() -> datetime:
    """Timezone-naive UTC timestamp matching the database columns."""
    return datetime.utcnow()


def mask_email(email: str) -> str:
    """Show just enough of an address to be useful in a recovery message."""
    if not email or "@" not in email:
        return ""
    name, domain = email.split("@", 1)
    if len(name) <= 2:
        return f"{name[0]}***@{domain}"
    return f"{name[0]}{'*' * (len(name) - 2)}{name[-1]}@{domain}"
