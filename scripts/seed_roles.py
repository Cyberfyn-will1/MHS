"""
Create one starter account per school role.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: So every dashboard can be demonstrated and tested immediately, this
         script creates a staff account for each leadership role, with a
         temporary password that must be changed on first sign-in.

Run:
    venv/Scripts/python.exe scripts/seed_roles.py

It is safe to run twice: existing accounts are left untouched (their passwords
are never reset), and the credentials report is regenerated for new accounts
only.
"""

from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from mhs import db  # noqa: E402
from mhs.security import generate_temp_password, hash_password  # noqa: E402

# (id, username, full name, stored role text, subject, class/stream scope)
ROLE_ACCOUNTS = [
    ("HT001", "head.teacher", "Head Teacher", "Head Teacher", "Administration", "School"),
    ("DH001", "deputy.academics", "Deputy Head Teacher - Academics", "Deputy Head Teacher", "Academics", "School"),
    ("DH002", "deputy.discipline", "Deputy Head Teacher - Discipline", "Deputy Head Teacher", "Discipline", "School"),
    ("DH003", "deputy.welfare", "Deputy Head Teacher - Welfare", "Deputy Head Teacher", "Welfare", "School"),
    ("DH004", "deputy.boarding", "Deputy Head Teacher - Boarding", "Deputy Head Teacher", "Boarding", "School"),
    ("DH005", "deputy.sports", "Deputy Head Teacher - Sports", "Deputy Head Teacher", "Sports", "School"),
    ("DH006", "deputy.studies", "Deputy Head Teacher - Studies", "Deputy Head Teacher", "Studies", "School"),
    ("DH007", "deputy.admin", "Deputy Head Teacher - Administration", "Deputy Head Teacher", "Administration", "School"),
    ("DH008", "deputy.community", "Deputy Head Teacher - Community", "Deputy Head Teacher", "Community", "School"),
    ("DOS001", "director.studies", "Director of Studies", "Director of Studies", "Academics", "School"),
    ("ADOS001", "assistant.dos", "Assistant Director of Studies", "Assistant Director of Studies", "Academics", "School"),
    ("DN001", "dean.sciences", "Dean of Sciences", "Dean of Studies", "Sciences", "School"),
    ("DN002", "dean.humanities", "Dean of Humanities", "Dean of Studies", "Humanities", "School"),
    ("DN003", "dean.business", "Dean of Business", "Dean of Studies", "Business", "School"),
    ("SD001", "dean.skilling", "Dean of Skilling", "Dean of Skilling", "Skilling", "School"),
    ("ADN001", "assistant.dean.sciences", "Assistant Dean - Sciences", "Assistant Dean", "Sciences", "School"),
    ("ADN002", "assistant.dean.humanities", "Assistant Dean - Humanities", "Assistant Dean", "Humanities", "School"),
    ("CD001", "dean.careers", "Dean of Careers", "Dean of Careers", "Careers", "School"),
    ("QA001", "dean.quality", "Dean of Quality Assurance", "Dean of Quality Assurance", "Quality Assurance", "School"),
    ("HOD001", "hod.mathematics", "Head of Mathematics", "Head of Department", "Mathematics", "School"),
    ("HOD002", "hod.english", "Head of English", "Head of Department", "English", "School"),
    ("HOD003", "hod.biology", "Head of Biology", "Head of Department", "Biology", "School"),
    ("HOD004", "hod.chemistry", "Head of Chemistry", "Head of Department", "Chemistry", "School"),
    ("HOD005", "hod.physics", "Head of Physics", "Head of Department", "Physics", "School"),
    ("HOD006", "hod.history", "Head of History", "Head of Department", "History", "School"),
    ("HOD007", "hod.geography", "Head of Geography", "Head of Department", "Geography", "School"),
    ("HOD008", "hod.ict", "Head of ICT", "Head of Department", "ICT", "School"),
    ("CT001", "class.s1a", "Class Teacher S1A", "Class Teacher", "All", "S1A"),
    ("CT002", "class.s1b", "Class Teacher S1B", "Class Teacher", "All", "S1B"),
    ("CT003", "class.s2a", "Class Teacher S2A", "Class Teacher", "All", "S2A"),
    ("CT004", "class.s2b", "Class Teacher S2B", "Class Teacher", "All", "S2B"),
    ("CT005", "class.s3a", "Class Teacher S3A", "Class Teacher", "All", "S3A"),
    ("CT006", "class.s4a", "Class Teacher S4A", "Class Teacher", "All", "S4A"),
    # Non-teaching staff: each one has its own dashboard.
    ("BU001", "bursar", "Bursar", "Bursar", "Finance", "School"),
    ("LB001", "librarian", "Librarian", "Librarian", "Library", "School"),
    ("NU001", "nurse", "School Nurse", "School Nurse", "Health", "School"),
    ("IC001", "ict.support", "ICT Support", "ICT Support", "ICT", "School"),
    ("SE001", "secretary", "School Secretary", "School Secretary", "Office", "School"),
]


def main() -> int:
    created: list[tuple[str, str, str, str]] = []
    skipped = 0

    for account_id, username, fullname, role, subjects, scope in ROLE_ACCOUNTS:
        existing = db.query_one("SELECT id FROM teachers WHERE id = %s", (account_id,))
        existing_name = db.query_one(
            "SELECT id FROM teachers WHERE lower(username) = lower(%s)", (username,)
        )
        if existing or existing_name:
            skipped += 1
            continue

        temp = generate_temp_password()
        db.execute(
            """
            INSERT INTO teachers
                (id, username, password, fullname, email, subjects, stream, class,
                 role, is_admin, payment_status, must_reset_password, login_attempts)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 0, 'paid', 1, 0)
            """,
            (
                account_id,
                username,
                hash_password(temp),
                fullname,
                f"{username}@mengohub.local",
                subjects,
                scope if scope == "School" else "School",
                scope,
                role,
            ),
        )
        created.append((account_id, username, role, temp))

    report = ROOT / "docs" / "ROLE_LOGINS.md"
    report.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "# MHS role accounts",
        "",
        "Author: Newton Paul",
        f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}",
        "",
        "Every account below signs in at `/login` with the temporary password",
        "shown, then must choose a new password on first use.",
        "",
        "> Keep this file private. Do not commit it to a public repository.",
        "",
        "| ID | Username | Role | Temporary password |",
        "| --- | --- | --- | --- |",
    ]
    for account_id, username, role, temp in created:
        lines.append(f"| {account_id} | `{username}` | {role} | `{temp}` |")
    if not created:
        lines.append("| - | - | No new accounts were created | - |")
    report.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"Created {len(created)} account(s), skipped {skipped} existing account(s).")
    print(f"Credentials written to {report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
