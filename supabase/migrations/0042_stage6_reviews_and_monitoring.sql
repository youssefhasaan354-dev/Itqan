-- Stage 6: Moderated course reviews (enrolled-only) & non-PII error monitoring events

CREATE TABLE IF NOT EXISTS public.course_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment_ar text NOT NULL CHECK (char_length(btrim(comment_ar)) BETWEEN 10 AND 800),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  moderated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  moderated_at timestamptz,
  moderation_note text,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_course_reviews_course_status
  ON public.course_reviews (course_id, status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_course_reviews_user
  ON public.course_reviews (user_id, created_at DESC);

ALTER TABLE public.course_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS course_reviews_public_read ON public.course_reviews;
CREATE POLICY course_reviews_public_read ON public.course_reviews
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'approved' AND deleted_at IS NULL)
    OR auth.uid() = user_id
    OR public.auth_has_permission('courses.write')
    OR public.auth_has_permission('cms.write')
  );

DROP POLICY IF EXISTS course_reviews_enrolled_insert ON public.course_reviews;
CREATE POLICY course_reviews_enrolled_insert ON public.course_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND moderated_by IS NULL
    AND moderated_at IS NULL
    AND deleted_at IS NULL
    AND public.auth_is_enrolled(course_id)
  );

DROP POLICY IF EXISTS course_reviews_owner_pending_update ON public.course_reviews;
CREATE POLICY course_reviews_owner_pending_update ON public.course_reviews
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    AND deleted_at IS NULL
  )
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND moderated_by IS NULL
    AND moderated_at IS NULL
    AND deleted_at IS NULL
    AND public.auth_is_enrolled(course_id)
  );

DROP POLICY IF EXISTS course_reviews_moderator_update ON public.course_reviews;
CREATE POLICY course_reviews_moderator_update ON public.course_reviews
  FOR UPDATE TO authenticated
  USING (
    public.auth_has_permission('courses.write')
    OR public.auth_has_permission('cms.write')
  )
  WITH CHECK (
    public.auth_has_permission('courses.write')
    OR public.auth_has_permission('cms.write')
  );

CREATE TABLE IF NOT EXISTS public.error_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('server', 'client')),
  route_path text NOT NULL,
  error_digest text,
  error_name text NOT NULL,
  error_message text NOT NULL,
  severity text NOT NULL DEFAULT 'error' CHECK (severity IN ('warn', 'error', 'fatal')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_error_events_created_at
  ON public.error_events (created_at DESC);

ALTER TABLE public.error_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS error_events_admin_read ON public.error_events;
CREATE POLICY error_events_admin_read ON public.error_events
  FOR SELECT TO authenticated
  USING (public.auth_has_permission('audit.read'));
