"""
Create a local HTTPS certificate for testing.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Generate a self-signed certificate for 127.0.0.1 and localhost so the
         portal can be exercised over real TLS on this computer.

This certificate is for local testing only. A public deployment must use a
certificate from a real authority (for example the free one from Let's Encrypt,
or the school's own if it has one), terminated by nginx or IIS.

Example:
    python scripts/make_cert.py
    python scripts/make_cert.py --days 365 --out certs
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    parser = argparse.ArgumentParser(description="Create a self-signed localhost certificate")
    parser.add_argument("--out", default=str(ROOT / "certs"), help="folder for cert and key")
    parser.add_argument("--days", type=int, default=825, help="validity in days")
    args = parser.parse_args()

    openssl = shutil.which("openssl")
    if not openssl:
        print("openssl was not found on PATH. Install Git for Windows (it ships openssl)")
        print("or generate the files with another tool and point --cert/--key at them.")
        return 1

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    cert = out / "localhost.crt"
    key = out / "localhost.key"

    command = [
        openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes",
        "-keyout", str(key), "-out", str(cert), "-days", str(args.days),
        "-subj", "/C=UG/ST=Kampala/L=Kampala/O=Mengo Hub School/CN=localhost",
        "-addext", "subjectAltName=DNS:localhost,DNS:mhs.local,IP:127.0.0.1",
        "-addext", "keyUsage=digitalSignature,keyEncipherment",
        "-addext", "extendedKeyUsage=serverAuth",
    ]

    print("Creating", cert.name, "and", key.name, "…")
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        print("openssl failed:")
        print(result.stderr.strip())
        return result.returncode

    print("Certificate :", cert)
    print("Private key :", key)
    print("Valid for   :", args.days, "days (localhost, mhs.local, 127.0.0.1)")
    print()
    print("Next: python scripts/serve_tls.py")
    print("Then: python scripts/tls_check.py")
    print("Keep the .key private. Both files are ignored by git.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
