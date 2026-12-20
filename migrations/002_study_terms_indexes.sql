-- ---------------------------------------------------------------------------
-- MHS migration 002 - study studio, terms acceptance, faster reads
-- Author : Newton Paul
-- Created: 2026-12-09
-- Purpose: Store terms acceptance with an audit trail and add the indexes the
--          dashboards and study screens use. Every statement is idempotent.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS terms_acceptances (
    id          BIGSERIAL PRIMARY KEY,
    user_id     TEXT NOT NULL,
    user_table  TEXT NOT NULL DEFAULT 'students',
    version     TEXT NOT NULL,
    ip_hash     TEXT,
    user_agent  TEXT,
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_terms_user_version
    ON terms_acceptances (user_id, version);
CREATE INDEX IF NOT EXISTS idx_terms_accepted_at
    ON terms_acceptances (accepted_at DESC);

-- Dashboard lookups ---------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_students_class          ON students (class);
CREATE INDEX IF NOT EXISTS idx_students_role           ON students (role);
CREATE INDEX IF NOT EXISTS idx_students_payment        ON students (payment_status);
CREATE INDEX IF NOT EXISTS idx_students_active         ON students (is_active) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_teachers_role           ON teachers (role);

-- Practice results: subject average, low scorers, one learner's history ------
CREATE INDEX IF NOT EXISTS idx_performance_subject_score
    ON student_performance (subject, score);
CREATE INDEX IF NOT EXISTS idx_performance_low
    ON student_performance (score) WHERE score < 50;
CREATE INDEX IF NOT EXISTS idx_performance_recent
    ON student_performance (created_at DESC);

-- Live session lookups -------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_sessions_expiry
    ON user_sessions (expires_at) WHERE revoked_at IS NULL;

-- Messages and announcements -------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_assignments_due         ON assignments (due_date);
CREATE INDEX IF NOT EXISTS idx_updates_published       ON updates (created_at DESC);

-- Keep table statistics fresh so the planner picks these indexes.
ANALYZE students;
ANALYZE teachers;
ANALYZE student_performance;
