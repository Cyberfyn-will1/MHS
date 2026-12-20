"""
Check the local HTTPS setup.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Exercise a real TLS handshake and the connection security that depends
         on it: protocol versions, certificate names and dates, HSTS, security
         headers, and the Secure/HttpOnly session cookie.

Run it against scripts/serve_tls.py (local test) or against the real school
host once its certificate is installed:

    python scripts/tls_check.py --base https://127.0.0.1:5443
"""

from __future__ import annotations

import argparse
import http.client
import json
import shutil
import socket
import ssl
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

RESULTS: list[tuple[bool, str]] = []


def check(ok: bool, message: str, detail: str = "") -> None:
    RESULTS.append((ok, f"{message}{(' - ' + detail) if detail and not ok else ''}"))
    mark = "PASS" if ok else "FAIL"
    line = f"[{mark}] {message}"
    if detail:
        line += f" - {detail}"
    print(line)


def handshake(host: str, port: int, version: ssl.TLSVersion) -> tuple[bool, str]:
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    context.minimum_version = version
    context.maximum_version = version
    try:
        with socket.create_connection((host, port), timeout=6) as raw:
            with context.wrap_socket(raw, server_hostname="localhost") as secure:
                return True, f"{secure.version()} {secure.cipher()[0]}"
    except Exception as exc:  # noqa: BLE001 - any failure means the version was refused
        return False, type(exc).__name__


def request(host: str, port: int, method: str, path: str, body: dict | None = None):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    connection = http.client.HTTPSConnection(host, port, context=context, timeout=15)
    headers = {"Accept": "application/json", "Origin": f"https://{host}:{port}"}
    payload = None
    if body is not None:
        payload = json.dumps(body)
        headers["Content-Type"] = "application/json"
    connection.request(method, path, body=payload, headers=headers)
    response = connection.getresponse()
    data = response.read()
    result = (response.status, dict(response.getheaders()), data)
    connection.close()
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="TLS and connection security check")
    parser.add_argument("--base", default="https://127.0.0.1:5443")
    parser.add_argument("--cert", default=str(ROOT / "certs" / "localhost.crt"))
    args = parser.parse_args()

    if not args.base.startswith("https://"):
        print("--base must start with https://")
        return 2

    host_port = args.base.split("://", 1)[1].split("/", 1)[0]
    host, _, port_text = host_port.partition(":")
    port = int(port_text or 443)

    print(f"TLS check for {args.base}\n" + "=" * 60)

    # -- protocol versions ---------------------------------------------------
    ok13, detail13 = handshake(host, port, ssl.TLSVersion.TLSv1_3)
    check(ok13, "TLS 1.3 handshake succeeds", detail13)
    ok12, detail12 = handshake(host, port, ssl.TLSVersion.TLSv1_2)
    check(ok12, "TLS 1.2 handshake succeeds", detail12)

    ok11, _ = handshake(host, port, ssl.TLSVersion.TLSv1_1)
    check(not ok11, "TLS 1.1 is refused")

    # -- certificate ---------------------------------------------------------
    cert_path = Path(args.cert)
    if cert_path.exists() and shutil.which("openssl"):
        info = subprocess.run(
            ["openssl", "x509", "-in", str(cert_path), "-noout", "-subject", "-dates", "-ext", "subjectAltName"],
            capture_output=True, text=True,
        ).stdout
        check("127.0.0.1" in info and "localhost" in info, "Certificate covers localhost and 127.0.0.1",
              info.strip().replace("\n", " | ")[:160])
        check("notAfter" in info, "Certificate has an expiry date")
    else:
        check(False, "Certificate file readable", str(cert_path))

    # -- pages and headers ---------------------------------------------------
    status, headers, _ = request(host, port, "GET", "/health")
    check(status == 200, "Health endpoint answers over TLS", f"HTTP {status}")

    hsts = headers.get("Strict-Transport-Security", "")
    check("max-age=" in hsts, "HSTS header present", hsts)

    csp = headers.get("Content-Security-Policy", "")
    check("frame-ancestors 'none'" in csp and "default-src 'self'" in csp, "Content-Security-Policy is strict")

    check(headers.get("X-Frame-Options") == "DENY", "Clickjacking blocked (X-Frame-Options)")
    check(headers.get("X-Content-Type-Options") == "nosniff", "MIME sniffing blocked")

    status, headers, body = request(host, port, "GET", "/")
    check(status == 200 and b"Mengo Hub" in body, "Landing page loads over TLS", f"HTTP {status}")

    status, headers, _ = request(host, port, "GET", "/js/swarm.js")
    check(status == 200 and "javascript" in headers.get("Content-Type", ""), "Static JavaScript served with a JS content type")

    # -- session cookie ------------------------------------------------------
    from mhs.config import get_config

    cfg = get_config()
    status, headers, body = request(host, port, "POST", "/api/login", {
        "username": cfg.ADMIN_USERNAME,
        "password": cfg.ADMIN_PASSWORD,
    })
    cookie = headers.get("Set-Cookie", "")
    check(status == 200, "Login succeeds over TLS", f"HTTP {status} {body[:90]!r}")
    check("secure" in cookie.lower(), "Session cookie is Secure", cookie[:120])
    check("httponly" in cookie.lower(), "Session cookie is HttpOnly")
    check("samesite=lax" in cookie.lower(), "Session cookie is SameSite=Lax")

    passed = sum(1 for ok, _ in RESULTS if ok)
    total = len(RESULTS)
    print("\n" + "=" * 60)
    print(f"{passed}/{total} TLS checks passed")
    print("=" * 60)

    for ok, message in RESULTS:
        if not ok:
            print("Failure:", message)
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
