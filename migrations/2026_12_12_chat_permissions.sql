-- Chat permission: a learner may write to a staff member only after a class
-- teacher (or someone above) allows it.
-- Author : Newton Paul
-- Project: Mengo Hub School (MHS)
-- Created: 2026-12-12

CREATE TABLE IF NOT EXISTS chat_permissions (
    id          SERIAL PRIMARY KEY,
    student_id  TEXT NOT NULL,
    staff_id    TEXT NOT NULL,
    granted_by  TEXT,
    created_at  TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE (student_id, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_permissions_student ON chat_permissions (student_id);
CREATE INDEX IF NOT EXISTS idx_chat_permissions_staff   ON chat_permissions (staff_id);
