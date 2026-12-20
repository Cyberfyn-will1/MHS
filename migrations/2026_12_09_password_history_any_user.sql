-- Teacher and staff accounts need a password history too.
--
-- The original schema pointed password_history.user_id at students(id) only.
-- A teacher who changed the issued password (every first sign-in) hit a foreign
-- key error and saw "Something went wrong on our side". Drop that link: the
-- column holds a students.id or a teachers.id, and the account table is already
-- recorded on the onboarding row.

ALTER TABLE password_history
    DROP CONSTRAINT IF EXISTS password_history_user_id_fkey;

ALTER TABLE password_history
    ALTER COLUMN user_id TYPE VARCHAR(64);
