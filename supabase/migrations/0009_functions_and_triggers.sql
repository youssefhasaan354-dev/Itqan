-- 0009_functions_and_triggers.sql
-- Updated_at triggers, profile protection, immutable audit_log guard, auth signup hook, safe RPCs, and storage buckets

-- 1. Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'roles', 'profiles', 'pages_content', 'posts', 'faqs', 'testimonials',
      'tracks', 'courses', 'modules', 'lessons', 'quizzes', 'questions',
      'enrollments', 'notes', 'hifz_assignments', 'recitation_submissions',
      'live_sessions', 'bookings', 'pricing_plans', 'coupons', 'orders',
      'payments', 'media_assets', 'contact_messages', 'announcements'
    ])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 2. Prevent non-admin users from escalating their own role/teacher/suspension flags
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.auth_has_permission('users.write') THEN
    RETURN NEW;
  END IF;

  IF NEW.role_id IS DISTINCT FROM OLD.role_id
    OR NEW.is_teacher IS DISTINCT FROM OLD.is_teacher
    OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
  THEN
    RAISE EXCEPTION 'Unauthorized modification of privileged profile columns';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_columns();

-- 3. Immutable audit_log guard (blocks UPDATE and DELETE for ALL roles)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is strictly immutable and append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_log_immutable ON public.audit_log;
CREATE TRIGGER trg_audit_log_immutable
  BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- 4. Automatic profile creation on auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_role_id uuid;
BEGIN
  SELECT id INTO v_student_role_id FROM public.roles WHERE slug = 'student' LIMIT 1;

  INSERT INTO public.profiles (id, full_name, role_id)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    v_student_role_id
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 5. Public certificate verification RPC (exposes minimal non-PII verification metadata)
CREATE OR REPLACE FUNCTION public.verify_certificate(p_code text)
RETURNS TABLE (
  verification_code text,
  student_name_snapshot text,
  course_title_snapshot text,
  issued_at timestamptz,
  is_revoked boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.verification_code,
    c.student_name_snapshot,
    c.course_title_snapshot,
    c.issued_at,
    (c.revoked_at IS NOT NULL) AS is_revoked
  FROM public.certificates c
  WHERE c.verification_code = p_code
  LIMIT 1;
$$;

-- 6. Postgres sliding-window rate limiter RPC (fallback when Upstash Redis is unconfigured)
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cutoff timestamptz := now() - make_interval(secs => p_window_seconds);
  v_count integer;
BEGIN
  DELETE FROM public.rate_limit_hits
  WHERE bucket_key = p_bucket_key AND hit_at < v_cutoff;

  SELECT count(*)::integer INTO v_count
  FROM public.rate_limit_hits
  WHERE bucket_key = p_bucket_key AND hit_at >= v_cutoff;

  IF v_count >= p_limit THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  INSERT INTO public.rate_limit_hits (bucket_key) VALUES (p_bucket_key);
  RETURN QUERY SELECT true, GREATEST(0, p_limit - v_count - 1);
END;
$$;

-- 7. Student-safe quiz options view (never exposes is_correct or blank_answer)
CREATE OR REPLACE VIEW public.student_quiz_options_view AS
SELECT
  o.id,
  o.question_id,
  o.label_ar,
  o.sort_order
FROM public.options o;

-- 8. Storage Buckets (idempotent setup)
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('public-assets', 'public-assets', true),
  ('lesson-media', 'lesson-media', false),
  ('recitations', 'recitations', false),
  ('certificates', 'certificates', false)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS policies
CREATE POLICY storage_public_assets_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'public-assets');

CREATE POLICY storage_public_assets_write ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'public-assets' AND public.auth_has_permission('media.write'))
  WITH CHECK (bucket_id = 'public-assets' AND public.auth_has_permission('media.write'));

CREATE POLICY storage_recitations_student_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'recitations'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY storage_recitations_owner_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'recitations'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.auth_has_permission('courses.read')
    )
  );
