-- Mengo-Hub migration: guardian link
-- Created: 2026-12-14
--
-- A parent or guardian signs in as an ordinary account whose role is
-- "Parent". The account sees only the learners whose guardian_username
-- matches its own username. No other student record is reachable.

ALTER TABLE students
    ADD COLUMN IF NOT EXISTS guardian_username VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_students_guardian
    ON students (lower(guardian_username));
