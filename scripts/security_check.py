"""
Live security check (authorised attack simulation).

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Send the sort of requests an attacker would send to a running copy of
         the site and report whether each one is handled safely.

Run the server first, then:
    venv/Scripts/python.exe scripts/security_check.py --base http://127.0.0.1:5000

Exit code 0 means every check passed. Any failure is printed with the reason.

These are non-destructive probes: no data is deleted and no account is locked
permanently (the rate-limit check uses a random fake username).
"""

from __future__ import annotations

import argparse
import sys
import uuid

import requests

PASS = "PASS"
FAIL = "FAIL"
results: list[tuple[str, str, str]] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    results.append((PASS if condition else FAIL, name, detail))
    print(f"[{PASS if condition else FAIL}] {name}" + (f" - {detail}" if detail else ""))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--user", default="admin")
    parser.add_argument("--password", default=None, help="admin password (default: from .env)")
    args = parser.parse_args()
    base = args.base.rstrip("/")

    sys.path.insert(0, ".")
    password = args.password
    if not password:
        from mhs.config import get_config

        password = get_config().ADMIN_PASSWORD

    session = requests.Session()
    session.headers["User-Agent"] = "MHS-security-check"

    # 1. Security headers -------------------------------------------------
    r = session.get(base + "/", timeout=10)
    check("Landing page is served", r.status_code == 200, f"HTTP {r.status_code}")
    check("X-Content-Type-Options set", r.headers.get("X-Content-Type-Options") == "nosniff")
    check("Framing blocked", r.headers.get("X-Frame-Options") == "DENY")
    check("CSP present", "default-src" in (r.headers.get("Content-Security-Policy") or ""))
    check("Server banner does not leak version",
          "werkzeug" not in (r.headers.get("Server") or "").lower())

    # 2. Directory traversal ---------------------------------------------
    for path in ["/../.env", "/..%2f.env", "/%2e%2e/.env"]:
        rr = session.get(base + path, timeout=10)
        check(f"Traversal blocked: {path}", rr.status_code in (400, 403, 404),
              f"HTTP {rr.status_code}")

    # 3. Unauthenticated access ------------------------------------------
    for path in ["/api/students", "/api/admin/users", "/api/logs", "/api/dashboard"]:
        rr = session.get(base + path, timeout=10)
        # 423 means the nightly close answered first. The request is still
        # blocked, which is what this check is about.
        check(f"Anonymous blocked: {path}", rr.status_code in (401, 403, 423),
              f"HTTP {rr.status_code}")

    # 4. Login failures ---------------------------------------------------
    rr = session.post(base + "/api/login", json={"username": args.user, "password": "wrong-password"})
    body = rr.text.lower()
    check("Wrong password rejected", rr.status_code in (401, 423), f"HTTP {rr.status_code}")
    check("No password hash leaked", "$2b$" not in body and "$argon2" not in body)
    check("No SQL error leaked", "psycopg2" not in body and "traceback" not in body)

    # 5. SQL injection ----------------------------------------------------
    rr = session.post(base + "/api/login",
                      json={"username": "admin' OR '1'='1", "password": "x' OR '1'='1"})
    check("SQL injection blocked", rr.status_code in (400, 401, 423, 429),
          f"HTTP {rr.status_code}")

    # 6. XSS reflection ---------------------------------------------------
    probe = "<script>alert(1)</script>"
    rr = session.post(base + "/api/feedback",
                      json={"message": probe, "fullName": "probe", "email": "p@example.com"})
    check("Feedback endpoint accepts or rejects safely", rr.status_code in (201, 400, 423, 429),
          f"HTTP {rr.status_code}")
    if rr.status_code == 201:
        check("Stored input is not echoed raw", probe not in rr.text)

    # 8. Authenticated checks --------------------------------------------
    login = requests.post(base + "/api/login",
                          json={"username": args.user, "password": password}, timeout=10)
    check("Administrator can sign in", login.status_code == 200, f"HTTP {login.status_code}")
    if login.status_code != 200:
        return report()

    payload = login.json()
    token = payload["session"]["session_token"]
    csrf = payload["session"]["csrf_token"]
    auth = {"X-Session-Token": token, "X-CSRF-Token": csrf}

    cookies = login.headers.get("Set-Cookie", "")
    check("Session cookie is HttpOnly", "HttpOnly" in cookies, cookies[:60])
    check("Session cookie is SameSite", "SameSite" in cookies, cookies[:60])

    rr = requests.post(base + "/api/updates", headers={"X-Session-Token": token},
                       json={"title": "csrf probe", "message": "probe"}, timeout=10)
    check("Missing CSRF token rejected", rr.status_code == 403, f"HTTP {rr.status_code}")

    rr = requests.post(base + "/api/updates", headers=auth,
                       json={"title": "Security check", "message": "Automated security check"},
                       timeout=10)
    check("Valid CSRF token accepted", rr.status_code == 201, f"HTTP {rr.status_code}")

    rr = requests.get(base + "/api/admin/users", headers=auth, timeout=10)
    check("Admin directory loads", rr.status_code == 200, f"HTTP {rr.status_code}")
    check("No password fields in user list", '"password"' not in rr.text)

    rr = requests.get(base + "/api/logs", headers=auth, timeout=10)
    check("Audit log loads", rr.status_code == 200, f"HTTP {rr.status_code}")

    # 9. CORS must not be wide open --------------------------------------
    rr = requests.get(base + "/api/status", headers={"Origin": "https://evil.example"}, timeout=10)
    check("No wildcard CORS for foreign origin",
          rr.headers.get("Access-Control-Allow-Origin") != "*",
          str(rr.headers.get("Access-Control-Allow-Origin")))

    # 10. Cross-site write ------------------------------------------------
    rr = requests.post(base + "/api/updates",
                       headers={**auth, "Origin": "https://evil.example"},
                       json={"title": "x", "message": "y"}, timeout=10)
    check("Foreign-origin write blocked", rr.status_code == 403, f"HTTP {rr.status_code}")

    # 11. Revoke the probe session ---------------------------------------
    requests.post(base + "/api/auth/logout", headers=auth, timeout=10)
    rr = requests.get(base + "/api/auth/me", headers=auth, timeout=10)
    check("Logout revokes the server session", rr.status_code == 401, f"HTTP {rr.status_code}")

    # 12. Login rate limiting (last: it deliberately exhausts this address) --
    fake = "probe." + uuid.uuid4().hex[:8]
    hit_limit = False
    for _ in range(14):
        rr = session.post(base + "/api/login", json={"username": fake, "password": "x"})
        if rr.status_code == 429:
            hit_limit = True
            break
    check("Login rate limit triggers", hit_limit, "HTTP 429 seen")

    return report()


def report() -> int:
    failed = [item for item in results if item[0] == FAIL]
    print("\n" + "=" * 62)
    print(f"{len(results) - len(failed)}/{len(results)} checks passed")
    if failed:
        print("Failed checks:")
        for _, name, detail in failed:
            print(f"  - {name} {detail}")
    print("=" * 62)
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
