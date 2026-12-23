-- 0030_launch_fix_recitation_sync_and_motion_level.sql
-- 1) Idempotent SQL RPC for syncing legacy reciters / ayah_audio / word segments
--    into recitation_sets / recitation_files / recitation_timings after import-quran on empty DBs
-- 2) Site-wide motion_level setting ('full' | 'reduced' | 'off') on site_settings + public_site_settings_view

CREATE OR REPLACE FUNCTION public.sync_legacy_reciters_to_multi_riwaya()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hafs_riwaya_id uuid;
  v_sets_inserted integer := 0;
  v_files_inserted integer := 0;
  v_timings_inserted integer := 0;
  v_total_sets integer := 0;
  v_total_files integer := 0;
  v_total_timings integer := 0;
BEGIN
  INSERT INTO public.riwayat (slug, name_ar, name_en, imam_ar, rawi_ar, ayah_count_system, status, sort_order)
  VALUES ('hafs-an-asim', 'حفص عن عاصم', 'Hafs an Asim', 'عاصم الكوفي', 'حفص', 'kufi_6236', 'draft', 1)
  ON CONFLICT (slug) DO NOTHING;

  SELECT id INTO v_hafs_riwaya_id
  FROM public.riwayat
  WHERE slug = 'hafs-an-asim'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_hafs_riwaya_id IS NULL THEN
    RAISE EXCEPTION 'hafs-an-asim riwaya row is missing and could not be created';
  END IF;

  INSERT INTO public.recitation_sets (
    reciter_id,
    riwaya_id,
    edition_id,
    title_ar,
    style,
    granularity,
    storage_provider,
    storage_prefix,
    rights_source_text,
    status
  )
  SELECT
    r.id,
    v_hafs_riwaya_id,
    NULL,
    CASE
      WHEN r.style_ar LIKE '%مجود%' THEN 'التلاوة المجودة المعتمدة (حفص عن عاصم)'
      WHEN r.style_ar LIKE '%معلم%' THEN 'المصحف المعلم المعتمد (حفص عن عاصم)'
      ELSE 'التلاوة المرتلة المعتمدة (حفص عن عاصم)'
    END,
    CASE
      WHEN r.style_ar LIKE '%مجود%' THEN 'mujawwad'
      WHEN r.style_ar LIKE '%معلم%' THEN 'muallim'
      ELSE 'murattal'
    END,
    'ayah_files',
    'external_cdn',
    r.audio_base_url,
    concat('المصدر الموثق عند الاستيراد: ', r.source_provider, ' (', r.source_id, ')'),
    CASE WHEN r.is_active AND r.status = 'published' THEN 'published'::public.content_status ELSE 'draft'::public.content_status END
  FROM public.reciters r
  WHERE r.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.recitation_sets rs
      WHERE rs.reciter_id = r.id
        AND rs.riwaya_id = v_hafs_riwaya_id
        AND rs.storage_provider = 'external_cdn'
        AND rs.deleted_at IS NULL
    );

  GET DIAGNOSTICS v_sets_inserted = ROW_COUNT;

  -- Keep existing migrated Hafs sets synchronized with reciters status & base URL
  UPDATE public.recitation_sets rs
  SET
    storage_prefix = r.audio_base_url,
    rights_source_text = concat('المصدر الموثق عند الاستيراد: ', r.source_provider, ' (', r.source_id, ')'),
    status = CASE WHEN r.is_active AND r.status = 'published' THEN 'published'::public.content_status ELSE 'draft'::public.content_status END,
    updated_at = now()
  FROM public.reciters r
  WHERE rs.reciter_id = r.id
    AND rs.riwaya_id = v_hafs_riwaya_id
    AND rs.storage_provider = 'external_cdn'
    AND rs.deleted_at IS NULL
    AND r.deleted_at IS NULL
    AND (
      rs.storage_prefix IS DISTINCT FROM r.audio_base_url
      OR rs.status IS DISTINCT FROM (CASE WHEN r.is_active AND r.status = 'published' THEN 'published'::public.content_status ELSE 'draft'::public.content_status END)
    );

  INSERT INTO public.recitation_files (
    set_id,
    surah_number,
    ayah_number,
    storage_path,
    duration_ms,
    sort_order
  )
  SELECT
    rs.id,
    a.surah_number,
    a.ayah_number,
    lpad(a.surah_number::text, 3, '0') || lpad(a.ayah_number::text, 3, '0') || '.mp3',
    aa.duration_ms,
    (a.surah_number * 1000 + a.ayah_number)
  FROM public.ayah_audio aa
  JOIN public.ayahs a ON a.id = aa.ayah_id
  JOIN public.recitation_sets rs
    ON rs.reciter_id = aa.reciter_id
   AND rs.riwaya_id = v_hafs_riwaya_id
   AND rs.storage_provider = 'external_cdn'
   AND rs.deleted_at IS NULL
  ON CONFLICT (set_id, surah_number, ayah_number) WHERE ayah_number IS NOT NULL DO NOTHING;

  GET DIAGNOSTICS v_files_inserted = ROW_COUNT;

  INSERT INTO public.recitation_timings (
    file_id,
    ayah_number,
    start_ms,
    end_ms,
    word_segments
  )
  SELECT
    rf.id,
    rf.ayah_number,
    0,
    COALESCE(rf.duration_ms, 0),
    aa.segments
  FROM public.ayah_audio aa
  JOIN public.ayahs a ON a.id = aa.ayah_id
  JOIN public.recitation_sets rs
    ON rs.reciter_id = aa.reciter_id
   AND rs.riwaya_id = v_hafs_riwaya_id
   AND rs.storage_provider = 'external_cdn'
   AND rs.deleted_at IS NULL
  JOIN public.recitation_files rf
    ON rf.set_id = rs.id
   AND rf.surah_number = a.surah_number
   AND rf.ayah_number = a.ayah_number
  WHERE aa.segments IS NOT NULL
    AND jsonb_typeof(aa.segments) = 'array'
    AND jsonb_array_length(aa.segments) > 0
  ON CONFLICT (file_id, ayah_number) DO NOTHING;

  GET DIAGNOSTICS v_timings_inserted = ROW_COUNT;

  SELECT count(*)::integer INTO v_total_sets
  FROM public.recitation_sets
  WHERE riwaya_id = v_hafs_riwaya_id AND storage_provider = 'external_cdn' AND deleted_at IS NULL;

  SELECT count(*)::integer INTO v_total_files
  FROM public.recitation_files rf
  JOIN public.recitation_sets rs ON rs.id = rf.set_id
  WHERE rs.riwaya_id = v_hafs_riwaya_id AND rs.storage_provider = 'external_cdn' AND rs.deleted_at IS NULL;

  SELECT count(*)::integer INTO v_total_timings
  FROM public.recitation_timings rt
  JOIN public.recitation_files rf ON rf.id = rt.file_id
  JOIN public.recitation_sets rs ON rs.id = rf.set_id
  WHERE rs.riwaya_id = v_hafs_riwaya_id AND rs.storage_provider = 'external_cdn' AND rs.deleted_at IS NULL;

  RETURN jsonb_build_object(
    'sets_inserted', v_sets_inserted,
    'files_inserted', v_files_inserted,
    'timings_inserted', v_timings_inserted,
    'total_sets', v_total_sets,
    'total_files', v_total_files,
    'total_timings', v_total_timings
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_legacy_reciters_to_multi_riwaya() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_legacy_reciters_to_multi_riwaya() TO service_role;

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS motion_level text NOT NULL DEFAULT 'full'
    CHECK (motion_level IN ('full', 'reduced', 'off'));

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
  s.motion_level
FROM public.site_settings s
LEFT JOIN public.media_assets ll ON ll.id = s.logo_light_media_id AND ll.deleted_at IS NULL
LEFT JOIN public.media_assets ld ON ld.id = s.logo_dark_media_id AND ld.deleted_at IS NULL
LEFT JOIN public.media_assets fv ON fv.id = s.favicon_media_id AND fv.deleted_at IS NULL
WHERE s.id = 1;

GRANT SELECT ON public.public_site_settings_view TO anon, authenticated;
