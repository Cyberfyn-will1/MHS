"""
Application configuration for MHS.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Load and validate every setting the application needs from the
         environment. Nothing secret is ever hard-coded here; the .env file
         (which is git-ignored) is the single source of truth.

Read this file top to bottom to understand how the app is wired.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
# BASE_DIR points at the project root (the folder that holds flask_app.py).
BASE_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
LOG_DIR = BASE_DIR / "logs"

# Load .env once, before any setting is read.
load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    """Read a yes/no setting. Accepts 1/true/yes/on."""
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def env_int(name: str, default: int) -> int:
    """Read a whole-number setting, falling back safely on bad input."""
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


class Config:
    """Plain settings object. Instantiate once per process via get_config()."""

    # -- Runtime ---------------------------------------------------------
    ENV = os.getenv("MHS_ENV", "development").strip().lower()
    IS_PRODUCTION = ENV == "production"
    HOST = os.getenv("MHS_HOST", "127.0.0.1")
    PORT = env_int("MHS_PORT", 5000)

    # -- Secrets (required) ---------------------------------------------
    # SECRET_KEY signs the session cookie and CSRF token. The app refuses to
    # start without it so that sessions can never be signed with a guessable
    # throw-away key.
    SECRET_KEY = os.getenv("SECRET_KEY", "").strip()

    # -- Database (required) --------------------------------------------
    # Never provide a built-in database username/password. Every environment
    # must supply its own connection string through a protected setting.
    DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
    DB_POOL_MIN = env_int("DB_POOL_MIN", 2)
    DB_POOL_MAX = env_int("DB_POOL_MAX", 30)
    DB_POOL_WAIT_SECONDS = env_int("DB_POOL_WAIT_SECONDS", 5)
    DB_STATEMENT_TIMEOUT_MS = env_int("DB_STATEMENT_TIMEOUT_MS", 15000)

    # -- Session ---------------------------------------------------------
    SESSION_COOKIE_NAME = os.getenv("SESSION_COOKIE_NAME", "mhs_session")
    SESSION_IDLE_MINUTES = env_int("SESSION_IDLE_MINUTES", 240)
    SESSION_ABSOLUTE_HOURS = env_int("SESSION_ABSOLUTE_HOURS", 12)
    # Cookies are marked Secure automatically on HTTPS; set COOKIE_SECURE=1
    # when the site runs behind a TLS proxy that is not visible to Flask.
    COOKIE_SECURE = env_bool("COOKIE_SECURE", IS_PRODUCTION)

    # -- Bootstrap administrator ----------------------------------------
    # These two values create/repair the single super administrator on boot.
    # Rotate the password in .env and restart to change it.
    ADMIN_ID = os.getenv("ADMIN_ID", "A000").strip().upper()
    ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin").strip()
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "").strip()
    ADMIN_LEGACY_USERNAMES = [
        name.strip()
        for name in os.getenv("ADMIN_LEGACY_USERNAMES", "Newton").split(",")
        if name.strip()
    ]

    # -- Login protection ------------------------------------------------
    LOGIN_MAX_ATTEMPTS = env_int("LOGIN_MAX_ATTEMPTS", 5)
    LOCKOUT_MINUTES = env_int("LOCKOUT_MINUTES", 15)
    LOGIN_RATE_LIMIT = env_int("LOGIN_RATE_LIMIT", 10)
    LOGIN_RATE_WINDOW = env_int("LOGIN_RATE_WINDOW", 300)
    API_RATE_LIMIT = env_int("API_RATE_LIMIT", 600)
    # A whole school can share one public address behind NAT.
    API_ANON_RATE_LIMIT = env_int("API_ANON_RATE_LIMIT", 3000)

    # -- Cache / Redis ---------------------------------------------------
    # Redis is optional: without it the app uses an in-process cache.
    REDIS_URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0").strip()
    REDIS_ENABLED = env_bool("REDIS_ENABLED", True)
    REDIS_REQUIRED = env_bool("REDIS_REQUIRED", False)
    CACHE_TTL_SECONDS = env_int("CACHE_TTL_SECONDS", 30)

    # -- Offline AI (GGUF) ----------------------------------------------
    # Point this at a .gguf file to enable fully offline inference.
    GGUF_MODEL_PATH = os.getenv("GGUF_MODEL_PATH", "").strip()
    GGUF_N_CTX = env_int("GGUF_N_CTX", 2048)
    GGUF_N_THREADS = env_int("GGUF_N_THREADS", max(1, (os.cpu_count() or 2) // 2))
    AI_ENABLED = env_bool("AI_ENABLED", True)

    # -- Uploads ---------------------------------------------------------
    MAX_CONTENT_LENGTH = env_int("MAX_UPLOAD_MB", 16) * 1024 * 1024
    ALLOWED_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "gif", "webp"}

    # -- Presentation ----------------------------------------------------
    SITE_NAME = os.getenv("SITE_NAME", "Mengo Hub School")
    AUTHOR_NAME = "Newton Paul"
    SUPPORT_EMAIL = os.getenv("SUPPORT_EMAIL", "support@mengohub.local")

    @classmethod
    def validate(cls) -> None:
        """Fail fast with an actionable message instead of running insecure."""
        problems = []
        if not cls.SECRET_KEY:
            problems.append("SECRET_KEY is missing. Add a long random value to .env")
        elif len(cls.SECRET_KEY) < 32:
            problems.append("SECRET_KEY must be at least 32 characters")
        if not cls.DATABASE_URL:
            problems.append(
                "DATABASE_URL is missing. Set it to the PostgreSQL connection URL in .env"
            )
        if cls.DB_POOL_MIN < 0:
            problems.append("DB_POOL_MIN must be zero or greater")
        if cls.DB_POOL_MAX < 1:
            problems.append("DB_POOL_MAX must be at least 1")
        elif cls.DB_POOL_MIN > cls.DB_POOL_MAX:
            problems.append("DB_POOL_MIN cannot exceed DB_POOL_MAX")
        if cls.DB_POOL_WAIT_SECONDS < 1:
            problems.append("DB_POOL_WAIT_SECONDS must be at least 1")
        if cls.DB_STATEMENT_TIMEOUT_MS < 1:
            problems.append("DB_STATEMENT_TIMEOUT_MS must be at least 1")
        if not cls.ADMIN_PASSWORD:
            problems.append("ADMIN_PASSWORD is missing. Add it to .env")
        if problems:
            raise RuntimeError(
                "Invalid MHS configuration:\n  - " + "\n  - ".join(problems)
            )


_config: Config | None = None


def get_config() -> Config:
    """Return the process-wide configuration object."""
    global _config
    if _config is None:
        Config.validate()
        _config = Config()
    return _config
