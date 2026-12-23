-- Public learner registration, verified guardian approval and trial entitlements.
CREATE TABLE IF NOT EXISTS pending_registrations (
    id BIGSERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    username TEXT NOT NULL,
    fullname TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    date_of_birth DATE NOT NULL,
    guardian_email TEXT,
    email_token_hash CHAR(64) NOT NULL,
    guardian_token_hash CHAR(64),
    email_verified_at TIMESTAMPTZ,
    guardian_verified_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS pending_registrations_email_unique
    ON pending_registrations (lower(email));
CREATE INDEX IF NOT EXISTS pending_registrations_expiry_idx
    ON pending_registrations (expires_at);

CREATE TABLE IF NOT EXISTS trial_access (
    user_id VARCHAR(32) PRIMARY KEY,
    starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ends_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'expired', 'converted', 'revoked')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trial_access_expiry_idx ON trial_access (ends_at, status);

CREATE TABLE IF NOT EXISTS learning_milestones (
    id BIGSERIAL PRIMARY KEY,
    user_id VARCHAR(32) NOT NULL,
    subject TEXT NOT NULL,
    topic TEXT NOT NULL,
    phase TEXT NOT NULL CHECK (phase IN ('foundation', 'practice', 'mastery')),
    milestone_key TEXT NOT NULL,
    achieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (user_id, subject, topic, milestone_key)
);
CREATE INDEX IF NOT EXISTS learning_milestones_user_idx
    ON learning_milestones (user_id, achieved_at DESC);

-- These tables are only accessed through the trusted Flask server.
-- No browser-facing Supabase policy is granted.
ALTER TABLE pending_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE trial_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_milestones ENABLE ROW LEVEL SECURITY;
