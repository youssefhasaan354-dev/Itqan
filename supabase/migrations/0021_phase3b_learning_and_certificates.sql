-- 0021_phase3b_learning_and_certificates.sql
-- Phase 3b: Learning experience hardening, daily study activity tracking, and public certificate verification.

-- 1) Tighten attempts INSERT policy: non-enrolled students MUST NOT submit attempts even directly via Supabase client,
-- and quizzes must be published inside published courses.
DROP POLICY IF EXISTS attempts_insert_self ON public.attempts;
CREATE POLICY attempts_insert_self ON public.attempts
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.quizzes q
      JOIN public.courses c ON c.id = q.course_id
      WHERE q.id = quiz_id
        AND q.deleted_at IS NULL
        AND q.status = 'published'
        AND c.deleted_at IS NULL
        AND c.status = 'published'
        AND public.auth_is_enrolled(q.course_id)
    )
  );

-- 2) Tighten lesson_resources_paywall_read so free preview requires published lesson + published course
DROP POLICY IF EXISTS lesson_resources_paywall_read ON public.lesson_resources;
CREATE POLICY lesson_resources_paywall_read ON public.lesson_resources
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.lessons l
      JOIN public.courses c ON c.id = l.course_id
      WHERE l.id = lesson_id
        AND l.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND (
          (
            l.is_free_preview = true
            AND l.status = 'published'
            AND c.status = 'published'
          )
          OR (
            l.status = 'published'
            AND c.status = 'published'
            AND public.auth_is_enrolled(l.course_id)
          )
          OR public.auth_teaches_course(l.course_id)
          OR public.auth_has_permission('courses.read')
        )
    )
  );

-- 3) Daily learning stats for accurate streak & daily goal progress tracking
CREATE TABLE IF NOT EXISTS public.learning_daily_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  activity_date date NOT NULL DEFAULT CURRENT_DATE,
  seconds_studied integer NOT NULL DEFAULT 0 CHECK (seconds_studied >= 0),
  lessons_completed integer NOT NULL DEFAULT 0 CHECK (lessons_completed >= 0),
  quizzes_submitted integer NOT NULL DEFAULT 0 CHECK (quizzes_submitted >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, activity_date)
);

CREATE INDEX IF NOT EXISTS idx_learning_daily_user_date
  ON public.learning_daily_stats (user_id, activity_date DESC);

DROP TRIGGER IF EXISTS trg_learning_daily_stats_updated ON public.learning_daily_stats;
CREATE TRIGGER trg_learning_daily_stats_updated
  BEFORE UPDATE ON public.learning_daily_stats
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.learning_daily_stats ENABLE ROW LEVEL SECURITY;

-- Students read only their own daily study stats; server actions write via service role
DROP POLICY IF EXISTS learning_daily_stats_owner_read ON public.learning_daily_stats;
CREATE POLICY learning_daily_stats_owner_read ON public.learning_daily_stats
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- 4) Safe public certificate verification RPC (by exact verification_code; returns zero PII / user_id)
CREATE OR REPLACE FUNCTION public.verify_certificate_by_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(btrim(COALESCE(p_code, '')));
  v_cert record;
BEGIN
  IF length(v_clean) < 6 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    verification_code,
    student_name_snapshot,
    course_title_snapshot,
    issued_at,
    revoked_at
  INTO v_cert
  FROM public.certificates
  WHERE upper(verification_code) = v_clean
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'verification_code', v_cert.verification_code,
    'student_name_snapshot', v_cert.student_name_snapshot,
    'course_title_snapshot', v_cert.course_title_snapshot,
    'issued_at', v_cert.issued_at,
    'revoked_at', v_cert.revoked_at,
    'is_revoked', v_cert.revoked_at IS NOT NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_certificate_by_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate_by_code(text) TO anon, authenticated;
