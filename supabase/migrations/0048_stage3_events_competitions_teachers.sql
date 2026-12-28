-- Stage 3: Events, Competitions (private results only — NO public ranking), and Teacher Applications

CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  description_ar text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  capacity integer NOT NULL DEFAULT 100 CHECK (capacity BETWEEN 1 AND 5000),
  external_url text,
  provider text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.competitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  description_ar text,
  rules_ar text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  external_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- STRICT PRIVACY: No public student ranking. Results visible ONLY to participant, linked parent, and admin.
CREATE TABLE IF NOT EXISTS public.competition_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  result_label_ar text NOT NULL,
  score numeric(6,2),
  notes_ar text,
  published_at timestamptz,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id, user_id)
);

-- Teacher application form: zero teacher permissions granted until explicit admin approval
CREATE TABLE IF NOT EXISTS public.teacher_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  specialties_ar text NOT NULL,
  bio_ar text NOT NULL,
  sample_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'interview', 'approved', 'rejected')),
  review_notes text,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  converted_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS events_public_read ON public.events;
CREATE POLICY events_public_read ON public.events
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL AND (status = 'published' OR public.auth_has_permission('sessions.write') OR public.auth_has_permission('courses.write')));
DROP POLICY IF EXISTS events_admin_write ON public.events;
CREATE POLICY events_admin_write ON public.events
  FOR ALL TO authenticated
  USING (public.auth_has_permission('sessions.write') OR public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('sessions.write') OR public.auth_has_permission('courses.write'));

ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS event_registrations_read ON public.event_registrations;
CREATE POLICY event_registrations_read ON public.event_registrations
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.auth_has_permission('sessions.write') OR public.auth_has_permission('courses.write'));

ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS competitions_public_read ON public.competitions;
CREATE POLICY competitions_public_read ON public.competitions
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL AND (status = 'published' OR public.auth_has_permission('courses.write')));
DROP POLICY IF EXISTS competitions_admin_write ON public.competitions;
CREATE POLICY competitions_admin_write ON public.competitions
  FOR ALL TO authenticated
  USING (public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('courses.write'));

ALTER TABLE public.competition_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS competition_results_private_read ON public.competition_results;
CREATE POLICY competition_results_private_read ON public.competition_results
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_is_approved_parent_of(user_id)
    OR public.auth_has_permission('courses.write')
    OR public.auth_has_permission('users.manage')
  );
DROP POLICY IF EXISTS competition_results_admin_write ON public.competition_results;
CREATE POLICY competition_results_admin_write ON public.competition_results
  FOR ALL TO authenticated
  USING (public.auth_has_permission('courses.write') OR public.auth_has_permission('users.manage'))
  WITH CHECK (public.auth_has_permission('courses.write') OR public.auth_has_permission('users.manage'));

ALTER TABLE public.teacher_applications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS teacher_applications_admin_all ON public.teacher_applications;
CREATE POLICY teacher_applications_admin_all ON public.teacher_applications
  FOR ALL TO authenticated
  USING (public.auth_has_permission('users.manage'))
  WITH CHECK (public.auth_has_permission('users.manage'));
