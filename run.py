"""
Development entry point.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: `python run.py` starts the app on 127.0.0.1 for local testing.
         Never use this server on the public internet - production uses
         scripts/serve.py (Waitress) or gunicorn via wsgi.py.
"""

from mhs import create_app
from mhs.config import get_config
from mhs.logging_setup import get_logger

log = get_logger("mhs.run")

app = create_app()

if __name__ == "__main__":
    cfg = get_config()
    log.info("Development server: http://%s:%s", cfg.HOST, cfg.PORT)
    app.run(host=cfg.HOST, port=cfg.PORT, debug=False, use_reloader=False)
