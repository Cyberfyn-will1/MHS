"""
WSGI entry point for production servers.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: The object a production server imports.

Linux / any container:
    gunicorn --workers 4 --threads 8 --timeout 60 --bind 127.0.0.1:5000 wsgi:app

Windows (no gunicorn):
    python scripts/serve.py --threads 32

Both call create_app(), which validates configuration before serving a single
request. See mhs/__init__.py for what startup does.
"""

from mhs import create_app

app = create_app()

if __name__ == "__main__":  # pragma: no cover
    from scripts.serve import run

    run(app)
