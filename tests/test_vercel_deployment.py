"""Regression checks for Vercel's Flask function routing."""

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_vercel_routes_all_requests_to_the_flask_wsgi_entrypoint():
    config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
    assert any(
        build.get("src") == "api/index.py" and build.get("use") == "@vercel/python"
        for build in config.get("builds", [])
    )
    assert any(
        route.get("src") == "/(.*)" and route.get("dest") == "api/index.py"
        for route in config.get("routes", [])
    )


def test_vercel_entrypoint_exports_the_existing_flask_application():
    entrypoint = (ROOT / "api" / "index.py").read_text(encoding="utf-8")
    assert "from wsgi import app" in entrypoint
