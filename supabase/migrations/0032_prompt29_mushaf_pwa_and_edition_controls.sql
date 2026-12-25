-- 0032_prompt29_mushaf_pwa_and_edition_controls.sql
-- Prompt 2.9:
-- 1) Per-edition custom WOFF2 font storage, license text, sample verification note, display order, default toggle, cache_version
-- 2) Per-set offline_allowed (default FALSE until owner confirms rights), display_order, cache_version
-- 3) Admin-controlled PWA settings + Kill Switch + manifest naming in site_settings & public_site_settings_view
-- 4) Public mushaf-fonts storage bucket (WOFF2 only, 10 MB max, read public, write mushaf.write)

-- ============================================================================
-- 1. Extend mushaf_editions
-- ============================================================================

ALTER TABLE public.mushaf_editions
  ADD COLUMN IF NOT EXISTS font_storage_path text,
  ADD COLUMN IF NOT EXISTS font_license_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sample_verified_note text,
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cache_version integer NOT NULL DEFAULT 1 CHECK (cache_version > 0);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mushaf_editions_single_default
  ON public.mushaf_editions (is_default)
  WHERE is_default = true AND deleted_at IS NULL;

ALTER TABLE public.mushaf_editions
  DROP CONSTRAINT IF EXISTS chk_edition_custom_font_verified;

ALTER TABLE public.mushaf_editions
  ADD CONSTRAINT chk_edition_custom_font_verified CHECK (
    script_font_asset <> 'custom-font'
    OR status = 'draft'
    OR (
      length(btrim(COALESCE(font_storage_path, ''))) >= 5
      AND length(btrim(font_license_text)) >= 5
      AND length(btrim(COALESCE(sample_verified_note, ''))) >= 3
    )
  );

-- ============================================================================
-- 2. Extend recitation_sets (offline_allowed defaults to FALSE)
-- ============================================================================

ALTER TABLE public.recitation_sets
  ADD COLUMN IF NOT EXISTS offline_allowed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cache_version integer NOT NULL DEFAULT 1 CHECK (cache_version > 0);

-- ============================================================================
-- 3. Extend site_settings with PWA Controls & Kill Switch
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS pwa_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS pwa_offline_packs_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS pwa_audio_offline_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS pwa_install_prompt_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS pwa_kill_switch boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pwa_manifest_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pwa_manifest_short_name text NOT NULL DEFAULT '';

-- Append-only at end of public_site_settings_view (Postgres CREATE OR REPLACE VIEW rule)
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
  s.pwa_manifest_short_name
FROM public.site_settings s
LEFT JOIN public.media_assets ll ON ll.id = s.logo_light_media_id AND ll.deleted_at IS NULL
LEFT JOIN public.media_assets ld ON ld.id = s.logo_dark_media_id AND ld.deleted_at IS NULL
LEFT JOIN public.media_assets fv ON fv.id = s.favicon_media_id AND fv.deleted_at IS NULL
WHERE s.id = 1;

GRANT SELECT ON public.public_site_settings_view TO anon, authenticated;

-- ============================================================================
-- 4. Public mushaf-fonts Storage Bucket (WOFF2 only, 10 MB max)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'mushaf-fonts',
  'mushaf-fonts',
  true,
  10485760,
  ARRAY['font/woff2', 'application/font-woff2', 'application/octet-stream']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['font/woff2', 'application/font-woff2', 'application/octet-stream'];

DROP POLICY IF EXISTS storage_mushaf_fonts_read ON storage.objects;
CREATE POLICY storage_mushaf_fonts_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'mushaf-fonts');

DROP POLICY IF EXISTS storage_mushaf_fonts_write ON storage.objects;
CREATE POLICY storage_mushaf_fonts_write ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'mushaf-fonts' AND public.auth_has_permission('mushaf.write'))
  WITH CHECK (bucket_id = 'mushaf-fonts' AND public.auth_has_permission('mushaf.write'));
