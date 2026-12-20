-- MHS migration: explicit first-login password reset state.
-- The application and regression suite read/write this field for both
-- student and teacher accounts. Keep it integer-compatible with existing
-- queries that compare the flag to 0/1.
ALTER TABLE students
    ADD COLUMN IF NOT EXISTS must_reset_password INTEGER NOT NULL DEFAULT 0;

ALTER TABLE teachers
    ADD COLUMN IF NOT EXISTS must_reset_password INTEGER NOT NULL DEFAULT 0;
