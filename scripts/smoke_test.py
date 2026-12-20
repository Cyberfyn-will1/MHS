"""
Signed-in smoke test.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: Exercise the real HTTP API the browser uses: sign in, meet the terms
         gate, accept the terms, load the dashboard, open a subject, take a
         quiz and read progress.

Run (server already running):
    python scripts/smoke_test.py --base http://127.0.0.1:5000 \
        --username admin --password "..."

The password is read from ADMIN_PASSWORD when --password is not given.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

RESULTS: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    RESULTS.append((name, ok, detail))
    mark = "ok  " if ok else "FAIL"
    print(f"[{mark}] {name}" + (f"  {detail}" if detail else ""), flush=True)


def call(base: str, path: str, method: str = "GET", body: dict | None = None,
         token: str | None = None, csrf: str | None = None):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(base + path, data=data, method=method)
    request.add_header("Accept", "application/json")
    request.add_header("Origin", base)
    request.add_header("Referer", base + "/login")
    if data:
        request.add_header("Content-Type", "application/json")
    if token:
        request.add_header("X-Session-Token", token)
    if csrf:
        request.add_header("X-CSRF-Token", csrf)
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as error:
        try:
            payload = json.loads(error.read() or b"{}")
        except ValueError:
            payload = {}
        return error.code, payload


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--username", default=os.getenv("ADMIN_USERNAME", "admin"))
    parser.add_argument("--password", default=os.getenv("ADMIN_PASSWORD", ""))
    args = parser.parse_args()

    base = args.base.rstrip("/")
    if not args.password:
        print("No password supplied. Set ADMIN_PASSWORD or pass --password.")
        return 2

    status, payload = call(base, "/api/login", "POST",
                           {"username": args.username, "password": args.password})
    login_payload = payload
    token = (payload.get("session") or {}).get("session_token")
    csrf = (payload.get("session") or {}).get("csrf_token")
    record("login", status == 200 and bool(token), f"http {status} role={payload.get('role')}")
    if not token:
        return 1

    status, payload = call(base, "/api/dashboard", token=token)
    if (login_payload.get("terms_required") is False):
        # This account accepted the terms earlier, so the gate cannot fire again.
        print("[skip] terms gate blocks features  account has already accepted")
    else:
        record("terms gate blocks features", status == 403 and payload.get("code") == "terms_required",
               f"http {status} code={payload.get('code')}")

    status, payload = call(base, "/api/terms/accept", "POST", {"agree": True}, token, csrf)
    record("accept terms", status == 200 and payload.get("accepted") is True, f"http {status}")

    status, payload = call(base, "/api/dashboard", token=token)
    cards = payload.get("cards") or []
    record("dashboard", status == 200 and bool(cards),
           f"http {status} role={(payload.get('user') or {}).get('role')} cards={len(cards)}")

    status, payload = call(base, "/api/study/subjects", token=token)
    subjects = payload.get("subjects") or []
    record("subject list", status == 200 and len(subjects) >= 40,
           f"http {status} subjects={len(subjects)}")

    status, payload = call(base, "/api/study/subject/physics-olevel", token=token)
    subject = payload.get("subject") or {}
    topics = subject.get("topics") or []
    record("subject detail", status == 200 and bool(topics),
           f"http {status} topics={len(topics)} challenges={len(subject.get('challenges') or [])}")

    status, payload = call(base, "/api/study/quiz", "POST",
                           {"subject": "physics-olevel", "class": "S3", "limit": 6}, token, csrf)
    quiz = payload.get("quiz") or {}
    record("start quiz", status == 200 and bool(quiz.get("questions")),
           f"http {status} questions={len(quiz.get('questions') or [])}")
    record("answer key is not sent", "key" not in quiz and "answers" not in quiz)

    if quiz:
        answers = [{"id": q["id"], "choice": 0} for q in quiz["questions"]]
        status, payload = call(base, "/api/study/quiz/submit", "POST",
                               {"quizId": quiz["quizId"], "subject": "Physics", "answers": answers},
                               token, csrf)
        record("server marking", status == 200 and "score" in payload,
               f"http {status} score={payload.get('score')}")

    status, payload = call(base, "/api/study/progress", token=token)
    record("progress", status == 200 and "history" in payload, f"http {status}")

    status, _ = call(base, "/api/auth/logout", "POST", {}, token, csrf)
    record("logout", status == 200, f"http {status}")

    failed = [name for name, ok, _ in RESULTS if not ok]
    print(f"\n{len(RESULTS) - len(failed)}/{len(RESULTS)} checks passed")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
