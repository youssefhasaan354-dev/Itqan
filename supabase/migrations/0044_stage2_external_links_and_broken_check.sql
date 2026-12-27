-- Stage 2: Links-only hub architecture & daily broken-link check log (additive, non-destructive)

-- 1) Allow lesson_resources to store validated external links (media_id becomes nullable; existing rows preserved)
ALTER TABLE public.lesson_resources
  ALTER COLUMN media_id DROP NOT NULL;

ALTER TABLE public.lesson_resources
  ADD COLUMN IF NOT EXISTS external_url text,
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS resource_kind text NOT NULL DEFAULT 'link';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'lesson_resources_media_or_url_chk'
  ) THEN
    ALTER TABLE public.lesson_resources
      ADD CONSTRAINT lesson_resources_media_or_url_chk
      CHECK (media_id IS NOT NULL OR (external_url IS NOT NULL AND length(trim(external_url)) > 0));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'lesson_resources_provider_chk'
  ) THEN
    ALTER TABLE public.lesson_resources
      ADD CONSTRAINT lesson_resources_provider_chk
      CHECK (
        provider IS NULL OR provider IN (
          'youtube',
          'google_drive',
          'zoom',
          'google_meet',
          'telegram',
          'soundcloud'
        )
      );
  END IF;
END $$;

-- 2) Optional external audio/link URL on lessons (preserves existing audio_media_id / video_media_id)
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS external_audio_url text;

-- 3) Broken links daily audit table (service-role write, admin-only read)
CREATE TABLE IF NOT EXISTS public.broken_link_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  source_title_ar text NOT NULL,
  field_name text NOT NULL,
  url text NOT NULL,
  provider text,
  http_status integer,
  ok boolean NOT NULL DEFAULT false,
  error_message text,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS broken_link_checks_checked_at_idx
  ON public.broken_link_checks (checked_at DESC);

CREATE INDEX IF NOT EXISTS broken_link_checks_ok_idx
  ON public.broken_link_checks (ok, checked_at DESC);

ALTER TABLE public.broken_link_checks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS broken_link_checks_admin_read ON public.broken_link_checks;
CREATE POLICY broken_link_checks_admin_read
  ON public.broken_link_checks
  FOR SELECT
  TO authenticated
  USING (
    public.auth_has_permission('audit.read')
    OR public.auth_has_permission('courses.write')
  );

-- No client INSERT/UPDATE/DELETE policies: written strictly by service_role cron/admin actions.
