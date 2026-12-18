-- 0027_launch_mode_visibility_youtube_whatsapp.sql
-- Launch Mode Foundation:
-- 1) Central Visibility Registry in site_settings + public_site_settings_view
-- 2) WhatsApp subscription settings (whatsapp_number, whatsapp_message_template)
-- 3) Global & per-course YouTube playback defaults (video_open_mode, video_completion_threshold_pct)
-- 4) Enforce live_sessions_enabled inside public.get_session_meeting_link(uuid)

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS visibility_registry jsonb NOT NULL DEFAULT '{
    "page_home": true,
    "page_courses": true,
    "page_mushaf": true,
    "page_quran_sources": true,
    "page_privacy_terms": true,
    "page_auth": true,
    "page_student_dashboard": true,
    "page_certificates": true,
    "page_blog": false,
    "page_live_sessions": false,
    "page_orders_checkout": false,
    "home_about": true,
    "home_what_you_study": true,
    "home_how_it_works": true,
    "home_tracks": true,
    "home_faq": false,
    "home_testimonials": false,
    "home_final_cta": true,
    "mushaf_riwaya_selectors": false,
    "module_recitation_submissions": false,
    "module_hifz_tracker": false,
    "online_payments_enabled": false,
    "live_sessions_enabled": false
  }'::jsonb,
  ADD COLUMN IF NOT EXISTS whatsapp_number text NOT NULL DEFAULT ''
    CHECK (whatsapp_number = '' OR whatsapp_number ~ '^[1-9][0-9]{7,14}$'),
  ADD COLUMN IF NOT EXISTS whatsapp_message_template text NOT NULL DEFAULT (
    'السلام عليكم، أرغب في الاشتراك في دورة: {course_title}' || E'\n' || 'الرابط: {course_url}'
  ),
  ADD COLUMN IF NOT EXISTS default_video_open_mode text NOT NULL DEFAULT 'embed'
    CHECK (default_video_open_mode IN ('embed', 'external')),
  ADD COLUMN IF NOT EXISTS video_completion_threshold_pct smallint NOT NULL DEFAULT 80
    CHECK (video_completion_threshold_pct BETWEEN 50 AND 100);

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS video_open_mode text
    CHECK (video_open_mode IS NULL OR video_open_mode IN ('embed', 'external'));

-- Keep exact existing column order on public_site_settings_view and append new launch-mode fields
CREATE OR REPLACE VIEW public.public_site_settings_view AS
SELECT
  s.platform_name_ar,
  s.platform_name_en,
  s.tagline_ar,
  s.logo_light_media_id,
  s.logo_dark_media_id,
  s.favicon_media_id,
  s.color_preset,
  s.social_links,
  s.contact_email,
  s.contact_phone,
  s.feature_toggles,
  s.maintenance_mode,
  s.default_locale,
  s.numeral_style,
  ll.storage_path AS logo_light_path,
  ld.storage_path AS logo_dark_path,
  fv.storage_path AS favicon_path,
  s.visibility_registry,
  s.whatsapp_number,
  s.whatsapp_message_template,
  s.default_video_open_mode,
  s.video_completion_threshold_pct
FROM public.site_settings s
LEFT JOIN public.media_assets ll ON ll.id = s.logo_light_media_id AND ll.deleted_at IS NULL
LEFT JOIN public.media_assets ld ON ld.id = s.logo_dark_media_id AND ld.deleted_at IS NULL
LEFT JOIN public.media_assets fv ON fv.id = s.favicon_media_id AND fv.deleted_at IS NULL
WHERE s.id = 1;

GRANT SELECT ON public.public_site_settings_view TO anon, authenticated;

-- Enforce live_sessions_enabled flag inside PostgreSQL RPC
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
  v_live_enabled boolean := false;
BEGIN
  SELECT COALESCE((s.visibility_registry->>'live_sessions_enabled')::boolean, false)
  INTO v_live_enabled
  FROM public.site_settings s
  WHERE s.id = 1;

  IF NOT COALESCE(v_live_enabled, false) THEN
    RETURN NULL;
  END IF;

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
