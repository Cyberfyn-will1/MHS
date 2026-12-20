"""
Central error handling.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Turn every failure into a predictable response and a useful log line,
         without ever leaking a stack trace, SQL text or file path to a user.

API routes (/api/...) always receive JSON. Normal pages receive a short HTML
message. The request id shown in the page matches logs/mhs.log, which is what
makes a bug report actionable.
"""

from __future__ import annotations

from flask import Flask, jsonify, render_template_string, request
from werkzeug.exceptions import HTTPException

from .logging_setup import get_logger

log = get_logger("mhs.errors")

ERROR_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{ title }} | Mengo Hub School</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;
       font-family:system-ui,-apple-system,"Segoe UI",sans-serif;
       background:#0f172a;color:#e2e8f0}
  main{max-width:34rem;padding:2.5rem;text-align:center}
  h1{font-size:3rem;margin:0;color:#f59e0b}
  h2{font-size:1.25rem;margin:.5rem 0 1rem}
  p{color:#94a3b8;line-height:1.6}
  a{color:#38bdf8;text-decoration:none}
  code{background:#1e293b;padding:.15rem .4rem;border-radius:.25rem;font-size:.85rem}
  footer{margin-top:2rem;font-size:.75rem;color:#64748b}
</style></head>
<body><main>
  <h1>{{ code }}</h1>
  <h2>{{ title }}</h2>
  <p>{{ message }}</p>
  <p><a href="/">Return to the home page</a></p>
  <footer>Reference <code>{{ request_id }}</code> - Made by Newton Paul</footer>
</main></body></html>"""


def _wants_json() -> bool:
    return request.path.startswith("/api/") or request.is_json


def _request_id() -> str:
    return getattr(__import__("flask").g, "request_id", "-")


def _respond(code: int, title: str, message: str, **extra):
    payload = {
        "success": False,
        "message": message,
        "code": title.lower().replace(" ", "_"),
        "request_id": _request_id(),
    }
    payload.update(extra)
    if _wants_json():
        return jsonify(payload), code
    return render_template_string(
        ERROR_PAGE, code=code, title=title, message=message, request_id=_request_id()
    ), code


def register_error_handlers(app: Flask) -> None:
    """Attach handlers for every error class the app can raise."""

    @app.errorhandler(400)
    def bad_request(error):  # noqa: ARG001
        return _respond(400, "Bad Request", "The request could not be understood.")

    @app.errorhandler(401)
    def unauthorized(error):  # noqa: ARG001
        return _respond(401, "Sign In Required", "Please sign in to continue.")

    @app.errorhandler(403)
    def forbidden(error):  # noqa: ARG001
        return _respond(403, "Forbidden", "You do not have access to this part of the system.")

    @app.errorhandler(404)
    def not_found(error):  # noqa: ARG001
        return _respond(404, "Not Found", "That page or record does not exist.")

    @app.errorhandler(405)
    def method_not_allowed(error):  # noqa: ARG001
        return _respond(405, "Method Not Allowed", "This action is not supported here.")

    @app.errorhandler(413)
    def too_large(error):  # noqa: ARG001
        return _respond(413, "File Too Large", "Please upload a smaller file.")

    @app.errorhandler(429)
    def too_many(error):
        retry = getattr(error, "retry_after", 60)
        response, status = _respond(
            429, "Too Many Requests", "Please slow down and try again shortly."
        )
        response.headers["Retry-After"] = str(retry)
        return response, status

    @app.errorhandler(HTTPException)
    def http_error(error: HTTPException):
        return _respond(
            error.code or 500,
            error.name or "Error",
            error.description or "Something went wrong.",
        )

    @app.errorhandler(Exception)
    def unhandled(error: Exception):
        # Log the full traceback for the operator, return nothing sensitive.
        log.exception("Unhandled error on %s %s", request.method, request.path)
        return _respond(
            500,
            "Server Error",
            "Something went wrong on our side. The error has been logged.",
        )

    app.register_error_handler(429, too_many)
