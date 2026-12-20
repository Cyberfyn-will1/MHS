-- Indexes for the dashboard and roster queries.
--
-- Author : Newton Paul
-- Project: Mengo Hub School (MHS)
-- Created: 2026-12-14
-- Purpose: The dashboard asks for today's register, unread messages, fee
--          status and staff role counts on every load. Each of those reads
--          scans a whole table without the matching index, and the scan grows
--          with the school. Every statement is guarded so an older database
--          that lacks one of these tables still migrates cleanly.

DO $$
BEGIN
    IF to_regclass('public.attendance') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_attendance_date
            ON attendance (date);
        CREATE INDEX IF NOT EXISTS idx_attendance_status_date
            ON attendance (status, date DESC);
    END IF;

    IF to_regclass('public.payments') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_payments_status
            ON payments (status);
        CREATE INDEX IF NOT EXISTS idx_payments_student
            ON payments (student_id, created_at DESC);
    END IF;

    IF to_regclass('public.messages') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_messages_unread
            ON messages (teacher_id) WHERE is_read = 0;
    END IF;

    IF to_regclass('public.teachers') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_teachers_role_lower
            ON teachers (lower(coalesce(role, '')));
    END IF;

    IF to_regclass('public.students') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_students_class_active
            ON students (class) WHERE is_admin = 0;
    END IF;

    IF to_regclass('public.student_performance') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_performance_student_subject
            ON student_performance (student_id, subject);
    END IF;
END $$;
