-- 0036_phase2_fixes_teacher_students.sql
-- Phase 2 Fixes:
-- 1) Explicit teacher_student_assignments + SQL relationship check auth_is_teacher_of_student
-- 2) Tighten hifz_assignments, recitation_submissions, and recitations Storage RLS so access ends when relationship ends
-- 3) Track retention days snapshots on guardian_consents + 'superseded' status for re-consent when retention lengthens

-- ============================================================================
-- 1. Explicit Teacher-Student Assignments (Admin Managed)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.teacher_student_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  assigned_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (teacher_id <> student_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_student_active
  ON public.teacher_student_assignments (teacher_id, student_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_tsa_teacher_active
  ON public.teacher_student_assignments (teacher_id, status);

CREATE INDEX IF NOT EXISTS idx_tsa_student_active
  ON public.teacher_student_assignments (student_id, status);

DROP TRIGGER IF EXISTS trg_teacher_student_assignments_updated_at
  ON public.teacher_student_assignments;
CREATE TRIGGER trg_teacher_student_assignments_updated_at
  BEFORE UPDATE ON public.teacher_student_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.teacher_student_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tsa_read ON public.teacher_student_assignments;
CREATE POLICY tsa_read ON public.teacher_student_assignments
  FOR SELECT TO authenticated
  USING (
    teacher_id = auth.uid()
    OR student_id = auth.uid()
    OR public.auth_has_permission('users.read')
    OR public.auth_has_permission('courses.read')
  );

DROP POLICY IF EXISTS tsa_admin_write ON public.teacher_student_assignments;
CREATE POLICY tsa_admin_write ON public.teacher_student_assignments
  FOR ALL TO authenticated
  USING (
    public.auth_has_permission('users.write')
    OR public.auth_has_permission('enrollments.write')
    OR public.auth_has_permission('courses.write')
  )
  WITH CHECK (
    public.auth_has_permission('users.write')
    OR public.auth_has_permission('enrollments.write')
    OR public.auth_has_permission('courses.write')
  );

-- ============================================================================
-- 2. Relationship Helper & End-of-Relationship RLS Enforcement
-- ============================================================================

CREATE OR REPLACE FUNCTION public.auth_is_teacher_of_student(
  p_teacher_id uuid,
  p_student_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p_teacher_id IS NOT NULL
    AND p_student_id IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.enrollments e
        JOIN public.courses c ON c.id = e.course_id
        WHERE e.user_id = p_student_id
          AND e.status = 'active'
          AND e.deleted_at IS NULL
          AND (e.expires_at IS NULL OR e.expires_at > now())
          AND c.teacher_id = p_teacher_id
          AND c.deleted_at IS NULL
      )
      OR EXISTS (
        SELECT 1
        FROM public.teacher_student_assignments tsa
        WHERE tsa.teacher_id = p_teacher_id
          AND tsa.student_id = p_student_id
          AND tsa.status = 'active'
      )
    );
$$;

REVOKE ALL ON FUNCTION public.auth_is_teacher_of_student(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_is_teacher_of_student(uuid, uuid) TO authenticated;

-- Tighten hifz_assignments so teachers lose read/write access when student relationship ends
DROP POLICY IF EXISTS hifz_read ON public.hifz_assignments;
CREATE POLICY hifz_read ON public.hifz_assignments
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      student_id = auth.uid()
      OR (
        teacher_id = auth.uid()
        AND public.auth_is_teacher_of_student(auth.uid(), student_id)
      )
      OR public.auth_has_permission('courses.read')
    )
  );

DROP POLICY IF EXISTS hifz_teacher_admin_write ON public.hifz_assignments;
CREATE POLICY hifz_teacher_admin_write ON public.hifz_assignments
  FOR ALL TO authenticated
  USING (
    (
      teacher_id = auth.uid()
      AND public.auth_is_teacher_of_student(auth.uid(), student_id)
    )
    OR public.auth_has_permission('courses.write')
  )
  WITH CHECK (
    (
      teacher_id = auth.uid()
      AND public.auth_is_teacher_of_student(auth.uid(), student_id)
    )
    OR public.auth_has_permission('courses.write')
  );

-- Tighten recitation_submissions so teachers lose read/update access when student relationship ends
DROP POLICY IF EXISTS recitations_read ON public.recitation_submissions;
CREATE POLICY recitations_read ON public.recitation_submissions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      student_id = auth.uid()
      OR (
        teacher_id = auth.uid()
        AND public.auth_is_teacher_of_student(auth.uid(), student_id)
      )
      OR public.auth_has_permission('courses.read')
      OR public.auth_has_permission('users.read')
    )
  );

DROP POLICY IF EXISTS recitations_teacher_admin_update ON public.recitation_submissions;
CREATE POLICY recitations_teacher_admin_update ON public.recitation_submissions
  FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL AND (
      (
        teacher_id = auth.uid()
        AND public.auth_is_teacher_of_student(auth.uid(), student_id)
      )
      OR public.auth_has_permission('courses.write')
    )
  )
  WITH CHECK (
    (
      teacher_id = auth.uid()
      AND public.auth_is_teacher_of_student(auth.uid(), student_id)
    )
    OR public.auth_has_permission('courses.write')
  );

-- Tighten recitations Storage bucket access to require active relationship
DROP POLICY IF EXISTS storage_recitations_owner_read ON storage.objects;
CREATE POLICY storage_recitations_owner_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'recitations'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.auth_has_permission('users.read')
      OR public.auth_has_permission('courses.read')
      OR EXISTS (
        SELECT 1
        FROM public.recitation_submissions rs
        JOIN public.media_assets ma ON ma.id = rs.audio_media_id
        WHERE ma.bucket = 'recitations'
          AND ma.storage_path = name
          AND rs.teacher_id = auth.uid()
          AND rs.deleted_at IS NULL
          AND public.auth_is_teacher_of_student(auth.uid(), rs.student_id)
      )
    )
  );

-- ============================================================================
-- 3. Guardian Consents: Retention Snapshots & Superseded Status
-- ============================================================================

ALTER TABLE public.guardian_consents
  ADD COLUMN IF NOT EXISTS retention_days_reviewed_snapshot integer NOT NULL DEFAULT 90,
  ADD COLUMN IF NOT EXISTS retention_days_unreviewed_snapshot integer NOT NULL DEFAULT 180;

ALTER TABLE public.guardian_consents
  DROP CONSTRAINT IF EXISTS guardian_consents_status_check;

ALTER TABLE public.guardian_consents
  ADD CONSTRAINT guardian_consents_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn', 'superseded'));
