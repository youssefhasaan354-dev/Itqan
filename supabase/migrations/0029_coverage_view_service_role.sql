-- 0029_coverage_view_service_role.sql
-- Ensure server/admin clients using service_role can inspect coverage for draft recitation sets
-- while keeping draft coverage hidden from anon/students/teachers.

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
    OR auth.role() = 'service_role'
    OR public.auth_has_permission('reciters.write')
    OR public.auth_has_permission('audio.write')
  )
GROUP BY rs.id, rs.granularity;

GRANT SELECT ON public.recitation_set_coverage_view TO anon, authenticated;
