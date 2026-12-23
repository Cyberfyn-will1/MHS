"""Regression checks for Vercel's Flask entrypoint and public-page serving."""

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_vercel_uses_a_supported_wsgi_entrypoint():
    entrypoint = (ROOT / "wsgi.py").read_text(encoding="utf-8")
    requirements = (ROOT / "requirements.txt").read_text(encoding="utf-8")
    assert "from mhs import create_app" in entrypoint
    assert "app = create_app()" in entrypoint
    assert "Flask" in requirements
