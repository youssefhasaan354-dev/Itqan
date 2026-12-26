-- 0037_phase3_teacher_area_attendance.sql
-- Prompt 3.0 Phase 3: Teacher Area — Live Session Attendance & Teacher Notes

ALTER TABLE public.live_sessions
  ADD COLUMN IF NOT EXISTS teacher_session_notes text;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS attendance_status text NOT NULL DEFAULT 'pending'
    CHECK (attendance_status IN ('pending', 'present', 'absent', 'excused')),
  ADD COLUMN IF NOT EXISTS attendance_notes text,
  ADD COLUMN IF NOT EXISTS attendance_marked_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attendance_marked_at timestamptz;
