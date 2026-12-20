# Account groups: student, teacher, staff

Author: Newton Paul · Updated: 9 December 2026

Every account belongs to one of three groups. The group decides which
dashboard, navigation and panels a person sees. The real role is stored on the
account and checked on the server; the sign-in tab is only a guide.

Passwords are not in this file. They are issued privately by the school office
(see `docs/ROLE_LOGINS.md`, which is git-ignored).

## 1. Student

| Role key | Title | Dashboard panels |
| --- | --- | --- |
| `student` | Student | Study progress, my results, due this week, school updates |

Sees: subjects, summaries, practice quizzes, own results, messages, timetable
updates. Cannot open marks or records of another learner.

## 2. Teacher

| Role key | Title | Dashboard panels |
| --- | --- | --- |
| `teacher` | Teacher | My subjects, academic performance, needs support, updates |
| `class_teacher` | Class Teacher | My class, attendance today, needs support, updates |
| `hod` | Head of Department | Results, staff, needs support, updates |
| `dean` | Dean of Studies | Results, needs support, updates |
| `assistant_dean` | Assistant Dean | Results, needs support |
| `dos` | Director of Studies | Results, attendance, staff, updates |
| `assistant_dos` | Assistant Director of Studies | Results, attendance, updates |

Sees learner names only where teaching requires it. Cannot open finance or
administration panels.

## 3. Staff

School leadership and non-teaching staff.

| Role key | Title | Dashboard panels |
| --- | --- | --- |
| `headteacher` | Head Teacher | School overview, fees, results, attendance, staff, updates |
| `deputy_headteacher` | Deputy Head Teacher | School overview, attendance, staff, needs support, updates |
| `skilling_dean` | Dean of Skilling | Results, staff, updates |
| `careers_dean` | Dean of Careers | Results, needs support, updates |
| `qa_dean` | Dean of Quality Assurance | Results, attendance, updates |
| `bursar` | Bursar | Fees, admissions and fees, updates |
| `librarian` | Librarian | Library desk, updates |
| `nurse` | School Nurse | Health follow-up, attendance, updates |
| `ict_support` | ICT Support | ICT support, system health, updates |
| `secretary` | School Secretary | Admissions, staff, updates |
| `system_admin` | System Administrator | System health, security events, accounts, cache |

## How the group is decided

1. The account stores a free-text role, for example `"Bursar"` or
   `"Director of Studies"`.
2. `mhs/roles.py` normalises that text to a role key (alias table).
3. The role key gives the title, the permissions and the dashboard panels.
4. `group_of(role)` returns `student`, `teacher` or `staff` for the sign-in page
   and the dashboard badge.

Adding a role means adding one entry in `mhs/roles.py`. No other file needs to
change.
