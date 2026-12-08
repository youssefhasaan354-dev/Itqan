-- 0015_quizzes_and_view_hardening.sql
-- Phase 2c-1: Adds created_by on quizzes, tightens quizzes_read and questions_read
-- so enrolled students only see published quizzes of published courses, and scopes
-- student_quiz_options_view (hiding answer keys completely from students).

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

DROP POLICY IF EXISTS quizzes_read ON public.quizzes;
CREATE POLICY quizzes_read ON public.quizzes
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      (
        status = 'published'
        AND EXISTS (
          SELECT 1
          FROM public.courses c
          WHERE c.id = course_id
            AND c.status = 'published'
            AND c.deleted_at IS NULL
        )
        AND public.auth_is_enrolled(course_id)
      )
      OR public.auth_teaches_course(course_id)
      OR public.auth_has_permission('quizzes.read')
    )
  );

DROP POLICY IF EXISTS questions_read ON public.questions;
CREATE POLICY questions_read ON public.questions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1
      FROM public.quizzes q
      JOIN public.courses c ON c.id = q.course_id
      WHERE q.id = quiz_id
        AND q.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND (
          (
            q.status = 'published'
            AND c.status = 'published'
            AND public.auth_is_enrolled(q.course_id)
          )
          OR public.auth_teaches_course(q.course_id)
          OR public.auth_has_permission('quizzes.read')
        )
    )
  );

-- Student-safe quiz options view: excludes is_correct, correct_order, and blank_answer,
-- and restricts visibility to enrolled authenticated students (on published quiz+course),
-- course teachers, and quizzes.read permission holders.
CREATE OR REPLACE VIEW public.student_quiz_options_view AS
SELECT
  o.id,
  o.question_id,
  o.label_ar,
  o.sort_order
FROM public.options o
JOIN public.questions qu ON qu.id = o.question_id
JOIN public.quizzes q ON q.id = qu.quiz_id
JOIN public.courses c ON c.id = q.course_id
WHERE qu.deleted_at IS NULL
  AND q.deleted_at IS NULL
  AND c.deleted_at IS NULL
  AND (
    (
      q.status = 'published'
      AND c.status = 'published'
      AND public.auth_is_enrolled(q.course_id)
    )
    OR public.auth_teaches_course(q.course_id)
    OR public.auth_has_permission('quizzes.read')
  );

REVOKE ALL ON public.student_quiz_options_view FROM anon;
GRANT SELECT ON public.student_quiz_options_view TO authenticated;
