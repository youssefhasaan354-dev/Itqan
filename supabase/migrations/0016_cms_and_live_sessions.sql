-- 0016_cms_and_live_sessions.sql
-- Phase 2c-2: Extends posts, faqs, testimonials, pages_content (with versioning),
-- and live_sessions (strict RLS + time-windowed meeting link RPC).

-- 1. Blog / Posts extensions
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'posts_cover_media_fk'
  ) THEN
    ALTER TABLE public.posts
      ADD CONSTRAINT posts_cover_media_fk
      FOREIGN KEY (cover_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_posts_category_status
  ON public.posts (category, status)
  WHERE deleted_at IS NULL;

-- Scheduled / future posts must NOT be visible to anon or students until published_at <= now()
DROP POLICY IF EXISTS posts_public_read ON public.posts;
CREATE POLICY posts_public_read ON public.posts
  FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    AND deleted_at IS NULL
    AND (published_at IS NULL OR published_at <= now())
  );

-- 2. FAQs extensions
ALTER TABLE public.faqs
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

-- 3. Testimonials extensions (approval state + FKs)
ALTER TABLE public.testimonials
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'testimonials_approval_status_check'
  ) THEN
    ALTER TABLE public.testimonials
      ADD CONSTRAINT testimonials_approval_status_check
      CHECK (approval_status IN ('pending', 'approved', 'rejected'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'testimonials_avatar_media_fk'
  ) THEN
    ALTER TABLE public.testimonials
      ADD CONSTRAINT testimonials_avatar_media_fk
      FOREIGN KEY (avatar_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'testimonials_course_fk'
  ) THEN
    ALTER TABLE public.testimonials
      ADD CONSTRAINT testimonials_course_fk
      FOREIGN KEY (course_id) REFERENCES public.courses (id) ON DELETE SET NULL;
  END IF;
END $$;

DROP POLICY IF EXISTS testimonials_public_read ON public.testimonials;
CREATE POLICY testimonials_public_read ON public.testimonials
  FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    AND approval_status = 'approved'
    AND deleted_at IS NULL
  );

-- 4. Legal & CMS Pages extensions + versioning
ALTER TABLE public.pages_content
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'pages_content_og_media_fk'
  ) THEN
    ALTER TABLE public.pages_content
      ADD CONSTRAINT pages_content_og_media_fk
      FOREIGN KEY (og_image_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.pages_content_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_content_id uuid NOT NULL REFERENCES public.pages_content (id) ON DELETE CASCADE,
  page_key text NOT NULL,
  section_key text NOT NULL DEFAULT 'main',
  version_number integer NOT NULL,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  seo_title_ar text,
  seo_description_ar text,
  note_ar text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_content_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_pages_content_versions_page
  ON public.pages_content_versions (page_content_id, version_number DESC);

ALTER TABLE public.pages_content_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pages_content_versions_admin_all ON public.pages_content_versions;
CREATE POLICY pages_content_versions_admin_all ON public.pages_content_versions
  FOR ALL TO authenticated
  USING (public.auth_has_permission('cms.write'))
  WITH CHECK (public.auth_has_permission('cms.write'));

-- 5. Live Sessions extensions & strict meeting link security
ALTER TABLE public.live_sessions
  ADD COLUMN IF NOT EXISTS recording_url text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'live_sessions_recording_media_fk'
  ) THEN
    ALTER TABLE public.live_sessions
      ADD CONSTRAINT live_sessions_recording_media_fk
      FOREIGN KEY (recording_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;
  END IF;
END $$;

-- Students must NEVER select directly from live_sessions (prevents reading meeting_url_encrypted).
-- Only owning teachers and sessions.write admins can read live_sessions directly;
-- public/students use public_live_sessions_view for schedules and get_session_meeting_link() near session time.
DROP POLICY IF EXISTS live_sessions_teacher_admin_read ON public.live_sessions;
CREATE POLICY live_sessions_teacher_admin_read ON public.live_sessions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      teacher_id = auth.uid()
      OR public.auth_has_permission('sessions.write')
    )
  );

DROP POLICY IF EXISTS live_sessions_write ON public.live_sessions;
CREATE POLICY live_sessions_write ON public.live_sessions
  FOR ALL TO authenticated
  USING (
    teacher_id = auth.uid()
    OR public.auth_has_permission('sessions.write')
  )
  WITH CHECK (
    teacher_id = auth.uid()
    OR public.auth_has_permission('sessions.write')
  );

-- Refresh schedule view (excludes meeting_url_encrypted, hides cancelled/deleted)
CREATE OR REPLACE VIEW public.public_live_sessions_view AS
SELECT
  id,
  course_id,
  teacher_id,
  title_ar,
  description_ar,
  starts_at,
  ends_at,
  max_capacity,
  is_public_preview,
  status,
  is_demo,
  meeting_provider
FROM public.live_sessions
WHERE deleted_at IS NULL
  AND status <> 'cancelled';

GRANT SELECT ON public.public_live_sessions_view TO anon, authenticated;

-- Strict time-windowed meeting link resolver:
-- Only returns meeting_url_encrypted if caller is owning teacher, holds sessions.write,
-- OR is an active confirmed booked / course-enrolled participant within [starts_at - 15m, ends_at].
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
    RETURN v_sess.meeting_url_encrypted;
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
    RETURN v_sess.meeting_url_encrypted;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.get_session_meeting_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_session_meeting_link(uuid) TO authenticated;
