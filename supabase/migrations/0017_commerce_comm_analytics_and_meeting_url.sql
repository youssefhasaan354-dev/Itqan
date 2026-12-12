-- 0017_commerce_comm_analytics_and_meeting_url.sql
-- Pre-2c-3 & Phase 2c-3:
-- 1. Rename misleading live_sessions.meeting_url_encrypted -> meeting_url (RLS + RPC remain the guard)
-- 2. Add analytics.read RBAC permission
-- 3. Extend enrollments, coupons, orders, payments, contact_messages, notifications, email_templates (+ versions)
-- 4. Add permission-gated non-PII analytics RPCs and scoped teacher student roster RPC

-- 1. Rename live_sessions.meeting_url_encrypted -> meeting_url
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'live_sessions'
      AND column_name = 'meeting_url_encrypted'
  ) THEN
    ALTER TABLE public.live_sessions
      RENAME COLUMN meeting_url_encrypted TO meeting_url;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_session_meeting_link(p_session_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sess public.live_sessions%ROWTYPE;
  v_is_participant boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND (p.is_suspended OR p.deleted_at IS NOT NULL)
  ) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_sess
  FROM public.live_sessions ls
  WHERE ls.id = p_session_id
    AND ls.deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_sess.teacher_id = v_uid OR public.auth_has_permission('sessions.write') THEN
    RETURN v_sess.meeting_url;
  END IF;

  IF v_sess.status NOT IN ('scheduled', 'live') THEN
    RETURN NULL;
  END IF;

  IF now() < (v_sess.starts_at - interval '15 minutes') OR now() > v_sess.ends_at THEN
    RETURN NULL;
  END IF;

  SELECT (
    EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.session_id = v_sess.id
        AND b.user_id = v_uid
        AND b.status = 'confirmed'
    )
    OR (
      v_sess.course_id IS NOT NULL
      AND public.auth_is_enrolled(v_sess.course_id)
    )
  ) INTO v_is_participant;

  IF v_is_participant THEN
    RETURN v_sess.meeting_url;
  END IF;

  RETURN NULL;
END;
$$;

-- 2. Add analytics.read permission and assign to super_admin + admin
INSERT INTO public.permissions (key, module, label_ar)
VALUES ('analytics.read', 'analytics', 'عرض تقارير وإحصاءات المنصة')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'analytics.read'
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

-- 3. Extend Commerce, Enrollments & Communication tables
ALTER TABLE public.enrollments
  ADD COLUMN IF NOT EXISTS grant_reason text,
  ADD COLUMN IF NOT EXISTS granted_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS refund_reason text,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

DROP POLICY IF EXISTS payments_admin_update ON public.payments;
CREATE POLICY payments_admin_update ON public.payments
  FOR UPDATE TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));

ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS reply_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS replied_at timestamptz,
  ADD COLUMN IF NOT EXISTS replied_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'contact_messages_reply_status_check'
  ) THEN
    ALTER TABLE public.contact_messages
      ADD CONSTRAINT contact_messages_reply_status_check
      CHECK (reply_status IN ('pending', 'replied', 'closed'));
  END IF;
END $$;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

DROP POLICY IF EXISTS notifications_read_own ON public.notifications;
CREATE POLICY notifications_read_own ON public.notifications
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      user_id = auth.uid()
      OR public.auth_has_permission('communication.write')
    )
  );

DROP POLICY IF EXISTS notifications_admin_manage ON public.notifications;
CREATE POLICY notifications_admin_manage ON public.notifications
  FOR UPDATE TO authenticated
  USING (public.auth_has_permission('communication.write'))
  WITH CHECK (public.auth_has_permission('communication.write'));

ALTER TABLE public.email_templates
  ADD COLUMN IF NOT EXISTS description_ar text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE TABLE IF NOT EXISTS public.email_template_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.email_templates (id) ON DELETE CASCADE,
  template_key text NOT NULL,
  version_number integer NOT NULL,
  subject_ar text NOT NULL,
  body_html text NOT NULL,
  variables text[] NOT NULL DEFAULT '{}',
  note_ar text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (template_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_email_template_versions_tpl
  ON public.email_template_versions (template_id, version_number DESC);

ALTER TABLE public.email_template_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_template_versions_admin_all ON public.email_template_versions;
CREATE POLICY email_template_versions_admin_all ON public.email_template_versions
  FOR ALL TO authenticated
  USING (public.auth_has_permission('communication.write'))
  WITH CHECK (public.auth_has_permission('communication.write'));

-- 4. Permission-gated non-PII Analytics RPCs
CREATE OR REPLACE FUNCTION public.get_admin_analytics_summary(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 30), 1), 365);
  v_since timestamptz := now() - make_interval(days => v_days);
  v_total_users bigint := 0;
  v_new_signups bigint := 0;
  v_active_learners bigint := 0;
  v_active_enrollments bigint := 0;
  v_completed_lessons bigint := 0;
  v_certificates bigint := 0;
  v_paid_orders bigint := 0;
  v_refunded_orders bigint := 0;
  v_revenue jsonb := '[]'::jsonb;
  v_daily_signups jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.auth_has_permission('analytics.read') THEN
    RAISE EXCEPTION 'Forbidden: analytics.read permission required';
  END IF;

  SELECT COUNT(*) INTO v_total_users
  FROM public.profiles
  WHERE deleted_at IS NULL;

  SELECT COUNT(*) INTO v_new_signups
  FROM public.profiles
  WHERE deleted_at IS NULL AND created_at >= v_since;

  SELECT COUNT(DISTINCT user_id) INTO v_active_learners
  FROM public.progress
  WHERE updated_at >= v_since;

  SELECT COUNT(*) INTO v_active_enrollments
  FROM public.enrollments
  WHERE deleted_at IS NULL AND status = 'active';

  SELECT COUNT(*) INTO v_completed_lessons
  FROM public.progress
  WHERE completed = true;

  SELECT COUNT(*) INTO v_certificates
  FROM public.certificates
  WHERE revoked_at IS NULL;

  SELECT
    COUNT(*) FILTER (WHERE status = 'paid'),
    COUNT(*) FILTER (WHERE status = 'refunded')
  INTO v_paid_orders, v_refunded_orders
  FROM public.orders;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'currency', s.currency,
        'paid_cents', s.paid_cents,
        'refunded_cents', s.refunded_cents
      )
    ),
    '[]'::jsonb
  )
  INTO v_revenue
  FROM (
    SELECT
      currency,
      COALESCE(SUM(total_cents) FILTER (WHERE status = 'paid'), 0) AS paid_cents,
      COALESCE(SUM(total_cents) FILTER (WHERE status = 'refunded'), 0) AS refunded_cents
    FROM public.orders
    GROUP BY currency
  ) s;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('day', d.day, 'count', d.cnt)
      ORDER BY d.day ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily_signups
  FROM (
    SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*) AS cnt
    FROM public.profiles
    WHERE deleted_at IS NULL AND created_at >= v_since
    GROUP BY 1
  ) d;

  RETURN jsonb_build_object(
    'window_days', v_days,
    'total_users', v_total_users,
    'new_signups_period', v_new_signups,
    'active_learners_period', v_active_learners,
    'active_enrollments', v_active_enrollments,
    'completed_lessons', v_completed_lessons,
    'certificates_issued', v_certificates,
    'paid_orders', v_paid_orders,
    'refunded_orders', v_refunded_orders,
    'revenue_by_currency', v_revenue,
    'daily_signups', v_daily_signups
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_analytics_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_analytics_summary(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_admin_lesson_funnel(p_limit integer DEFAULT 15)
RETURNS TABLE (
  lesson_id uuid,
  lesson_title_ar text,
  course_title_ar text,
  started_learners bigint,
  completed_learners bigint,
  dropoff_learners bigint,
  completion_rate_pct numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 15), 1), 100);
BEGIN
  IF NOT public.auth_has_permission('analytics.read') THEN
    RAISE EXCEPTION 'Forbidden: analytics.read permission required';
  END IF;

  RETURN QUERY
  SELECT
    l.id AS lesson_id,
    l.title_ar AS lesson_title_ar,
    c.title_ar AS course_title_ar,
    COUNT(pr.id) AS started_learners,
    COUNT(pr.id) FILTER (WHERE pr.completed = true) AS completed_learners,
    COUNT(pr.id) FILTER (WHERE pr.completed = false) AS dropoff_learners,
    CASE
      WHEN COUNT(pr.id) = 0 THEN 0
      ELSE ROUND((COUNT(pr.id) FILTER (WHERE pr.completed = true)::numeric / COUNT(pr.id)::numeric) * 100, 1)
    END AS completion_rate_pct
  FROM public.lessons l
  JOIN public.courses c ON c.id = l.course_id
  LEFT JOIN public.progress pr ON pr.lesson_id = l.id
  WHERE l.deleted_at IS NULL
    AND c.deleted_at IS NULL
  GROUP BY l.id, l.title_ar, c.title_ar
  ORDER BY started_learners DESC, dropoff_learners DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_lesson_funnel(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_lesson_funnel(integer) TO authenticated;

-- 5. Teacher-scoped student roster (strictly own courses via auth.uid(), never exposes student emails/PII)
CREATE OR REPLACE FUNCTION public.get_teacher_enrolled_students()
RETURNS TABLE (
  enrollment_id uuid,
  course_id uuid,
  course_title_ar text,
  student_id uuid,
  student_name text,
  enrollment_status public.enrollment_status,
  enrolled_at timestamptz,
  completed_lessons_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.deleted_at IS NULL
      AND p.is_suspended = false
      AND (p.is_teacher = true OR public.auth_is_role('super_admin'))
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    e.id AS enrollment_id,
    c.id AS course_id,
    c.title_ar AS course_title_ar,
    s.id AS student_id,
    s.full_name AS student_name,
    e.status AS enrollment_status,
    e.enrolled_at,
    COUNT(pr.id) FILTER (WHERE pr.completed = true) AS completed_lessons_count
  FROM public.enrollments e
  JOIN public.courses c ON c.id = e.course_id
  JOIN public.profiles s ON s.id = e.user_id
  LEFT JOIN public.progress pr ON pr.course_id = c.id AND pr.user_id = s.id
  WHERE e.deleted_at IS NULL
    AND c.deleted_at IS NULL
    AND s.deleted_at IS NULL
    AND c.teacher_id = v_uid
  GROUP BY e.id, c.id, c.title_ar, s.id, s.full_name, e.status, e.enrolled_at
  ORDER BY e.enrolled_at DESC
  LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.get_teacher_enrolled_students() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_teacher_enrolled_students() TO authenticated;
