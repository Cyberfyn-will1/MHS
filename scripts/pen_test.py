"""
Authorised penetration test for MHS (non-destructive).

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-14
Purpose: Attack a running copy of the site the way a real intruder would, and
         report every check that does not hold. This goes further than
         security_check.py: it signs in as several roles and tries to break
         the role boundary, the session rules and the input handling.

Run the server first, then:
    MSYS2_ARG_CONV_EXCL='*' python scripts/pen_test.py \
        --base http://127.0.0.1:5000

Exit code 0 means every probe was handled safely. The four temporary accounts
(student, teacher, parent, head teacher) are deleted at the end, even after a
failure. No real account or record is changed.
"""

from __future__ import annotations

import argparse
import sys
import time
import uuid
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mhs import db  # noqa: E402
from mhs.config import get_config  # noqa: E402
from mhs.security import hash_password  # noqa: E402

OK = "PASS"
BAD = "FAIL"
results: list[tuple[str, str, str]] = []


def check(name: str, condition: bool, detail: str = "") -> bool:
    results.append((OK if condition else BAD, name, detail))
    print(f"[{OK if condition else BAD}] {name}" + (f"  {detail}" if detail else ""),
          flush=True)
    return condition


class Account:
    """A signed-in test account."""

    def __init__(self, base: str, username: str, password: str) -> None:
        self.base = base
        self.username = username
        self.password = password
        self.token = ""
        self.csrf = ""
        self.id = ""

    @property
    def headers(self) -> dict:
        return {"X-Session-Token": self.token, "X-CSRF-Token": self.csrf}

    def sign_in(self) -> bool:
        response = requests.post(
            self.base + "/api/login",
            json={"username": self.username, "password": self.password},
            headers={"Origin": self.base, "Referer": self.base + "/login"},
            timeout=20,
        )
        if response.status_code != 200:
            return False
        payload = response.json()
        self.token = payload["session"]["session_token"]
        self.csrf = payload["session"]["csrf_token"]
        self.id = payload["user"]["id"]
        requests.post(self.base + "/api/terms/accept", headers=self.headers,
                      json={"agree": True}, timeout=20)
        return True

    def get(self, path: str, **kwargs):
        return requests.get(self.base + path, headers=self.headers,
                            timeout=20, **kwargs)

    def post(self, path: str, body: dict | None = None, headers: dict | None = None):
        merged = dict(self.headers)
        merged.update(headers or {})
        return requests.post(self.base + path, headers=merged, json=body or {},
                             timeout=20)


def make_account(table: str, role: str, fullname: str, suffix: str,
                 guardian: str | None = None) -> dict:
    account_id = f"PX{suffix}"[:12]
    username = f"pen.{suffix.lower()}"
    password = "PenTest#2026ok"
    if table == "students":
        db.execute(
            """
            INSERT INTO students (id, username, password, fullname, email, stream,
                                  class, role, is_admin, payment_status,
                                  must_reset_password, guardian_username)
            VALUES (%s, %s, %s, %s, %s, 'S1', 'S1A', %s, 0, 'paid', 0, %s)
            """,
            (account_id, username, hash_password(password), fullname,
             f"{username}@example.com", role, guardian),
        )
    else:
        db.execute(
            """
            INSERT INTO teachers (id, username, password, fullname, email, role,
                                  is_admin, payment_status, must_reset_password)
            VALUES (%s, %s, %s, %s, %s, %s, 0, 'paid', 0)
            """,
            (account_id, username, hash_password(password), fullname,
             f"{username}@example.com", role),
        )
    return {"id": account_id, "username": username, "password": password,
            "table": table}


def cleanup(accounts: list[dict]) -> None:
    ids = [a["id"] for a in accounts]
    if not ids:
        return
    db.execute("DELETE FROM user_sessions WHERE user_id = ANY(%s)", (ids,))
    db.execute("DELETE FROM user_onboarding WHERE user_id = ANY(%s)", (ids,))
    db.execute("DELETE FROM terms_acceptances WHERE user_id = ANY(%s)", (ids,))
    db.execute("DELETE FROM students WHERE id = ANY(%s)", (ids,))
    db.execute("DELETE FROM teachers WHERE id = ANY(%s)", (ids,))


def main() -> int:
    parser = argparse.ArgumentParser(description="MHS authorised penetration test")
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--keep", action="store_true",
                        help="keep the temporary accounts (debug only)")
    args = parser.parse_args()
    base = args.base.rstrip("/")
    admin_password = get_config().ADMIN_PASSWORD
    suffix = uuid.uuid4().hex[:6].upper()

    print(f"Target: {base}  (probe id {suffix})\n", flush=True)

    children = []
    accounts: list[dict] = []
    try:
        # ---------------------------------------------------------------
        # 1. anonymous surface
        # ---------------------------------------------------------------
        anon = requests.Session()
        anon.headers["User-Agent"] = "MHS-pen-test"
        for path in ("/api/dashboard", "/api/students", "/api/teachers",
                     "/api/admin/users", "/api/logs", "/api/user/A000",
                     "/api/admin/payments", "/api/messages"):
            response = anon.get(base + path, timeout=20)
            check(f"anonymous blocked: {path}", response.status_code in (401, 403, 423),
                  f"HTTP {response.status_code}")

        page = anon.get(base + "/dashboard", allow_redirects=False, timeout=20)
        check("gated page redirects to sign-in",
              page.status_code == 302 and page.headers.get("Location", "").startswith("/login"),
              f"HTTP {page.status_code} -> {page.headers.get('Location', '')}")

        open_redirect = anon.get(base + "/dashboard?next=//evil.example",
                                 allow_redirects=False, timeout=20)
        location = open_redirect.headers.get("Location", "")
        # The server must send the browser to a local /login path. The attempt
        # may appear inside the encoded query string, but the redirect target
        # itself has to be local.
        from urllib.parse import unquote
        target = unquote(location)
        check("return path stays on this site",
              location.startswith("/login") and not target.startswith("//")
              and "evil.example" not in target.replace(
                  "/dashboard?next=//evil.example", ""),
              location)

        landing = anon.get(base + "/", timeout=20)
        body = landing.text
        check("landing page leaks no secret",
              "SECRET_KEY" not in body and "postgresql://" not in body)

        # ---------------------------------------------------------------
        # 2. create the four role accounts
        # ---------------------------------------------------------------
        student_row = make_account("students", "Normal student", "Pen Student", suffix)
        accounts.append(student_row)
        other_row = make_account("students", "Normal student", "Pen Other", "B" + suffix)
        accounts.append(other_row)
        teacher_row = make_account("teachers", "Teacher", "Pen Teacher", "T" + suffix)
        accounts.append(teacher_row)
        parent_user = f"pen.parent.{suffix.lower()}"
        parent_row = make_account("teachers", "Parent", "Pen Parent", "P" + suffix)
        accounts.append(parent_row)
        head_row = make_account("students", "Head Teacher", "Pen Head", "H" + suffix)
        accounts.append(head_row)

        child = make_account("students", "Normal student", "Pen Child", "C" + suffix,
                             guardian=parent_user)
        accounts.append(child)
        db.execute("UPDATE students SET guardian_username = %s WHERE id = %s",
                   (parent_user, child["id"]))
        db.execute("UPDATE teachers SET username = %s WHERE id = %s",
                   (parent_user, parent_row["id"]))

        student = Account(base, student_row["username"], student_row["password"])
        other = Account(base, other_row["username"], other_row["password"])
        teacher = Account(base, teacher_row["username"], teacher_row["password"])
        parent = Account(base, parent_user, parent_row["password"])
        head = Account(base, head_row["username"], head_row["password"])
        for account in (student, other, teacher, parent, head):
            if not check(f"sign in: {account.username}", account.sign_in()):
                return report()

        # ---------------------------------------------------------------
        # 3. student boundary
        # ---------------------------------------------------------------
        check("student cannot list students",
              student.get("/api/students").status_code == 403)
        check("student cannot open the console",
              student.get("/api/admin/users").status_code == 403)
        check("student cannot post an announcement",
              student.post("/api/updates", {"title": "x", "message": "y"}).status_code == 403)
        check("student cannot create an assignment",
              student.post("/api/assignments", {"subject": "Maths", "title": "x",
                                                "description": "y"}).status_code == 403)
        check("student can read their own profile",
              student.get(f"/api/user/{student.id}").status_code == 200)
        check("student cannot read another learner",
              student.get(f"/api/user/{other.id}").status_code == 403)
        check("student cannot read the administrator record",
              student.get("/api/user/A000").status_code == 403)
        thread = f"/api/messages?student_id={other.id}&teacher_id={teacher.id}"
        check("student cannot read another thread",
              student.get(thread).status_code == 403)

        # Mass assignment: the profile route must ignore access fields.
        student.post("/api/auth/onboarding/profile", {
            "ambitions": "engineer", "is_admin": 1, "role": "System Administrator",
            "payment_status": "paid",
        })
        row = db.query_one("SELECT is_admin, role FROM students WHERE id = %s",
                           (student.id,))
        check("profile update ignores access fields",
              row["is_admin"] == 0 and "administrator" not in (row["role"] or "").lower(),
              f"is_admin={row['is_admin']} role={row['role']}")

        dashboard = student.get("/api/dashboard")
        keys = [card["key"] for card in (dashboard.json().get("cards") or [])]
        check("student dashboard shows study panels",
              dashboard.status_code == 200 and "study_progress" in keys, str(keys))

        # ---------------------------------------------------------------
        # 4. teacher boundary
        # ---------------------------------------------------------------
        check("teacher cannot open the console",
              teacher.get("/api/admin/users").status_code == 403)
        check("teacher can list learners",
              teacher.get("/api/students").status_code == 200)
        check("teacher directory hides password hashes",
              "password" not in teacher.get("/api/teachers").text.lower())

        # ---------------------------------------------------------------
        # 5. parent isolation
        # ---------------------------------------------------------------
        parent_dash = parent.get("/api/dashboard")
        parent_body = parent_dash.text
        check("parent dashboard loads", parent_dash.status_code == 200)
        check("parent sees the linked child", "Pen Child" in parent_body)
        check("parent does not see another family's child", "Pen Other" not in parent_body)
        check("parent cannot list learners", parent.get("/api/students").status_code == 403)
        check("parent is not in the staff directory",
              "Pen Parent" not in teacher.get("/api/teachers").text)

        # ---------------------------------------------------------------
        # 6. head teacher with console access
        # ---------------------------------------------------------------
        check("head teacher can open the console",
              head.get("/api/admin/users").status_code == 200)
        forged = head.post("/api/admin/add-account", {
            "type": "student", "id": f"PF{suffix}"[:12],
            "username": f"forged.{suffix.lower()}", "fullName": "Forged Admin",
            "role": "System Administrator", "is_admin": "1",
        })
        check("head teacher cannot create an admin", forged.status_code == 403,
              f"HTTP {forged.status_code}")
        check("no admin row was created",
              db.query_one("SELECT id FROM students WHERE upper(id) = %s",
                           (f"PF{suffix}"[:12],)) is None)
        reset = head.post("/api/admin/users/A000/reset-password",
                          {"user_type": "student"})
        check("head teacher cannot reset the administrator password",
              reset.status_code == 403, f"HTTP {reset.status_code}")
        disable = head.post("/api/admin/users/A000/status",
                            {"user_type": "student", "active": False})
        check("head teacher cannot disable the administrator",
              disable.status_code == 403, f"HTTP {disable.status_code}")
        toggles = head.post("/api/admin/feature-toggles", {"payments": False})
        check("only a system administrator changes feature flags",
              toggles.status_code == 403, f"HTTP {toggles.status_code}")
        email = head.post("/api/admin/email-config", {"provider": "smtp",
                                                      "config": {"smtp_server": "x"}})
        check("only a system administrator changes email settings",
              email.status_code == 403, f"HTTP {email.status_code}")

        # ---------------------------------------------------------------
        # 7. session and CSRF rules
        # ---------------------------------------------------------------
        no_csrf = requests.post(base + "/api/updates",
                                headers={"X-Session-Token": head.token},
                                json={"title": "x", "message": "y"}, timeout=20)
        check("missing CSRF token is rejected", no_csrf.status_code == 403)
        wrong = requests.post(base + "/api/updates",
                              headers={**head.headers, "X-CSRF-Token": "wrong"},
                              json={"title": "x", "message": "y"}, timeout=20)
        check("wrong CSRF token is rejected", wrong.status_code == 403)
        cross = requests.post(base + "/api/updates",
                              headers={**head.headers, "Origin": "https://evil.example"},
                              json={"title": "x", "message": "y"}, timeout=20)
        check("cross-site write is rejected", cross.status_code == 403)
        check("a forged session token is rejected",
              requests.get(base + "/api/dashboard",
                           headers={"X-Session-Token": "forged-token"},
                           timeout=20).status_code == 401)

        # Logging out must kill the token on the server.
        victim = Account(base, student_row["username"], student_row["password"])
        victim.sign_in()
        requests.post(base + "/api/auth/logout", headers=victim.headers, timeout=20)
        check("logout kills the server session",
              requests.get(base + "/api/auth/me", headers=victim.headers,
                           timeout=20).status_code == 401)

        # ---------------------------------------------------------------
        # 8. input handling
        # ---------------------------------------------------------------
        for name, payload in (
            ("SQL injection", {"username": "admin' OR '1'='1", "password": "x"}),
            ("carriage return in username",
             {"username": "admin\r\nX-Injected: 1", "password": "x"}),
            ("very long username", {"username": "a" * 5000, "password": "x"}),
            ("null byte", {"username": "admin\x00", "password": "x"}),
        ):
            response = anon.post(base + "/api/login", json=payload, timeout=20)
            check(f"{name} does not crash the login",
                  response.status_code in (400, 401, 423, 429),
                  f"HTTP {response.status_code}")

        bad_json = anon.post(base + "/api/login", data="{not json",
                             headers={"Content-Type": "application/json"}, timeout=20)
        check("malformed JSON is rejected", bad_json.status_code == 400,
              f"HTTP {bad_json.status_code}")

        # Unknown and known accounts must look the same from outside.
        unknown = anon.post(base + "/api/login",
                            json={"username": f"nobody.{suffix}", "password": "x"},
                            timeout=20)
        known = anon.post(base + "/api/login",
                          json={"username": head.username, "password": "wrong"},
                          timeout=20)
        check("unknown and known accounts get the same answer",
              unknown.status_code == known.status_code
              and unknown.text == known.text,
              f"{unknown.status_code} vs {known.status_code}")

        # ---------------------------------------------------------------
        # 9. methods and headers
        # ---------------------------------------------------------------
        check("DELETE on a read-only route is refused",
              anon.delete(base + "/api/dashboard", timeout=20).status_code in (401, 405))
        put = requests.put(base + "/api/dashboard", headers=student.headers,
                           timeout=20)
        check("PUT on the dashboard is refused", put.status_code in (405, 403),
              f"HTTP {put.status_code}")
        check("security headers present on API answers",
              "default-src" in (student.get("/api/dashboard").headers.get(
                  "Content-Security-Policy", "")))
        check("API answers are never cached",
              student.get("/api/dashboard").headers.get("Cache-Control") == "no-store")

        # A gzipped answer must vary with Accept-Encoding, or a shared proxy
        # can hand a compressed body to a client that cannot read it.
        plain = anon.get(base + "/", headers={"Accept-Encoding": "identity"},
                         timeout=20)
        gz = anon.get(base + "/", headers={"Accept-Encoding": "gzip"}, timeout=20)
        vary = (plain.headers.get("Vary", "") + gz.headers.get("Vary", "")).lower()
        check("compressed answers declare Vary: Accept-Encoding",
              "accept-encoding" in vary,
              f"Vary={vary or 'missing'}")
    finally:
        if not args.keep:
            cleanup(accounts)
    return report()


def report() -> int:
    failed = [item for item in results if item[0] == BAD]
    print("\n" + "=" * 64)
    print(f"{len(results) - len(failed)}/{len(results)} probes handled safely")
    if failed:
        print("Findings:")
        for _, name, detail in failed:
            print(f"  - {name} {detail}")
    print("=" * 64)
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
