"""Helpers for serving public HTML through Flask and Vercel's static CDN."""

import os
from urllib.parse import quote

from flask import redirect, request, send_from_directory

from .config import PUBLIC_DIR


def serve_public_page(filename: str):
    """Serve locally; redirect to Vercel's CDN copy in deployed functions.

    Vercel serves files under the project-level public/ directory as static
    assets and does not guarantee that those files are present in the Python
    function bundle. A Flask send_from_directory() call therefore returns 404
    on Vercel even though the asset exists in the deployment.
    """
    if os.getenv("VERCEL"):
        target = "/" + quote(filename, safe="")
        if request.query_string:
            target += "?" + request.query_string.decode("latin-1")
        return redirect(target, code=302)
    return send_from_directory(PUBLIC_DIR, filename)
