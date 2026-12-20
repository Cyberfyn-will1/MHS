-- ---------------------------------------------------------------------------
-- MHS production baseline migration
-- Author : Newton Paul
-- Created: 2026-12-05
-- Purpose: Add the tables and columns the production code relies on. Every
--          statement is idempotent, so this file is safe to run repeatedly.
-- ---------------------------------------------------------------------------

-- Server-side sessions (replaces the client-written session cookie) ----------
CREATE TABLE IF NOT EXISTS user_sessions (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL,
    user_table      TEXT NOT NULL DEFAULT 'students',
    token_hash      TEXT NOT NULL UNIQUE,
    csrf_token      TEXT NOT NULL,
    role            TEXT NOT NULL,
    ip              TEXT,
    user_agent      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen       TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at      TIMESTAMPTZ NOT NULL,
    revoked_at      TIMESTAMPTZ,
    revoked_reason  TEXT
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user   ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON user_sessions (expires_at)
    WHERE revoked_at IS NULL;

-- First-login onboarding progress -------------------------------------------
CREATE TABLE IF NOT EXISTS user_onboarding (
    user_id             TEXT PRIMARY KEY,
    user_table          TEXT NOT NULL DEFAULT 'students',
    terms_accepted_at   TIMESTAMPTZ,
    profile_completed_at TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Account state and optional profile fields ---------------------------------
ALTER TABLE students ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Audit and recovery detail -------------------------------------------------
ALTER TABLE loginlogs    ADD COLUMN IF NOT EXISTS detail      TEXT;
ALTER TABLE loginlogs    ADD COLUMN IF NOT EXISTS request_id  TEXT;
ALTER TABLE password_history ADD COLUMN IF NOT EXISTS reason  TEXT DEFAULT 'previous';
ALTER TABLE feedback     ADD COLUMN IF NOT EXISTS rating      INTEGER;

-- Feature flag uniqueness ---------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_feature_toggles_name
    ON feature_toggles (feature_name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_system_configuration_key
    ON system_configuration (config_key);

-- Case-insensitive lookups (replaces SQLite's COLLATE NOCASE) ---------------
CREATE INDEX IF NOT EXISTS idx_students_username_lower  ON students (lower(username));
CREATE INDEX IF NOT EXISTS idx_teachers_username_lower  ON teachers (lower(username));
CREATE INDEX IF NOT EXISTS idx_students_fullname_lower  ON students (lower(fullname));
CREATE INDEX IF NOT EXISTS idx_teachers_fullname_lower  ON teachers (lower(fullname));

-- Query indexes used by the dashboards and message threads ------------------
CREATE INDEX IF NOT EXISTS idx_loginlogs_time      ON loginlogs (logintime DESC);
CREATE INDEX IF NOT EXISTS idx_loginlogs_action    ON loginlogs (action, logintime DESC);
CREATE INDEX IF NOT EXISTS idx_messages_thread     ON messages (student_id, teacher_id, created_at);
CREATE INDEX IF NOT EXISTS idx_assignments_target  ON assignments (stream, class, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_created    ON feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_performance_student ON student_performance (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_performance_subject ON student_performance (subject);
CREATE INDEX IF NOT EXISTS idx_payments_created    ON payments (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_updates_created     ON updates (created_at DESC);
