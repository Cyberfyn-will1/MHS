"""
MHS application factory.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Build the Flask application in one predictable place.

create_app() does the following, in order:
  1. load and validate settings (.env),
  2. prepare folders and logging,
  3. apply database migrations and repair the administrator account,
  4. attach security middleware (request ids, rate limits, CSRF, headers),
  5. register every blueprint and the error handlers.

Everything the app does at runtime starts here, which makes it easy to follow.
"""

from __future__ import annotations

import gzip
import os
import time
import uuid

from urllib.parse import quote

from flask import Flask, g, jsonify, redirect, request
from werkzeug.exceptions import HTTPException

from .api import ALL_BLUEPRINTS
from .auth import bootstrap_admin, current_user
from .cache import get_cache
from .config import BASE_DIR, DATA_DIR, LOG_DIR, PUBLIC_DIR, get_config
from .db import apply_migrations, health
from .errors import register_error_handlers
from .logging_setup import get_logger, setup_logging
from .security import client_ip, is_same_origin
from .page_files import serve_public_page

log = get_logger("mhs.app")

# Routes that must work before a session exists.
CSRF_EXEMPT = {
    "/api/login",
    "/api/auth/register",
    "/api/auth/verify-registration",
    "/api/auth/login",
    "/api/auth/recover",
    "/api/recover",
    "/api/feedback",
    "/api/feedbacks",
    "/api/auth/password/suggestions",
    "/api/status",
    "/api/health",
    "/health",
}

# API routes that work before the terms are accepted.
TERMS_EXEMPT = {
    "/api/terms",
    "/api/terms/accept",
    "/api/login",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/me",
    "/api/auth/recover",
    "/api/recover",
    "/api/auth/password/suggestions",
    "/api/status",
    "/api/health",
    "/health",
}

# API routes that still answer after the portal closes for the night.
# Sign-in and first-login steps stay open so an administrator can get in and
# fix a problem, and so a learner can finish setting up an account.
CURFEW_EXEMPT = {
    "/api/wellbeing",
    "/api/auth/me",
    "/api/auth/logout",
    "/api/auth/login",
    "/api/login",
    "/api/auth/recover",
    "/api/recover",
    "/api/auth/password/suggestions",
    "/api/terms",
    "/api/terms/accept",
    "/api/status",
    "/api/health",
    "/health",
}

GZIP_TYPES = {
    "text/html", "text/css", "text/plain", "text/javascript",
    "application/javascript", "application/json", "image/svg+xml",
}


def create_app() -> Flask:
    """Create and configure the application."""
    cfg = get_config()
    setup_logging()
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not os.getenv("VERCEL"):
        LOG_DIR.mkdir(parents=True, exist_ok=True)

    app = Flask(
        __name__,
        static_folder=str(PUBLIC_DIR),
        static_url_path="",
        # Templates live at the project root, not inside the mhs package.
        template_folder=str(BASE_DIR / "templates"),
    )
    app.config.update(
        SECRET_KEY=cfg.SECRET_KEY,
        MAX_CONTENT_LENGTH=cfg.MAX_CONTENT_LENGTH,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=cfg.COOKIE_SECURE,
        JSON_SORT_KEYS=False,
        TRUSTED_HOSTS=None,
    )
    app.json.sort_keys = False

    # -- database ---------------------------------------------------------
    try:
        applied = apply_migrations()
        if applied:
            log.info("Applied migrations: %s", ", ".join(applied))
        bootstrap_admin()
    except Exception as exc:
        # A missing database should stop a production start, not be ignored.
        log.error("Startup database check failed: %s", exc)
        if cfg.IS_PRODUCTION:
            raise

    # Build the cache once at start-up. Without this the first visitor pays
    # the Redis connection timeout (about two seconds) on an idle page.
    try:
        backend = get_cache().backend_name
        log.info("Cache backend: %s", backend)
    except Exception as exc:  # a cache problem must never stop the site
        log.warning("Cache start-up check failed: %s", exc)

    _register_middleware(app)
    _register_blueprints(app)
    _register_pages(app)
    register_error_handlers(app)

    log.info("MHS ready (env=%s, debug=False)", cfg.ENV)
    return app


# ---------------------------------------------------------------------------
# middleware
# ---------------------------------------------------------------------------
def _register_middleware(app: Flask) -> None:
    cfg = get_config()

    @app.before_request
    def start_request():
        g.request_id = uuid.uuid4().hex[:12]
        g.start_time = time.perf_counter()

    @app.before_request
    def gate_signed_in_areas():
        """
        Two rules the browser cannot bypass:
          1. a gated page asked for by name needs a live session,
          2. an accepted set of terms is required before any feature API.
        """
        from .services import terms as terms_service
        from .web import GATED_PAGES

        user = current_user()
        if request.path in GATED_PAGES:
            if user is None:
                target = request.full_path.rstrip("?")
                return redirect("/login?next=" + quote(target, safe=""))
            if request.path != "/payment" and user["user_table"] == "students" and not user["is_admin"] and user.get("payment_status") != "paid":
                trial = db.query_one(
                    "SELECT ends_at FROM trial_access WHERE user_id=%s AND status='active' AND ends_at>now()",
                    (user["id"],),
                )
                if not trial:
                    return redirect("/payment?reason=trial_expired")
            return None

        if request.path.startswith("/api/"):
            # Trial access is checked on every API request, not only at login,
            # so an already-open session cannot outlive the 14-day trial.
            trial_exempt = {
                "/api/login", "/api/auth/login", "/api/auth/me",
                "/api/auth/logout", "/api/auth/logout-all",
                "/api/auth/register", "/api/auth/verify-registration",
                "/api/auth/onboarding", "/api/auth/onboarding/terms",
                "/api/auth/onboarding/profile", "/api/auth/onboarding/password",
                "/api/auth/onboarding/complete", "/api/terms",
                "/api/terms/accept", "/api/pay", "/api/feedback",
                "/api/feedbacks", "/api/status", "/api/health", "/health",
            }
            if request.path not in trial_exempt and not request.path.startswith("/api/auth/onboarding/"):
                if user and user["user_table"] == "students" and not user["is_admin"] and user.get("payment_status") != "paid":
                    trial = db.query_one(
                        "SELECT ends_at FROM trial_access WHERE user_id=%s AND status='active' AND ends_at>now()",
                        (user["id"],),
                    )
                    if not trial:
                        return jsonify({
                            "success": False,
                            "message": "Your 14-day trial has ended. Open the payment page to continue.",
                            "code": "trial_expired",
                            "payment_url": "/payment",
                        }), 402

            if request.path not in TERMS_EXEMPT:
                # A first-login account must finish its set-up first.
                if user and not user["must_reset_password"] and not terms_service.has_accepted(user):
                    return jsonify({
                        "success": False,
                        "message": "Please read and accept the terms of use to continue.",
                        "code": "terms_required",
                    }), 403
        return None

    @app.before_request
    def close_for_the_night():
        """
        A health rule the browser cannot skip.

        From 11:10 PM to 5:30 AM the portal stops answering for learners and
        staff. Administrators keep access so a night repair is always possible.
        """
        from .roles import can
        from .services import wellbeing

        if request.path.startswith("/static"):
            return None
        user = current_user()
        if user and can(user["role"], "system.configure"):
            return None

        state = wellbeing.status()
        if state["phase"] != "closed":
            return None

        if request.path.startswith("/api/"):
            if request.path in CURFEW_EXEMPT or request.path.startswith(
                "/api/auth/onboarding"
            ):
                return None
            return jsonify({
                "success": False,
                "message": state["message"],
                "code": "curfew",
                "reopen_at": state.get("reopen_at"),
            }), 423

        from .web import GATED_PAGES

        if request.path in GATED_PAGES:
            return redirect("/sleep")
        return None

    @app.before_request
    def protect_requests():
        # 1. Block cross-site state-changing requests outright.
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and not is_same_origin(request):
            return jsonify({
                "success": False,
                "message": "Cross-site request blocked",
                "code": "bad_origin",
            }), 403

        # 2. Rate limit the API per account (or per address when anonymous).
        if request.path.startswith("/api/") and request.method != "OPTIONS":
            user = current_user()
            if user:
                identity = f"u:{user['id']}"
                ceiling = cfg.API_RATE_LIMIT
            else:
                # Shared school networks: count the address, not the person.
                identity = f"ip:{client_ip(request)}"
                ceiling = cfg.API_ANON_RATE_LIMIT
            allowed, retry = get_cache().hit(f"api:{identity}", ceiling, 60)
            if not allowed:
                response = jsonify({
                    "success": False,
                    "message": "Too many requests. Please slow down.",
                    "code": "rate_limited",
                })
                response.headers["Retry-After"] = str(retry)
                return response, 429

        # 3. CSRF token for every state-changing request that has a session.
        if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            if request.path in CSRF_EXEMPT:
                return None
            from .auth import current_session

            session_row = current_session()
            if session_row:
                from .security import safe_equals

                sent = request.headers.get("X-CSRF-Token")
                if not sent:
                    body = request.get_json(silent=True)
                    if isinstance(body, dict):
                        sent = body.get("csrf_token")
                if not safe_equals(sent, session_row["csrf_token"]):
                    return jsonify({
                        "success": False,
                        "message": "Security token expired. Refresh the page and try again.",
                        "code": "csrf_failed",
                    }), 403
        return None

    @app.after_request
    def secure_response(response):
        # -- security headers -------------------------------------------
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy", "geolocation=(), microphone=(), camera=()"
        )
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: blob:; "
            "connect-src 'self'; "
            "frame-src 'self' https://phet.colorado.edu; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        )
        response.headers.setdefault("X-Request-Id", getattr(g, "request_id", "-"))
        if request.is_secure or cfg.COOKIE_SECURE:
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )

        # -- caching -----------------------------------------------------
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        elif response.mimetype in {"text/css", "application/javascript", "image/svg+xml"}:
            # Code and styles must revalidate, so a new release is never hidden
            # behind a one-day browser cache. This covers scripts at the site
            # root such as /admin.js, not only those in /js/. Images keep the
            # longer cache.
            if response.mimetype in {"text/css", "application/javascript"}:
                response.headers.setdefault("Cache-Control", "no-cache")
            else:
                response.headers.setdefault("Cache-Control", "public, max-age=86400")

        # -- gzip --------------------------------------------------------
        if (
            response.mimetype in GZIP_TYPES
            and not response.direct_passthrough
            and response.status_code < 300
            and "gzip" in request.headers.get("Accept-Encoding", "")
            and len(response.get_data()) > 1024
        ):
            response.set_data(gzip.compress(response.get_data(), 6))
            response.headers["Content-Encoding"] = "gzip"
            response.headers["Content-Length"] = str(len(response.get_data()))
            # A compressed and an uncompressed answer share one URL. Without
            # Vary, a shared proxy can hand the wrong body to the next client.
            response.headers.add("Vary", "Accept-Encoding")

        # -- timing ------------------------------------------------------
        elapsed = (time.perf_counter() - g.get("start_time", time.perf_counter())) * 1000
        if elapsed > 1000:
            log.warning("Slow request %s %s took %.0f ms", request.method,
                        request.path, elapsed)
        return response


def _register_blueprints(app: Flask) -> None:
    for blueprint in ALL_BLUEPRINTS:
        app.register_blueprint(blueprint)


def _register_pages(app: Flask) -> None:
    """Friendly URLs for the static pages."""

    pages = {
        "/login": "login.html",
        "/register": "register.html",
        "/tutor": "tutor.html",
        "/verify-registration": "verify-registration.html",
        "/signin": "login.html",
        "/admin": "admin.html",
        "/console": "admin.html",
        "/feedback": "feedback.html",
        "/payment": "payment.html",
        "/teacher-chat": "teacher-chat.html",
        "/messages": "teacher-chat.html",
        "/audio": "audio.html",
        "/onboarding": "onboarding.html",
        "/simulations": "simulations.html",
        "/sleep": "sleep.html",
    }

    def make_view(filename: str):
        def view():
            return serve_public_page(filename)

        view.__name__ = f"page_{filename.replace('.', '_').replace('-', '_')}"
        return view

    for path, filename in pages.items():
        # Every route needs its own endpoint name, even when two paths share
        # one file (for example "/" and "/home").
        endpoint = "page_" + (path.strip("/").replace("/", "_") or "root")
        app.add_url_rule(path, endpoint=endpoint, view_func=make_view(filename))
