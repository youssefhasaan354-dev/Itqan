-- Stage 3: Academy Hub sections (additive, reusing announcements & testimonials)
-- Strict RLS: no private student-teacher chat, no public student rankings,
-- meeting/group links hidden from non-members, minimal child data + guardian consent.

-- 1) Admissions
CREATE TABLE IF NOT EXISTS public.admission_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  birth_year integer,
  is_minor boolean NOT NULL DEFAULT false,
  guardian_name text,
  guardian_phone text,
  guardian_consent boolean NOT NULL DEFAULT false,
  desired_track_slug text,
  level text NOT NULL DEFAULT 'beginner' CHECK (level IN ('beginner', 'intermediate', 'advanced')),
  notes text,
  placement_test_url text,
  placement_test_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'interview', 'accepted', 'rejected', 'converted')),
  review_notes text,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  converted_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

ALTER TABLE public.admission_applications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admission_applications_admin_all ON public.admission_applications;
CREATE POLICY admission_applications_admin_all ON public.admission_applications
  FOR ALL TO authenticated
  USING (public.auth_has_permission('users.manage') OR public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('users.manage') OR public.auth_has_permission('courses.write'));

-- 2) Halaqat / Groups (meeting_url & group_url strictly protected by RLS)
CREATE TABLE IF NOT EXISTS public.halaqat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  description_ar text,
  teacher_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  capacity integer NOT NULL DEFAULT 15 CHECK (capacity BETWEEN 1 AND 200),
  schedule_ar text,
  timezone text NOT NULL DEFAULT 'Africa/Cairo',
  days_of_week smallint[] NOT NULL DEFAULT '{}',
  start_time_local time,
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 15 AND 240),
  meeting_url text,
  group_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.halaqa_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  halaqa_id uuid NOT NULL REFERENCES public.halaqat (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'left')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (halaqa_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.halaqa_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  halaqa_id uuid NOT NULL REFERENCES public.halaqat (id) ON DELETE CASCADE,
  session_date date NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'excused', 'late')),
  note text,
  recorded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (halaqa_id, session_date, user_id)
);

CREATE OR REPLACE FUNCTION public.auth_is_halaqa_member(p_halaqa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.halaqa_members m
    WHERE m.halaqa_id = p_halaqa_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_teaches_halaqa(p_halaqa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.halaqat h
    WHERE h.id = p_halaqa_id
      AND h.teacher_id = auth.uid()
      AND h.deleted_at IS NULL
  );
$$;

-- Safe public catalog view WITHOUT meeting_url / group_url
CREATE OR REPLACE VIEW public.public_halaqat_view
WITH (security_invoker = false)
AS
SELECT
  id,
  slug,
  title_ar,
  description_ar,
  teacher_id,
  capacity,
  schedule_ar,
  timezone,
  days_of_week,
  start_time_local,
  duration_minutes,
  status,
  created_at
FROM public.halaqat
WHERE deleted_at IS NULL AND status = 'published';

GRANT SELECT ON public.public_halaqat_view TO anon, authenticated;

ALTER TABLE public.halaqat ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS halaqat_member_teacher_admin_read ON public.halaqat;
CREATE POLICY halaqat_member_teacher_admin_read ON public.halaqat
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.auth_is_halaqa_member(id)
      OR teacher_id = auth.uid()
      OR public.auth_has_permission('sessions.write')
      OR public.auth_has_permission('courses.write')
    )
  );

DROP POLICY IF EXISTS halaqat_admin_write ON public.halaqat;
CREATE POLICY halaqat_admin_write ON public.halaqat
  FOR ALL TO authenticated
  USING (public.auth_has_permission('sessions.write') OR public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('sessions.write') OR public.auth_has_permission('courses.write'));

ALTER TABLE public.halaqa_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS halaqa_members_read ON public.halaqa_members;
CREATE POLICY halaqa_members_read ON public.halaqa_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_teaches_halaqa(halaqa_id)
    OR public.auth_has_permission('sessions.write')
    OR public.auth_has_permission('users.manage')
  );

DROP POLICY IF EXISTS halaqa_members_admin_write ON public.halaqa_members;
CREATE POLICY halaqa_members_admin_write ON public.halaqa_members
  FOR ALL TO authenticated
  USING (public.auth_has_permission('sessions.write') OR public.auth_has_permission('users.manage'))
  WITH CHECK (public.auth_has_permission('sessions.write') OR public.auth_has_permission('users.manage'));

ALTER TABLE public.halaqa_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS halaqa_attendance_read ON public.halaqa_attendance;
CREATE POLICY halaqa_attendance_read ON public.halaqa_attendance
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_teaches_halaqa(halaqa_id)
    OR public.auth_has_permission('sessions.write')
  );

DROP POLICY IF EXISTS halaqa_attendance_teacher_admin_write ON public.halaqa_attendance;
CREATE POLICY halaqa_attendance_teacher_admin_write ON public.halaqa_attendance
  FOR ALL TO authenticated
  USING (public.auth_teaches_halaqa(halaqa_id) OR public.auth_has_permission('sessions.write'))
  WITH CHECK (public.auth_teaches_halaqa(halaqa_id) OR public.auth_has_permission('sessions.write'));

-- 4) Extend existing announcements for course / halaqa scoping
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS course_id uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS halaqa_id uuid REFERENCES public.halaqat (id) ON DELETE SET NULL;

-- 5) Assignments & follow-up (text or external link only — zero file uploads)
CREATE TABLE IF NOT EXISTS public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_ar text NOT NULL,
  description_ar text,
  course_id uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  halaqa_id uuid REFERENCES public.halaqat (id) ON DELETE SET NULL,
  teacher_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  due_at timestamptz,
  max_score integer NOT NULL DEFAULT 100 CHECK (max_score BETWEEN 1 AND 1000),
  attachment_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.assignment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.assignments (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  submission_text text,
  submission_url text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'graded', 'resubmit')),
  score integer,
  teacher_note text,
  graded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  graded_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, user_id)
);

ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS assignments_read ON public.assignments;
CREATE POLICY assignments_read ON public.assignments
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      teacher_id = auth.uid()
      OR public.auth_has_permission('courses.write')
      OR (
        status = 'published'
        AND (
          (course_id IS NOT NULL AND public.auth_is_enrolled(course_id))
          OR (halaqa_id IS NOT NULL AND public.auth_is_halaqa_member(halaqa_id))
          OR (course_id IS NULL AND halaqa_id IS NULL)
        )
      )
    )
  );

DROP POLICY IF EXISTS assignments_teacher_admin_write ON public.assignments;
CREATE POLICY assignments_teacher_admin_write ON public.assignments
  FOR ALL TO authenticated
  USING (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'))
  WITH CHECK (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'));

ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS assignment_submissions_read ON public.assignment_submissions;
CREATE POLICY assignment_submissions_read ON public.assignment_submissions
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id AND a.teacher_id = auth.uid()
    )
    OR public.auth_has_permission('courses.write')
  );

-- No direct student INSERT/UPDATE on assignment_submissions to prevent forging status/score; handled by server actions.

-- 6) Library (external links only with source/license note)
CREATE TABLE IF NOT EXISTS public.library_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_ar text NOT NULL,
  author_ar text,
  category text NOT NULL DEFAULT 'books' CHECK (category IN ('books', 'mutun', 'tajweed', 'audio', 'other')),
  description_ar text,
  external_url text NOT NULL,
  provider text,
  source_license_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

ALTER TABLE public.library_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS library_items_public_read ON public.library_items;
CREATE POLICY library_items_public_read ON public.library_items
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL
    AND (
      status = 'published'
      OR public.auth_has_permission('courses.write')
    )
  );

DROP POLICY IF EXISTS library_items_admin_write ON public.library_items;
CREATE POLICY library_items_admin_write ON public.library_items
  FOR ALL TO authenticated
  USING (public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('courses.write'));

-- 7) Ijazah requests & issued records
CREATE TABLE IF NOT EXISTS public.ijazah_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  riwaya_label_ar text NOT NULL,
  requirements_note text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'approved', 'rejected', 'issued')),
  teacher_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.ijazah_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES public.ijazah_requests (id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  verification_code text NOT NULL UNIQUE CHECK (length(verification_code) >= 12),
  student_name_snapshot text NOT NULL,
  hide_student_name boolean NOT NULL DEFAULT false,
  riwaya_label_ar text NOT NULL,
  issuer_name_ar text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ijazah_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ijazah_requests_read ON public.ijazah_requests;
CREATE POLICY ijazah_requests_read ON public.ijazah_requests
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      user_id = auth.uid()
      OR teacher_id = auth.uid()
      OR public.auth_has_permission('courses.write')
      OR public.auth_has_permission('users.manage')
    )
  );

ALTER TABLE public.ijazah_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ijazah_records_owner_admin_read ON public.ijazah_records;
CREATE POLICY ijazah_records_owner_admin_read ON public.ijazah_records
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_has_permission('courses.write')
    OR public.auth_has_permission('users.manage')
  );

-- 8) Support Tickets to ADMINISTRATION ONLY (no private student-teacher chat)
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'technical', 'academic', 'admissions', 'billing')),
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.support_ticket_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  author_is_admin boolean NOT NULL DEFAULT false,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS support_tickets_owner_admin_read ON public.support_tickets;
CREATE POLICY support_tickets_owner_admin_read ON public.support_tickets
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      user_id = auth.uid()
      OR public.auth_has_permission('communication.write')
      OR public.auth_has_permission('users.manage')
    )
  );

ALTER TABLE public.support_ticket_replies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS support_ticket_replies_read ON public.support_ticket_replies;
CREATE POLICY support_ticket_replies_read ON public.support_ticket_replies
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = ticket_id
        AND t.deleted_at IS NULL
        AND (
          t.user_id = auth.uid()
          OR public.auth_has_permission('communication.write')
          OR public.auth_has_permission('users.manage')
        )
    )
  );

-- 9) Surveys & Opt-in student testimonials
CREATE TABLE IF NOT EXISTS public.surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_ar text NOT NULL,
  description_ar text,
  questions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed')),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.survey_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES public.surveys (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  answers_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (survey_id, user_id)
);

ALTER TABLE public.surveys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS surveys_read ON public.surveys;
CREATE POLICY surveys_read ON public.surveys
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      status = 'published'
      OR public.auth_has_permission('communication.write')
      OR public.auth_has_permission('cms.write')
    )
  );

ALTER TABLE public.survey_responses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS survey_responses_read ON public.survey_responses;
CREATE POLICY survey_responses_read ON public.survey_responses
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_has_permission('communication.write')
    OR public.auth_has_permission('audit.read')
  );

ALTER TABLE public.testimonials
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_opt_in boolean NOT NULL DEFAULT false;

-- Indexes for snappy queries
CREATE INDEX IF NOT EXISTS halaqa_members_user_idx ON public.halaqa_members (user_id);
CREATE INDEX IF NOT EXISTS halaqa_attendance_date_idx ON public.halaqa_attendance (halaqa_id, session_date DESC);
CREATE INDEX IF NOT EXISTS assignments_due_idx ON public.assignments (due_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS library_items_cat_idx ON public.library_items (category, sort_order) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON public.support_tickets (user_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ijazah_requests_user_idx ON public.ijazah_requests (user_id) WHERE deleted_at IS NULL;
