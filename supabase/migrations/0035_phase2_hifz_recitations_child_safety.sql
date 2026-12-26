-- 0035_phase2_hifz_recitations_child_safety.sql
-- Prompt 3.0 Phase 2: Hifz Tracker, Spaced Review (Murajaah), Audio Recitations, & Child Safety

-- ============================================================================
-- 1. Profiles: Birth Year & Tamper Protection
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS birth_year smallint
  CHECK (birth_year IS NULL OR (birth_year >= 1900 AND birth_year <= 2035));

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_super_admin_role_id uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF (
    NEW.streak_count IS DISTINCT FROM OLD.streak_count
    OR NEW.last_active_date IS DISTINCT FROM OLD.last_active_date
  ) THEN
    RAISE EXCEPTION 'Users cannot modify streak counters directly';
  END IF;

  IF NEW.birth_year IS DISTINCT FROM OLD.birth_year
     AND OLD.birth_year IS NOT NULL
     AND NOT public.auth_has_permission('users.write') THEN
    RAISE EXCEPTION 'Birth year cannot be changed without administrator review';
  END IF;

  IF NEW.id = auth.uid() AND (
    NEW.role_id IS DISTINCT FROM OLD.role_id
    OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
  ) THEN
    RAISE EXCEPTION 'Users cannot modify their own role or suspension status';
  END IF;

  IF NOT public.auth_has_permission('users.write') THEN
    IF NEW.role_id IS DISTINCT FROM OLD.role_id
      OR NEW.is_teacher IS DISTINCT FROM OLD.is_teacher
      OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
    THEN
      RAISE EXCEPTION 'Unauthorized modification of privileged profile columns';
    END IF;
    RETURN NEW;
  END IF;

  SELECT id INTO v_super_admin_role_id FROM public.roles WHERE slug = 'super_admin' LIMIT 1;
  IF (
    (NEW.role_id IS DISTINCT FROM OLD.role_id AND (NEW.role_id = v_super_admin_role_id OR OLD.role_id = v_super_admin_role_id))
    OR (OLD.role_id = v_super_admin_role_id AND NEW.is_suspended IS DISTINCT FROM OLD.is_suspended)
  ) AND NOT public.auth_is_role('super_admin') THEN
    RAISE EXCEPTION 'Only super_admin can assign or modify super_admin privileges';
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. Guardian Consents Table (Under-18 Audio Recording Protection)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.guardian_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  guardian_name text NOT NULL,
  guardian_relation text NOT NULL,
  guardian_contact text NOT NULL,
  consent_text_version text NOT NULL,
  consent_text_snapshot text NOT NULL,
  recorded_by_user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  approved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  approved_at timestamptz,
  admin_notes text,
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_guardian_consent_active
  ON public.guardian_consents (student_id)
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_guardian_consents_status
  ON public.guardian_consents (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_guardian_consents_updated_at ON public.guardian_consents;
CREATE TRIGGER trg_guardian_consents_updated_at
  BEFORE UPDATE ON public.guardian_consents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.guardian_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS guardian_consents_read ON public.guardian_consents;
CREATE POLICY guardian_consents_read ON public.guardian_consents
  FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.auth_has_permission('users.read')
    OR public.auth_has_permission('courses.read')
  );

-- Students can submit ONLY a pending unapproved consent for themselves (never self-approve)
DROP POLICY IF EXISTS guardian_consents_insert_self ON public.guardian_consents;
CREATE POLICY guardian_consents_insert_self ON public.guardian_consents
  FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND recorded_by_user_id = auth.uid()
    AND status = 'pending'
    AND approved_by IS NULL
    AND approved_at IS NULL
  );

DROP POLICY IF EXISTS guardian_consents_admin_write ON public.guardian_consents;
CREATE POLICY guardian_consents_admin_write ON public.guardian_consents
  FOR UPDATE TO authenticated
  USING (public.auth_has_permission('users.write'))
  WITH CHECK (public.auth_has_permission('users.write'));

-- ============================================================================
-- 3. Site Settings: Legal Review Gate & Configurable Recitation Retention Days
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS recitation_recording_legal_approved boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recitation_retention_days_reviewed integer NOT NULL DEFAULT 90
    CHECK (recitation_retention_days_reviewed >= 1 AND recitation_retention_days_reviewed <= 3650),
  ADD COLUMN IF NOT EXISTS recitation_retention_days_unreviewed integer NOT NULL DEFAULT 180
    CHECK (recitation_retention_days_unreviewed >= 1 AND recitation_retention_days_unreviewed <= 3650);

-- Append-only at end of public_site_settings_view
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
  s.video_completion_threshold_pct,
  s.motion_level,
  s.pwa_enabled,
  s.pwa_offline_packs_enabled,
  s.pwa_audio_offline_enabled,
  s.pwa_install_prompt_enabled,
  s.pwa_kill_switch,
  s.pwa_manifest_name,
  s.pwa_manifest_short_name,
  s.recitation_recording_legal_approved,
  s.recitation_retention_days_reviewed,
  s.recitation_retention_days_unreviewed
FROM public.site_settings s
LEFT JOIN public.media_assets ll ON ll.id = s.logo_light_media_id AND ll.deleted_at IS NULL
LEFT JOIN public.media_assets ld ON ld.id = s.logo_dark_media_id AND ld.deleted_at IS NULL
LEFT JOIN public.media_assets fv ON fv.id = s.favicon_media_id AND fv.deleted_at IS NULL
WHERE s.id = 1;

GRANT SELECT ON public.public_site_settings_view TO anon, authenticated;

-- ============================================================================
-- 4. Hifz Assignments & Recitation Submissions Extensions
-- ============================================================================

ALTER TABLE public.hifz_assignments
  ADD COLUMN IF NOT EXISTS consecutive_excellent integer NOT NULL DEFAULT 0 CHECK (consecutive_excellent >= 0),
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE public.recitation_submissions
  ADD COLUMN IF NOT EXISTS grade text CHECK (grade IS NULL OR grade IN ('excellent', 'very_good', 'needs_review', 'repeat')),
  ADD COLUMN IF NOT EXISTS duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0 AND duration_seconds <= 300),
  ADD COLUMN IF NOT EXISTS size_bytes integer NOT NULL DEFAULT 0 CHECK (size_bytes >= 0 AND size_bytes <= 10485760),
  ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS audio_deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS teacher_feedback_notes jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.recitation_submissions
  ALTER COLUMN audio_media_id DROP NOT NULL;

-- ============================================================================
-- 5. Lock Down Private `recitations` Bucket (10 MB, WebM/Opus & MP4/M4A/AAC/OGG) & RLS
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'recitations',
  'recitations',
  false,
  10485760, -- 10 MB
  ARRAY['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg'];

-- All recitation uploads flow strictly through the server upload endpoint so
-- birth_year, approved guardian_consent, legal toggle, magic bytes, 10 MB & 5 min are enforced.
DROP POLICY IF EXISTS storage_recitations_student_insert ON storage.objects;
DROP POLICY IF EXISTS storage_recitations_owner_read ON storage.objects;
CREATE POLICY storage_recitations_owner_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'recitations'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.auth_has_permission('users.read')
      OR public.auth_has_permission('courses.read')
      OR EXISTS (
        SELECT 1
        FROM public.recitation_submissions rs
        JOIN public.media_assets ma ON ma.id = rs.audio_media_id
        WHERE ma.bucket = 'recitations'
          AND ma.storage_path = name
          AND rs.teacher_id = auth.uid()
          AND rs.deleted_at IS NULL
      )
    )
  );

-- Lock direct client INSERT on recitation_submissions (server validates consent & audio first)
DROP POLICY IF EXISTS recitations_student_insert ON public.recitation_submissions;

DROP POLICY IF EXISTS recitations_read ON public.recitation_submissions;
CREATE POLICY recitations_read ON public.recitation_submissions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      student_id = auth.uid()
      OR teacher_id = auth.uid()
      OR public.auth_has_permission('courses.read')
      OR public.auth_has_permission('users.read')
    )
  );

DROP POLICY IF EXISTS recitations_teacher_admin_update ON public.recitation_submissions;
CREATE POLICY recitations_teacher_admin_update ON public.recitation_submissions
  FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'))
  )
  WITH CHECK (
    teacher_id = auth.uid() OR public.auth_has_permission('courses.write')
  );
