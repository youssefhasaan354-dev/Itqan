-- 0028_multi_riwaya_migration_and_progress_guard.sql
-- 1) Add created_at column on public.progress for server-side watch-time & completion bounding
-- 2) Migrate existing Hafs reciters + ayah_audio + word segments idempotently into
--    recitation_sets / recitation_files / recitation_timings WITHOUT breaking legacy playback
-- 3) Create recitation_set_coverage_view for accurate >1000-row coverage reporting

ALTER TABLE public.progress
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- 2) Idempotent backfill of existing Hafs reciters -> recitation_sets + recitation_files + recitation_timings
DO $$
DECLARE
  v_hafs_riwaya_id uuid;
BEGIN
  SELECT id INTO v_hafs_riwaya_id
  FROM public.riwayat
  WHERE slug = 'hafs-an-asim'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_hafs_riwaya_id IS NULL THEN
    RETURN;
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
END $$;

-- 3) Coverage summary view so large (6,236+ file) recitation sets never truncate at 1,000 REST rows
CREATE OR REPLACE VIEW public.recitation_set_coverage_view AS
SELECT
  rs.id AS set_id,
  count(rf.id)::integer AS files_count,
  COALESCE(
    array_agg(DISTINCT rf.surah_number ORDER BY rf.surah_number)
      FILTER (WHERE rf.surah_number IS NOT NULL),
    ARRAY[]::smallint[]
  ) AS present_surahs,
  (
    SELECT count(*)::integer
    FROM public.surahs s
    WHERE (
      rs.granularity = 'surah_files'
      AND EXISTS (
        SELECT 1 FROM public.recitation_files f2
        WHERE f2.set_id = rs.id AND f2.surah_number = s.number AND f2.ayah_number IS NULL
      )
    ) OR (
      rs.granularity = 'ayah_files'
      AND (
        SELECT count(DISTINCT f3.ayah_number)
        FROM public.recitation_files f3
        WHERE f3.set_id = rs.id AND f3.surah_number = s.number AND f3.ayah_number IS NOT NULL
      ) >= s.ayah_count
    )
  ) AS complete_surahs_count
FROM public.recitation_sets rs
LEFT JOIN public.recitation_files rf ON rf.set_id = rs.id
WHERE rs.deleted_at IS NULL
  AND (
    rs.status = 'published'
    OR public.auth_has_permission('reciters.write')
    OR public.auth_has_permission('audio.write')
  )
GROUP BY rs.id, rs.granularity;

GRANT SELECT ON public.recitation_set_coverage_view TO anon, authenticated;
