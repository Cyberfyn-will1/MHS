"""
Role registry: who exists in the school and what each role may do.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Updated: 2026-12-14 - full role list: leadership, deputy portfolios, welfare,
         teaching, finance, HR/operations, co-curricular and external members.
         Every role has its own permission set and its own dashboard.

A role key is a short machine name (for example "headteacher"). The human
title is what appears on screen. Permissions are plain strings checked by
`can(role, permission)`. A role that is not in this registry is treated as a
student, so an unknown role can never gain extra access.
"""

from __future__ import annotations

# Permission names used across the application.
PERMISSIONS = {
    "dashboard.view": "Open a personal dashboard",
    "students.view": "View student records",
    "students.manage": "Create and edit student records",
    "staff.view": "View staff records",
    "academics.view": "View academic performance data",
    "academics.manage": "Manage subjects, classes and assignments",
    "exams.manage": "Manage quizzes and examinations",
    "attendance.view": "View attendance",
    "finance.view": "View payment and fee information",
    "finance.collect": "Record a fee payment",
    "reports.view": "View school-wide reports",
    "reports.approve": "Approve published reports",
    "curriculum.manage": "Manage curriculum and skilling programmes",
    "careers.manage": "Manage careers guidance",
    "quality.audit": "Run quality assurance audits",
    "library.manage": "Manage the library",
    "health.view": "View the school health record",
    "welfare.view": "View welfare and discipline records",
    "ict.support": "Handle ICT support requests",
    "admissions.view": "View admissions and student records",
    "operations.view": "View school operations records",
    "admin.access": "Open the administration console",
    "users.manage": "Create, edit and disable any account",
    "system.configure": "Change system-wide settings",
}

# role key -> (human title, permissions, dashboard card keys)
ROLES: dict[str, dict] = {
    # -- system ----------------------------------------------------------
    "system_admin": {
        "title": "System Administrator",
        "permissions": {"*"},
        "cards": ["system_health", "audit_events", "accounts", "cache"],
    },
    # -- leadership ------------------------------------------------------
    "headteacher": {
        "title": "Head Teacher",
        "permissions": {
            "dashboard.view", "students.view", "staff.view", "academics.view",
            "finance.view", "reports.view", "reports.approve", "admin.access",
            "quality.audit", "attendance.view",
        },
        "cards": ["school_overview", "fees_summary", "results_summary",
                  "attendance_today", "top_performers", "staff_overview",
                  "announcements"],
    },
    "deputy_headteacher": {
        "title": "Deputy Head Teacher",
        "permissions": {
            "dashboard.view", "students.view", "staff.view", "academics.view",
            "attendance.view", "reports.view", "academics.manage",
        },
        "cards": ["school_overview", "attendance_today", "top_performers",
                  "staff_overview", "at_risk", "announcements"],
    },
    # Deputy portfolios: a deputy sees the portfolio they hold, not the school.
    "deputy_academics": {
        "title": "Deputy Head Teacher · Academics",
        "permissions": {
            "dashboard.view", "students.view", "staff.view", "academics.view",
            "academics.manage", "attendance.view", "reports.view",
        },
        "cards": ["teaching_learning", "student_progress", "staff_development",
                  "key_actions", "announcements"],
    },
    "deputy_finance": {
        "title": "Deputy Head Teacher · Finance",
        "permissions": {
            "dashboard.view", "finance.view", "students.view", "reports.view",
        },
        "cards": ["fees_summary", "payments_today", "admissions_pending",
                  "announcements"],
    },
    "deputy_hr": {
        "title": "Deputy Head Teacher · HR",
        "permissions": {
            "dashboard.view", "staff.view", "students.view", "reports.view",
        },
        "cards": ["staff_overview", "front_desk", "announcements",
                  "staff_development"],
    },
    "deputy_welfare": {
        "title": "Deputy Head Teacher · Welfare",
        "permissions": {
            "dashboard.view", "students.view", "health.view", "welfare.view",
            "attendance.view",
        },
        "cards": ["attendance_today", "health_visits", "at_risk", "announcements"],
    },
    "deputy_pr": {
        "title": "Deputy Head Teacher · Public Relations",
        "permissions": {"dashboard.view", "students.view", "staff.view",
                        "reports.view"},
        "cards": ["announcements", "school_overview", "front_desk"],
    },
    "deputy_qa": {
        "title": "Deputy Head Teacher · Quality Assurance",
        "permissions": {
            "dashboard.view", "quality.audit", "academics.view", "reports.view",
            "attendance.view",
        },
        "cards": ["quality_checks", "attendance_today", "results_summary",
                  "announcements"],
    },
    "deputy_cocurricular": {
        "title": "Deputy Head Teacher · Co-curricular",
        "permissions": {"dashboard.view", "students.view", "library.manage"},
        "cards": ["audio_library", "library_desk", "announcements"],
    },
    "deputy_careers": {
        "title": "Deputy Head Teacher · Careers",
        "permissions": {"dashboard.view", "students.view", "careers.manage",
                        "reports.view"},
        "cards": ["careers_pathways", "results_summary", "announcements",
                  "front_desk"],
    },
    "deputy_plant": {
        "title": "Deputy Head Teacher · School Plant",
        "permissions": {"dashboard.view", "operations.view", "staff.view"},
        "cards": ["front_desk", "system_health", "announcements"],
    },
    "deputy_ict": {
        "title": "Deputy Head Teacher · ICT",
        "permissions": {"dashboard.view", "ict.support", "system.configure",
                        "staff.view"},
        "cards": ["system_health", "ict_tickets", "audit_events", "announcements"],
    },
    "dos": {
        "title": "Director of Studies",
        "permissions": {
            "dashboard.view", "students.view", "staff.view", "academics.view",
            "academics.manage", "exams.manage", "reports.view",
        },
        "cards": ["results_summary", "attendance_today", "top_performers",
                  "staff_overview", "announcements"],
    },
    "assistant_dos": {
        "title": "Assistant Director of Studies",
        "permissions": {
            "dashboard.view", "students.view", "academics.view",
            "academics.manage", "exams.manage",
        },
        "cards": ["results_summary", "attendance_today", "announcements"],
    },
    "dean": {
        "title": "Dean of Studies",
        "permissions": {
            "dashboard.view", "students.view", "academics.view",
            "academics.manage", "reports.view",
        },
        "cards": ["results_summary", "top_performers", "at_risk", "announcements"],
    },
    "skilling_dean": {
        "title": "Dean of Skilling",
        "permissions": {
            "dashboard.view", "students.view", "curriculum.manage",
            "academics.view",
        },
        "cards": ["simulation_lab", "results_summary", "announcements"],
    },
    "assistant_dean": {
        "title": "Assistant Dean",
        "permissions": {"dashboard.view", "students.view", "academics.view"},
        "cards": ["results_summary", "at_risk"],
    },
    "careers_dean": {
        "title": "Dean of Careers",
        "permissions": {
            "dashboard.view", "students.view", "careers.manage", "reports.view",
        },
        "cards": ["careers_pathways", "results_summary", "announcements"],
    },
    "qa_dean": {
        "title": "Dean of Quality Assurance",
        "permissions": {
            "dashboard.view", "quality.audit", "reports.view", "academics.view",
        },
        "cards": ["quality_checks", "attendance_today", "announcements"],
    },
    "year_head": {
        "title": "Year Head",
        "permissions": {
            "dashboard.view", "students.view", "attendance.view",
            "academics.view", "welfare.view",
        },
        "cards": ["attendance_today", "top_performers", "at_risk", "announcements"],
    },
    "hod": {
        "title": "Head of Department",
        "permissions": {
            "dashboard.view", "students.view", "academics.view",
            "academics.manage", "exams.manage",
        },
        "cards": ["department", "results_summary", "top_performers", "at_risk",
                  "announcements"],
    },
    "exams_officer": {
        "title": "Examinations Officer",
        "permissions": {
            "dashboard.view", "students.view", "academics.view", "exams.manage",
            "reports.view",
        },
        "cards": ["exams_overview", "missing_marks", "results_summary",
                  "announcements"],
    },
    # -- student welfare -------------------------------------------------
    "senior_man": {
        "title": "Senior Man",
        "permissions": {"dashboard.view", "students.view", "welfare.view",
                        "attendance.view"},
        "cards": ["discipline", "house_summary", "announcements"],
    },
    "senior_woman": {
        "title": "Senior Woman",
        "permissions": {"dashboard.view", "students.view", "welfare.view",
                        "attendance.view", "health.view"},
        "cards": ["discipline", "attendance_today", "house_summary", "announcements"],
    },
    "counsellor": {
        "title": "Counsellor",
        "permissions": {"dashboard.view", "students.view", "welfare.view",
                        "health.view"},
        "cards": ["at_risk", "health_visits", "announcements"],
    },
    "chaplain": {
        "title": "Chaplain",
        "permissions": {"dashboard.view", "students.view", "welfare.view"},
        "cards": ["announcements", "at_risk"],
    },
    "discipline_officer": {
        "title": "Discipline Officer",
        "permissions": {"dashboard.view", "students.view", "welfare.view",
                        "attendance.view"},
        "cards": ["discipline", "attendance_today", "announcements"],
    },
    "nurse": {
        "title": "School Nurse",
        "permissions": {"dashboard.view", "students.view", "health.view",
                        "welfare.view"},
        "cards": ["health_visits", "attendance_today", "announcements"],
    },
    "house_master": {
        "title": "House Master / Mistress",
        "permissions": {"dashboard.view", "students.view", "attendance.view",
                        "welfare.view"},
        "cards": ["house_summary", "attendance_today", "top_performers"],
    },
    # -- teaching --------------------------------------------------------
    "class_teacher": {
        "title": "Class Teacher",
        "permissions": {
            "dashboard.view", "students.view", "attendance.view",
            "academics.view",
        },
        "cards": ["my_class", "attendance_today", "my_class_results",
                  "top_performers", "announcements"],
    },
    "assistant_class_teacher": {
        "title": "Assistant Class Teacher",
        "permissions": {"dashboard.view", "students.view", "attendance.view"},
        "cards": ["my_class", "attendance_today", "announcements"],
    },
    "teacher": {
        "title": "Teacher",
        "permissions": {
            "dashboard.view", "students.view", "academics.view", "exams.manage",
        },
        "cards": ["my_classes_taught", "my_marking", "results_summary", "announcements"],
    },
    "games_teacher": {
        "title": "Games / Sports Teacher",
        "permissions": {"dashboard.view", "students.view", "attendance.view"},
        "cards": ["my_classes_taught", "attendance_today", "announcements"],
    },
    "student": {
        "title": "Student",
        "permissions": {"dashboard.view"},
        "cards": ["study_progress", "my_results", "due_work", "simulation_lab",
                  "announcements"],
    },
    # -- finance ---------------------------------------------------------
    "bursar": {
        "title": "Bursar",
        "permissions": {"dashboard.view", "finance.view", "finance.collect",
                        "students.view", "admissions.view", "reports.view"},
        "cards": ["fees_summary", "admissions_pending", "announcements"],
    },
    "assistant_bursar": {
        "title": "Assistant Bursar",
        "permissions": {"dashboard.view", "finance.view", "finance.collect",
                        "admissions.view"},
        "cards": ["fees_summary", "admissions_pending", "payments_today",
                  "announcements"],
    },
    # A cashier collects money; the role has no finance.view approval power.
    "cashier": {
        "title": "Cashier",
        "permissions": {"dashboard.view", "finance.collect", "students.view"},
        "cards": ["payments_today", "fees_summary", "announcements"],
    },
    "accounts_officer": {
        "title": "Accounts Officer",
        "permissions": {"dashboard.view", "finance.view", "reports.view"},
        "cards": ["fees_summary", "payments_today", "audit_events", "announcements"],
    },
    "procurement_officer": {
        "title": "Procurement Officer",
        "permissions": {"dashboard.view", "operations.view"},
        "cards": ["announcements", "front_desk", "library_desk"],
    },
    "storekeeper": {
        "title": "Storekeeper",
        "permissions": {"dashboard.view", "operations.view"},
        "cards": ["library_desk", "front_desk", "announcements"],
    },
    "assistant_storekeeper": {
        "title": "Assistant Storekeeper",
        "permissions": {"dashboard.view", "operations.view"},
        "cards": ["library_desk", "announcements"],
    },
    # -- HR and operations -----------------------------------------------
    "hr_officer": {
        "title": "HR Officer",
        "permissions": {"dashboard.view", "staff.view", "reports.view"},
        "cards": ["staff_overview", "front_desk", "attendance_today"],
    },
    "secretary": {
        "title": "School Secretary",
        "permissions": {"dashboard.view", "admissions.view", "staff.view",
                        "students.view"},
        "cards": ["front_desk", "staff_overview", "announcements"],
    },
    "head_secretary": {
        "title": "Head Teacher's Secretary",
        "permissions": {"dashboard.view", "admissions.view", "staff.view",
                        "students.view", "reports.view"},
        "cards": ["front_desk", "staff_overview", "announcements",
                  "school_overview"],
    },
    "ict_admin": {
        "title": "ICT Administrator",
        "permissions": {"dashboard.view", "ict.support", "system.configure",
                        "users.manage", "admin.access"},
        "cards": ["system_health", "accounts", "audit_events", "ict_tickets"],
    },
    "ict_support": {
        "title": "ICT Support Officer",
        "permissions": {"dashboard.view", "ict.support", "system.configure"},
        "cards": ["ict_tickets", "system_health", "announcements"],
    },
    "librarian": {
        "title": "Librarian",
        "permissions": {"dashboard.view", "library.manage", "students.view"},
        "cards": ["library_desk", "library_loans", "announcements"],
    },
    "head_cook": {
        "title": "Head Cook",
        "permissions": {"dashboard.view", "operations.view"},
        "cards": ["front_desk", "health_visits", "announcements"],
    },
    "assistant_cook": {
        "title": "Assistant Cook",
        "permissions": {"dashboard.view", "operations.view"},
        "cards": ["announcements", "front_desk"],
    },
    "compound_supervisor": {
        "title": "Compound Supervisor",
        "permissions": {"dashboard.view", "operations.view"},
        "cards": ["front_desk", "announcements", "library_desk"],
    },
    "security_officer": {
        "title": "Security Officer",
        "permissions": {"dashboard.view", "operations.view", "attendance.view"},
        "cards": ["attendance_today", "front_desk", "announcements"],
    },
    # -- co-curricular ---------------------------------------------------
    "sports_coordinator": {
        "title": "Sports Coordinator",
        "permissions": {"dashboard.view", "students.view", "attendance.view"},
        "cards": ["attendance_today", "top_performers", "announcements"],
    },
    "club_patron": {
        "title": "Club Patron / Patroness",
        "permissions": {"dashboard.view", "students.view", "library.manage"},
        "cards": ["library_desk", "announcements", "front_desk"],
    },
    "music_coordinator": {
        "title": "Music / Dance / Drama Coordinator",
        "permissions": {"dashboard.view", "students.view", "library.manage"},
        "cards": ["audio_library", "announcements", "library_desk"],
    },
    "scouts_coordinator": {
        "title": "Scouts / Brigade Coordinator",
        "permissions": {"dashboard.view", "students.view", "attendance.view"},
        "cards": ["attendance_today", "announcements", "library_desk"],
    },
    "careers_officer": {
        "title": "Careers Officer",
        "permissions": {"dashboard.view", "students.view", "careers.manage"},
        "cards": ["careers_pathways", "announcements"],
    },
    # -- external and community -----------------------------------------
    # A parent sees only the children linked to their account.
    "parent": {
        "title": "Parent / Guardian",
        "permissions": {"dashboard.view"},
        "cards": ["my_children", "child_progress", "child_fees", "announcements"],
    },
    "board_chair": {
        "title": "Board Chairperson",
        "permissions": {"dashboard.view", "reports.view", "reports.approve",
                        "finance.view"},
        "cards": ["school_overview", "fees_summary", "results_summary",
                  "announcements"],
    },
    "board_member": {
        "title": "Board Member",
        "permissions": {"dashboard.view", "reports.view"},
        "cards": ["school_overview", "results_summary", "announcements"],
    },
    "pta_chair": {
        "title": "PTA Chairperson",
        "permissions": {"dashboard.view", "reports.view"},
        "cards": ["school_overview", "announcements", "fees_summary"],
    },
    "pta_member": {
        "title": "PTA Member",
        "permissions": {"dashboard.view"},
        "cards": ["announcements", "school_overview"],
    },
}

# Parents, the board and the PTA need a login, so their accounts are stored in
# the teachers table. They are not school staff: this SQL fragment keeps them
# out of staff lists and staff counts.
STAFF_SQL = (
    "lower(coalesce(role, '')) NOT IN "
    "('parent', 'guardian', 'parent / guardian', 'board member', "
    "'board chairperson', 'board chair', 'pta member', 'pta chairperson', "
    "'pta chair')"
)

# Common ways people type a role, mapped to the canonical key.
_ALIASES = {
    "admin": "system_admin",
    "administrator": "system_admin",
    "system administrator": "system_admin",
    "super admin": "system_admin",
    "superadmin": "system_admin",
    "head": "headteacher",
    "head teacher": "headteacher",
    "headteacher": "headteacher",
    "head master": "headteacher",
    "headmistress": "headteacher",
    "principal": "headteacher",
    "deputy": "deputy_headteacher",
    "deputy head": "deputy_headteacher",
    "deputy head teacher": "deputy_headteacher",
    "deputy headteacher": "deputy_headteacher",
    "deputy head teacher - academics": "deputy_academics",
    "deputy academics": "deputy_academics",
    "deputy head teacher - finance": "deputy_finance",
    "deputy finance": "deputy_finance",
    "deputy head teacher - hr": "deputy_hr",
    "deputy hr": "deputy_hr",
    "deputy head teacher - welfare": "deputy_welfare",
    "deputy welfare": "deputy_welfare",
    "deputy head teacher - public relations": "deputy_pr",
    "deputy pr": "deputy_pr",
    "deputy head teacher - quality assurance": "deputy_qa",
    "deputy qa": "deputy_qa",
    "deputy head teacher - co-curricular": "deputy_cocurricular",
    "deputy co-curricular": "deputy_cocurricular",
    "deputy head teacher - careers": "deputy_careers",
    "deputy careers": "deputy_careers",
    "deputy head teacher - school plant": "deputy_plant",
    "deputy plant": "deputy_plant",
    "deputy head teacher - ict": "deputy_ict",
    "deputy ict": "deputy_ict",
    "dos": "dos",
    "director of studies": "dos",
    "assistant dos": "assistant_dos",
    "assistant director of studies": "assistant_dos",
    "dean": "dean",
    "dean of studies": "dean",
    "academic dean": "dean",
    "skilling dean": "skilling_dean",
    "dean of skilling": "skilling_dean",
    "assistant dean": "assistant_dean",
    "careers dean": "careers_dean",
    "dean of careers": "careers_dean",
    "career dean": "careers_dean",
    "qa dean": "qa_dean",
    "dean of quality assurance": "qa_dean",
    "quality assurance": "qa_dean",
    "year head": "year_head",
    "hod": "hod",
    "head of department": "hod",
    "examinations officer": "exams_officer",
    "exams officer": "exams_officer",
    "senior man": "senior_man",
    "senior woman": "senior_woman",
    "counsellor": "counsellor",
    "counselor": "counsellor",
    "chaplain": "chaplain",
    "discipline officer": "discipline_officer",
    "house master": "house_master",
    "house mistress": "house_master",
    "class teacher": "class_teacher",
    "classteacher": "class_teacher",
    "assistant class teacher": "assistant_class_teacher",
    "games teacher": "games_teacher",
    "sports teacher": "games_teacher",
    "normal teacher": "teacher",
    "teacher": "teacher",
    "normal student": "student",
    "student": "student",
    # Finance
    "bursar": "bursar",
    "accounts": "bursar",
    "accountant": "bursar",
    "finance": "bursar",
    "assistant bursar": "assistant_bursar",
    "cashier": "cashier",
    "accounts officer": "accounts_officer",
    "procurement officer": "procurement_officer",
    "procurement": "procurement_officer",
    "storekeeper": "storekeeper",
    "assistant storekeeper": "assistant_storekeeper",
    # HR and operations
    "hr officer": "hr_officer",
    "human resource officer": "hr_officer",
    "librarian": "librarian",
    "library": "librarian",
    "nurse": "nurse",
    "school nurse": "nurse",
    "matron": "nurse",
    "ict": "ict_support",
    "ict support": "ict_support",
    "it support": "ict_support",
    "technician": "ict_support",
    "ict administrator": "ict_admin",
    "ict admin": "ict_admin",
    "secretary": "secretary",
    "school secretary": "secretary",
    "clerk": "secretary",
    "administrative assistant": "secretary",
    "head teacher's secretary": "head_secretary",
    "head secretary": "head_secretary",
    "head cook": "head_cook",
    "assistant cook": "assistant_cook",
    "compound supervisor": "compound_supervisor",
    "security officer": "security_officer",
    "security": "security_officer",
    # Co-curricular
    "sports coordinator": "sports_coordinator",
    "club patron": "club_patron",
    "club patroness": "club_patron",
    "music coordinator": "music_coordinator",
    "drama coordinator": "music_coordinator",
    "scouts coordinator": "scouts_coordinator",
    "brigade coordinator": "scouts_coordinator",
    "careers officer": "careers_officer",
    # External
    "parent": "parent",
    "guardian": "parent",
    "parent / guardian": "parent",
    "board chairperson": "board_chair",
    "board chair": "board_chair",
    "board member": "board_member",
    "pta chairperson": "pta_chair",
    "pta chair": "pta_chair",
    "pta member": "pta_member",
}

# Short group shown on the sign-in page and the dashboard badge.
GROUPS = {
    "student": "Student",
    "teacher": "Teacher",
    "staff": "Staff",
}

GROUP_OF = {
    "student": "student",
    "teacher": "teacher",
    "class_teacher": "teacher",
    "assistant_class_teacher": "teacher",
    "games_teacher": "teacher",
    "hod": "teacher",
    "dean": "teacher",
    "assistant_dean": "teacher",
    "dos": "teacher",
    "assistant_dos": "teacher",
    "year_head": "teacher",
    "exams_officer": "teacher",
    "deputy_headteacher": "staff",
    "deputy_academics": "staff",
    "deputy_finance": "staff",
    "deputy_hr": "staff",
    "deputy_welfare": "staff",
    "deputy_pr": "staff",
    "deputy_qa": "staff",
    "deputy_cocurricular": "staff",
    "deputy_careers": "staff",
    "deputy_plant": "staff",
    "deputy_ict": "staff",
    "headteacher": "staff",
    "skilling_dean": "staff",
    "careers_dean": "staff",
    "qa_dean": "staff",
    "senior_man": "staff",
    "senior_woman": "staff",
    "counsellor": "staff",
    "chaplain": "staff",
    "discipline_officer": "staff",
    "house_master": "staff",
    "bursar": "staff",
    "assistant_bursar": "staff",
    "cashier": "staff",
    "accounts_officer": "staff",
    "procurement_officer": "staff",
    "storekeeper": "staff",
    "assistant_storekeeper": "staff",
    "hr_officer": "staff",
    "librarian": "staff",
    "nurse": "staff",
    "ict_admin": "staff",
    "ict_support": "staff",
    "secretary": "staff",
    "head_secretary": "staff",
    "head_cook": "staff",
    "assistant_cook": "staff",
    "compound_supervisor": "staff",
    "security_officer": "staff",
    "sports_coordinator": "staff",
    "club_patron": "staff",
    "music_coordinator": "staff",
    "scouts_coordinator": "staff",
    "careers_officer": "staff",
    "parent": "staff",
    "board_chair": "staff",
    "board_member": "staff",
    "pta_chair": "staff",
    "pta_member": "staff",
    "system_admin": "staff",
}


def normalize_role(raw: str | None, is_admin: bool = False) -> str:
    """
    Convert whatever is stored in the database into a canonical role key.

    Leadership accounts created before this system stored free text such as
    "Director of Studies" or "Normal teacher"; those are matched by alias.
    An unknown role is never upgraded: it becomes a student (or a teacher when
    the account is flagged as staff), so it cannot gain extra access.
    """
    if not raw:
        return "system_admin" if is_admin else "student"
    clean = str(raw).strip().lower()
    if clean in ROLES:  # the machine key itself, e.g. "hod" or "parent"
        return clean
    key = _ALIASES.get(clean)
    if key:
        return key
    # Unknown free text: keep the account usable as a teacher/student.
    return "teacher" if is_admin else "student"


def role_title(role: str) -> str:
    """Human-readable title for a role key."""
    return ROLES.get(role, ROLES["student"])["title"]


def group_of(role: str) -> str:
    """Student, teacher or staff — the three sign-in groups."""
    return GROUP_OF.get(role, "student")


def can(role: str, permission: str) -> bool:
    """True when `role` holds `permission` (system_admin holds everything)."""
    permissions = ROLES.get(role, ROLES["student"])["permissions"]
    return "*" in permissions or permission in permissions


def cards_for(role: str) -> list[str]:
    """Dashboard card keys for a role."""
    return list(ROLES.get(role, ROLES["student"])["cards"])


def all_roles() -> list[dict]:
    """Serialisable list of roles, used by the admin console."""
    return [
        {
            "key": key,
            "title": definition["title"],
            "group": group_of(key),
            "permissions": sorted(definition["permissions"]),
            "cards": definition["cards"],
        }
        for key, definition in ROLES.items()
    ]
