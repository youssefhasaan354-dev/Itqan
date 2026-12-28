-- 0054: Strict book publishing gates (`rights_status`, `cache_version`,
-- `publish_uncleared_books_in_production`) + unpublish `notes` tadabbur per Source Hygiene.

ALTER TABLE public.tafsir_sources
  ADD COLUMN IF NOT EXISTS rights_status text NOT NULL DEFAULT 'unknown'
    CHECK (rights_status IN ('cleared', 'owner_decision_permission_pending', 'unknown', 'restricted')),
  ADD COLUMN IF NOT EXISTS cache_version integer NOT NULL DEFAULT 1;

-- Backfill rights_status faithfully from verified status (NEVER auto-label anything 'cleared')
UPDATE public.tafsir_sources
SET rights_status = 'cleared'
WHERE id IN (
  'jalalayn',
  'ibn-kathir',
  'baghawi',
  'qurtubi',
  'ibn-juzayy',
  'wahidi-asbab',
  'ukbari-irab',
  'sijistani-gharib',
  'ibn-al-jawzi-gharib'
);

UPDATE public.tafsir_sources
SET rights_status = 'owner_decision_permission_pending'
WHERE id IN (
  'al-mokhtasar-quranenc',
  'al-muyassar',
  'saadi',
  'aysar-al-tafasir',
  'sharawi',
  'al-muharrar-asbab',
  'al-jadwal-irab',
  'al-siraj-meanings',
  'kalimat-al-quran'
);

-- Source Hygiene (F): `notes` (53,381 entries from 806 authors) has no explicit redistribution
-- licence from its authors; keep unpublished until licensed.
UPDATE public.tafsir_sources
SET rights_status = 'unknown',
    is_published = false,
    updated_at = now()
WHERE id = 'quranpedia-tadabbur-notes';

-- Global production override (default OFF). Requires explicit owner confirmation phrase & audit_log.
ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS publish_uncleared_books_in_production boolean NOT NULL DEFAULT false;

-- Public catalog API uses server-side filtering; rights_status itself is NEVER returned publicly.
COMMENT ON COLUMN public.tafsir_sources.rights_status IS
  'Admin-only rights gate: cleared | owner_decision_permission_pending | unknown | restricted. Never expose publicly.';
