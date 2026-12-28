-- 0053: Keep tafsir_sources strictly service_role-writable so direct client sessions
-- (even admin/super_admin) cannot bypass Zod validation or audit_log on book toggles.
-- Admin per-book on/off toggle runs exclusively through `toggleStudyBookPublishedAction`
-- using the service role after server-side `assertActionPermission('mushaf.write')`.

DROP POLICY IF EXISTS tafsir_sources_admin_insert ON public.tafsir_sources;
DROP POLICY IF EXISTS tafsir_sources_admin_update ON public.tafsir_sources;
