"""
Serve the portal over local HTTPS for testing.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Put a real TLS handshake in front of the app on this computer so the
         secure-cookie, HSTS and header behaviour can be tested before the
         school server has a certificate.

Why not Waitress? Waitress deliberately has no TLS support: in production TLS is
terminated by nginx, IIS or Cloudflare in front of it. This script therefore uses
Werkzeug's threaded server, which does support TLS, and is meant for local
verification only - not for serving students.

Example:
    python scripts/make_cert.py
    python scripts/serve_tls.py            # https://127.0.0.1:5443
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def main() -> int:
    parser = argparse.ArgumentParser(description="Run MHS over local HTTPS")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=5443)
    parser.add_argument("--cert", default=str(ROOT / "certs" / "localhost.crt"))
    parser.add_argument("--key", default=str(ROOT / "certs" / "localhost.key"))
    args = parser.parse_args()

    cert = Path(args.cert)
    key = Path(args.key)
    if not cert.exists() or not key.exists():
        print("Certificate not found. Run: python scripts/make_cert.py")
        return 1

    # Secure cookies and HSTS are switched on for this run only.
    os.environ.setdefault("COOKIE_SECURE", "1")
    os.environ.setdefault("PREFERRED_URL_SCHEME", "https")

    from werkzeug.serving import run_simple

    from mhs import create_app

    app = create_app()
    print(f"MHS over TLS on https://{args.host}:{args.port}")
    print("Local test only - use nginx/IIS TLS termination in production.")
    print("Press Ctrl+C to stop.")
    run_simple(
        args.host,
        args.port,
        app,
        ssl_context=(str(cert), str(key)),
        threaded=True,
        use_reloader=False,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
