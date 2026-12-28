-- Stage 2: Per-student memorisation plan & placement test results (reusing hifz, khatma, quizzes, halaqat)

CREATE TABLE IF NOT EXISTS public.student_memorisation_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  teacher_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  plan_date date NOT NULL DEFAULT CURRENT_DATE,
  new_hifz_target text NOT NULL DEFAULT '',
  review_target text NOT NULL DEFAULT '',
  daily_wird_target text NOT NULL DEFAULT '',
  new_hifz_done boolean NOT NULL DEFAULT false,
  review_done boolean NOT NULL DEFAULT false,
  daily_wird_done boolean NOT NULL DEFAULT false,
  teacher_note text,
  checked_off_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, plan_date)
);

CREATE TABLE IF NOT EXISTS public.placement_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  quiz_id uuid REFERENCES public.quizzes (id) ON DELETE SET NULL,
  attempt_id uuid REFERENCES public.attempts (id) ON DELETE SET NULL,
  score_percentage numeric(5,2) NOT NULL DEFAULT 0,
  suggested_level text NOT NULL CHECK (suggested_level IN ('beginner', 'intermediate', 'advanced')),
  suggested_halaqa_id uuid REFERENCES public.halaqat (id) ON DELETE SET NULL,
  confirmed_level text CHECK (confirmed_level IS NULL OR confirmed_level IN ('beginner', 'intermediate', 'advanced')),
  confirmed_halaqa_id uuid REFERENCES public.halaqat (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'confirmed')),
  confirmed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.student_memorisation_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS memorisation_plans_read ON public.student_memorisation_plans;
CREATE POLICY memorisation_plans_read ON public.student_memorisation_plans
  FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR teacher_id = auth.uid()
    OR public.auth_is_approved_parent_of(student_id)
    OR public.auth_has_permission('courses.write')
  );

DROP POLICY IF EXISTS memorisation_plans_teacher_admin_write ON public.student_memorisation_plans;
CREATE POLICY memorisation_plans_teacher_admin_write ON public.student_memorisation_plans
  FOR ALL TO authenticated
  USING (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'))
  WITH CHECK (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'));

ALTER TABLE public.placement_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS placement_results_read ON public.placement_results;
CREATE POLICY placement_results_read ON public.placement_results
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_is_approved_parent_of(user_id)
    OR public.auth_has_permission('users.manage')
    OR public.auth_has_permission('courses.write')
  );

DROP POLICY IF EXISTS placement_results_admin_write ON public.placement_results;
CREATE POLICY placement_results_admin_write ON public.placement_results
  FOR ALL TO authenticated
  USING (public.auth_has_permission('users.manage') OR public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('users.manage') OR public.auth_has_permission('courses.write'));
