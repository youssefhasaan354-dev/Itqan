-- 0026_multi_riwaya_reciters_and_safety.sql
-- 1) Addendum B: Ensure all seeded home sections & 9 tracks stay unpublished until reviewed
-- 2) Search normalization function + pg_trgm/FTS indexes on ayahs & edition_ayahs
-- 3) Multi-riwaya tables: riwayat, mushaf_editions, mushaf_edition_imports, edition_ayahs, ayah_mappings, quran_word_roots, user_search_history
-- 4) Reciters extensions + recitation_sets, recitation_files, recitation_timings + recitation-audio bucket
-- 5) Strict permission-gated RLS policies + audit helpers

-- ============================================================================
-- 1. Addendum B — Seeded Content Must Stay Unpublished Without Reviewer
-- ============================================================================

UPDATE public.pages_content
SET
  status = 'draft',
  published_at = NULL,
  updated_at = now()
WHERE page_key = 'home'
  AND status = 'published'
  AND length(btrim(COALESCE(content->>'reviewed_by', ''))) < 2;

ALTER TABLE public.pages_content
  DROP CONSTRAINT IF EXISTS chk_home_section_reviewer;

ALTER TABLE public.pages_content
  ADD CONSTRAINT chk_home_section_reviewer CHECK (
    page_key <> 'home'
    OR status <> 'published'
    OR length(btrim(COALESCE(content->>'reviewed_by', ''))) >= 2
  );

-- Guarantee the 9 seeded tracks remain draft until reviewed
UPDATE public.tracks
SET status = 'draft', updated_at = now()
WHERE slug IN (
  'qaida-nooraniyah',
  'tajweed-makharij',
  'tilawah-tasheeh',
  'hifz-murajaah',
  'tafseer-muyassar',
  'uloom-alquran',
  'ijazah-sanad',
  'tadabbur-amal',
  'kids-tahfeez'
)
  AND requires_scholar_review = true;

-- ============================================================================
-- 2. Arabic Search Normalization Function & Indexes (pg_trgm + FTS)
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE EXTENSION pg_trgm;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;

CREATE OR REPLACE FUNCTION public.normalize_arabic_quran(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT btrim(
    regexp_replace(
      translate(
        regexp_replace(
          COALESCE(raw, ''),
          U&'[\0610-\061A\064B-\065F\0670\06D6-\06ED\0640]',
          '',
          'g'
        ),
        'أإآٱىةؤئ',
        'ااايهوي'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

ALTER TABLE public.ayahs
  ADD COLUMN IF NOT EXISTS text_search_normalized text;

UPDATE public.ayahs
SET text_search_normalized = public.normalize_arabic_quran(text_imlaei_simple)
WHERE text_search_normalized IS NULL
   OR text_search_normalized = '';

CREATE OR REPLACE FUNCTION public.trg_ayahs_normalize_search()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.text_search_normalized := public.normalize_arabic_quran(NEW.text_imlaei_simple);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ayahs_normalize_search ON public.ayahs;
CREATE TRIGGER trg_ayahs_normalize_search
  BEFORE INSERT OR UPDATE OF text_imlaei_simple ON public.ayahs
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_ayahs_normalize_search();

DO $$
BEGIN
  SET LOCAL search_path TO public, extensions;
  CREATE INDEX IF NOT EXISTS idx_ayahs_search_norm_trgm
    ON public.ayahs USING gin (text_search_normalized gin_trgm_ops);
EXCEPTION WHEN undefined_object THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_ayahs_search_norm_fts
  ON public.ayahs USING gin (to_tsvector('arabic', COALESCE(text_search_normalized, '')));

-- ============================================================================
-- 3. Multi-Riwaya & Mushaf Editions Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.riwayat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  imam_ar text NOT NULL,
  rawi_ar text NOT NULL,
  ayah_count_system text NOT NULL DEFAULT 'الكوفي',
  description_ar text,
  status public.content_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_riwayat_status_order
  ON public.riwayat (status, sort_order)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_riwayat_updated_at ON public.riwayat;
CREATE TRIGGER trg_riwayat_updated_at
  BEFORE UPDATE ON public.riwayat
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Seed canonical riwayat names ONLY as drafts for admin review (no fake edition texts)
INSERT INTO public.riwayat (
  slug, name_ar, name_en, imam_ar, rawi_ar, ayah_count_system, status, sort_order
)
VALUES
  ('hafs-an-asim', 'حفص عن عاصم', 'Hafs an Asim', 'عاصم بن أبي النجود الكوفي', 'حفص بن سليمان الأسدي', 'الكوفي', 'draft', 1),
  ('shubah-an-asim', 'شعبة عن عاصم', 'Shubah an Asim', 'عاصم بن أبي النجود الكوفي', 'أبو بكر شعبة بن عياش', 'الكوفي', 'draft', 2),
  ('warsh-an-nafi', 'ورش عن نافع', 'Warsh an Nafi', 'نافع بن عبد الرحمن المدني', 'عثمان بن سعيد (ورش)', 'المدني الأخير', 'draft', 3),
  ('qalun-an-nafi', 'قالون عن نافع', 'Qalun an Nafi', 'نافع بن عبد الرحمن المدني', 'عيسى بن مينا (قالون)', 'المدني الأول', 'draft', 4),
  ('al-duri-an-abi-amr', 'الدوري عن أبي عمرو', 'Al-Duri an Abi Amr', 'أبو عمرو بن العلاء البصري', 'حفص بن عمر الدوري', 'البصري', 'draft', 5),
  ('al-susi-an-abi-amr', 'السوسي عن أبي عمرو', 'Al-Susi an Abi Amr', 'أبو عمرو بن العلاء البصري', 'صالح بن زياد السوسي', 'البصري', 'draft', 6),
  ('khalaf-an-hamzah', 'خلف عن حمزة', 'Khalaf an Hamzah', 'حمزة بن حبيب الزيات', 'خلف بن هشام البزار', 'الكوفي', 'draft', 7),
  ('khallad-an-hamzah', 'خلاد عن حمزة', 'Khallad an Hamzah', 'حمزة بن حبيب الزيات', 'خلاد بن خالد الصيرفي', 'الكوفي', 'draft', 8),
  ('hisham-an-ibn-amir', 'هشام عن ابن عامر', 'Hisham an Ibn Amir', 'عبد الله بن عامر اليحصبي الشامي', 'هشام بن عمار السلمي', 'الشامي', 'draft', 9),
  ('ibn-dhakwan-an-ibn-amir', 'ابن ذكوان عن ابن عامر', 'Ibn Dhakwan an Ibn Amir', 'عبد الله بن عامر اليحصبي الشامي', 'عبد الله بن أحمد بن ذكوان', 'الشامي', 'draft', 10),
  ('al-bazzi-an-ibn-kathir', 'البزي عن ابن كثير', 'Al-Bazzi an Ibn Kathir', 'عبد الله بن كثير الداري المكي', 'أحمد بن محمد البزي', 'المكي', 'draft', 11),
  ('qunbul-an-ibn-kathir', 'قنبل عن ابن كثير', 'Qunbul an Ibn Kathir', 'عبد الله بن كثير الداري المكي', 'محمد بن عبد الرحمن (قنبل)', 'المكي', 'draft', 12),
  ('al-duri-an-al-kisai', 'الدوري عن الكسائي', 'Al-Duri an Al-Kisai', 'علي بن حمزة الكسائي', 'حفص بن عمر الدوري', 'الكوفي', 'draft', 13),
  ('abu-al-harith-an-al-kisai', 'أبو الحارث عن الكسائي', 'Abu Al-Harith an Al-Kisai', 'علي بن حمزة الكسائي', 'الليث بن خالد البغدادي', 'الكوفي', 'draft', 14)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.mushaf_editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  riwaya_id uuid NOT NULL REFERENCES public.riwayat (id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL DEFAULT '',
  publisher_source text NOT NULL,
  license_text text NOT NULL DEFAULT '',
  layout_source text NOT NULL,
  pages_count integer NOT NULL CHECK (pages_count > 0 AND pages_count <= 2000),
  lines_per_page smallint NOT NULL DEFAULT 15 CHECK (lines_per_page > 0 AND lines_per_page <= 35),
  expected_surah_count smallint NOT NULL DEFAULT 114 CHECK (expected_surah_count = 114),
  expected_ayah_count integer NOT NULL CHECK (expected_ayah_count > 0 AND expected_ayah_count <= 7000),
  per_surah_ayah_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  script_font_asset text NOT NULL DEFAULT 'uthmanic-hafs',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'verified', 'published')),
  verified_by text,
  verified_at timestamptz,
  manifest_checksum text,
  current_import_version integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chk_edition_verified_before_publish CHECK (
    status <> 'published'
    OR (
      length(btrim(COALESCE(verified_by, ''))) >= 2
      AND verified_at IS NOT NULL
      AND length(btrim(COALESCE(layout_source, ''))) >= 3
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_mushaf_editions_riwaya_status
  ON public.mushaf_editions (riwaya_id, status)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_mushaf_editions_updated_at ON public.mushaf_editions;
CREATE TRIGGER trg_mushaf_editions_updated_at
  BEFORE UPDATE ON public.mushaf_editions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.mushaf_edition_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id uuid NOT NULL REFERENCES public.mushaf_editions (id) ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number > 0),
  ayah_count integer NOT NULL CHECK (ayah_count > 0),
  manifest_checksum text NOT NULL,
  manifest_payload jsonb NOT NULL,
  notes_ar text,
  imported_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.edition_ayahs (
  id bigserial PRIMARY KEY,
  edition_id uuid NOT NULL REFERENCES public.mushaf_editions (id) ON DELETE CASCADE,
  import_version integer NOT NULL DEFAULT 1,
  surah_number smallint NOT NULL CHECK (surah_number >= 1 AND surah_number <= 114),
  ayah_number smallint NOT NULL CHECK (ayah_number > 0),
  verse_key text NOT NULL,
  text_script text NOT NULL CHECK (length(btrim(text_script)) > 0),
  normalized_search text NOT NULL CHECK (length(btrim(normalized_search)) > 0),
  juz smallint NOT NULL DEFAULT 1 CHECK (juz >= 1 AND juz <= 30),
  page integer NOT NULL CHECK (page > 0),
  words_meta jsonb,
  UNIQUE (edition_id, import_version, surah_number, ayah_number)
);

CREATE INDEX IF NOT EXISTS idx_edition_ayahs_page
  ON public.edition_ayahs (edition_id, import_version, page);

CREATE INDEX IF NOT EXISTS idx_edition_ayahs_surah_ayah
  ON public.edition_ayahs (edition_id, import_version, surah_number, ayah_number);

DO $$
BEGIN
  SET LOCAL search_path TO public, extensions;
  CREATE INDEX IF NOT EXISTS idx_edition_ayahs_search_trgm
    ON public.edition_ayahs USING gin (normalized_search gin_trgm_ops);
EXCEPTION WHEN undefined_object THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_edition_ayahs_search_fts
  ON public.edition_ayahs USING gin (to_tsvector('arabic', normalized_search));

CREATE TABLE IF NOT EXISTS public.ayah_mappings (
  id bigserial PRIMARY KEY,
  edition_id uuid NOT NULL REFERENCES public.mushaf_editions (id) ON DELETE CASCADE,
  edition_surah smallint NOT NULL CHECK (edition_surah >= 1 AND edition_surah <= 114),
  edition_ayah smallint NOT NULL CHECK (edition_ayah > 0),
  hafs_ayah_id integer NOT NULL REFERENCES public.ayahs (id) ON DELETE RESTRICT,
  hafs_verse_key text NOT NULL,
  relation_type text NOT NULL DEFAULT 'exact' CHECK (relation_type IN ('exact', 'split', 'merged')),
  UNIQUE (edition_id, edition_surah, edition_ayah, hafs_ayah_id)
);

-- Optional morphology/root-search hook (empty until verified morphology license is confirmed)
CREATE TABLE IF NOT EXISTS public.quran_word_roots (
  id bigserial PRIMARY KEY,
  root_ar text NOT NULL,
  lemma_ar text,
  surah_number smallint NOT NULL CHECK (surah_number >= 1 AND surah_number <= 114),
  ayah_number smallint NOT NULL CHECK (ayah_number > 0),
  word_position smallint NOT NULL CHECK (word_position > 0),
  source_license text NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quran_word_roots_root
  ON public.quran_word_roots (root_ar);

-- Logged-in user search history
CREATE TABLE IF NOT EXISTS public.user_search_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  query_text text NOT NULL CHECK (length(btrim(query_text)) BETWEEN 1 AND 120),
  edition_slug text NOT NULL DEFAULT 'hafs-default',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_search_history_user_time
  ON public.user_search_history (user_id, created_at DESC);

-- ============================================================================
-- 4. Reciters Extension & Recitation Sets / Files / Timings
-- ============================================================================

ALTER TABLE public.reciters
  ADD COLUMN IF NOT EXISTS name_en text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS bio_ar text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS photo_path text,
  ADD COLUMN IF NOT EXISTS status public.content_status NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

DROP TRIGGER IF EXISTS trg_reciters_updated_at ON public.reciters;
CREATE TRIGGER trg_reciters_updated_at
  BEFORE UPDATE ON public.reciters
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.recitation_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reciter_id uuid NOT NULL REFERENCES public.reciters (id) ON DELETE CASCADE,
  riwaya_id uuid NOT NULL REFERENCES public.riwayat (id) ON DELETE RESTRICT,
  edition_id uuid REFERENCES public.mushaf_editions (id) ON DELETE SET NULL,
  title_ar text NOT NULL,
  style text NOT NULL CHECK (style IN ('murattal', 'mujawwad', 'muallim')),
  granularity text NOT NULL CHECK (granularity IN ('ayah_files', 'surah_files')),
  storage_provider text NOT NULL DEFAULT 'supabase' CHECK (storage_provider IN ('supabase', 'r2', 'bunny', 'external_cdn')),
  storage_prefix text NOT NULL,
  rights_source_text text NOT NULL DEFAULT '',
  status public.content_status NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chk_recitation_set_rights_before_publish CHECK (
    status <> 'published' OR length(btrim(rights_source_text)) >= 5
  )
);

CREATE INDEX IF NOT EXISTS idx_recitation_sets_riwaya_reciter
  ON public.recitation_sets (riwaya_id, reciter_id, status)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_recitation_sets_updated_at ON public.recitation_sets;
CREATE TRIGGER trg_recitation_sets_updated_at
  BEFORE UPDATE ON public.recitation_sets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.recitation_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id uuid NOT NULL REFERENCES public.recitation_sets (id) ON DELETE CASCADE,
  surah_number smallint NOT NULL CHECK (surah_number >= 1 AND surah_number <= 114),
  ayah_number smallint CHECK (ayah_number IS NULL OR ayah_number > 0),
  storage_path text NOT NULL,
  duration_ms integer,
  file_size_bytes bigint,
  checksum_sha256 text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_recitation_files_surah
  ON public.recitation_files (set_id, surah_number)
  WHERE ayah_number IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_recitation_files_ayah
  ON public.recitation_files (set_id, surah_number, ayah_number)
  WHERE ayah_number IS NOT NULL;

DROP TRIGGER IF EXISTS trg_recitation_files_updated_at ON public.recitation_files;
CREATE TRIGGER trg_recitation_files_updated_at
  BEFORE UPDATE ON public.recitation_files
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.recitation_timings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id uuid NOT NULL REFERENCES public.recitation_files (id) ON DELETE CASCADE,
  ayah_number smallint NOT NULL CHECK (ayah_number > 0),
  start_ms integer NOT NULL CHECK (start_ms >= 0),
  end_ms integer NOT NULL CHECK (end_ms >= start_ms),
  word_segments jsonb,
  UNIQUE (file_id, ayah_number)
);

-- Storage bucket for direct-to-storage uploaded recitation recordings (private; signed URLs built server-side)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'recitation-audio',
  'recitation-audio',
  false,
  209715200, -- 200 MB
  ARRAY[
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/aac',
    'audio/ogg',
    'audio/wav',
    'audio/x-wav',
    'audio/webm'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 209715200,
  allowed_mime_types = ARRAY[
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/aac',
    'audio/ogg',
    'audio/wav',
    'audio/x-wav',
    'audio/webm'
  ];

-- ============================================================================
-- 5. Enable RLS & Enforce Strict Permission-Based Access Policies
-- ============================================================================

ALTER TABLE public.riwayat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mushaf_editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mushaf_edition_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edition_ayahs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ayah_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quran_word_roots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_search_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recitation_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recitation_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recitation_timings ENABLE ROW LEVEL SECURITY;

-- Refine reciters read visibility (keep direct writes blocked to service_role only!)
DROP POLICY IF EXISTS reciters_read_only ON public.reciters;
CREATE POLICY reciters_read_only ON public.reciters
  FOR SELECT TO anon, authenticated
  USING (
    (is_active = true AND status = 'published' AND deleted_at IS NULL)
    OR public.auth_has_permission('reciters.write')
  );

-- riwayat
CREATE POLICY riwayat_public_read ON public.riwayat
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' AND deleted_at IS NULL)
    OR public.auth_has_permission('mushaf.write')
  );
CREATE POLICY riwayat_admin_write ON public.riwayat
  FOR ALL TO authenticated
  USING (public.auth_has_permission('mushaf.write'))
  WITH CHECK (public.auth_has_permission('mushaf.write'));

-- mushaf_editions
CREATE POLICY mushaf_editions_public_read ON public.mushaf_editions
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' AND deleted_at IS NULL)
    OR public.auth_has_permission('mushaf.write')
  );
CREATE POLICY mushaf_editions_admin_write ON public.mushaf_editions
  FOR ALL TO authenticated
  USING (public.auth_has_permission('mushaf.write'))
  WITH CHECK (public.auth_has_permission('mushaf.write'));

-- mushaf_edition_imports (admin only)
CREATE POLICY mushaf_edition_imports_admin_all ON public.mushaf_edition_imports
  FOR ALL TO authenticated
  USING (public.auth_has_permission('mushaf.write'))
  WITH CHECK (public.auth_has_permission('mushaf.write'));

-- edition_ayahs (only published edition current version, or mushaf.write)
CREATE POLICY edition_ayahs_public_read ON public.edition_ayahs
  FOR SELECT TO anon, authenticated
  USING (
    public.auth_has_permission('mushaf.write')
    OR EXISTS (
      SELECT 1
      FROM public.mushaf_editions me
      WHERE me.id = edition_id
        AND me.status = 'published'
        AND me.deleted_at IS NULL
        AND me.current_import_version = import_version
    )
  );
CREATE POLICY edition_ayahs_admin_write ON public.edition_ayahs
  FOR ALL TO authenticated
  USING (public.auth_has_permission('mushaf.write'))
  WITH CHECK (public.auth_has_permission('mushaf.write'));

-- ayah_mappings
CREATE POLICY ayah_mappings_public_read ON public.ayah_mappings
  FOR SELECT TO anon, authenticated
  USING (
    public.auth_has_permission('mushaf.write')
    OR EXISTS (
      SELECT 1
      FROM public.mushaf_editions me
      WHERE me.id = edition_id
        AND me.status = 'published'
        AND me.deleted_at IS NULL
    )
  );
CREATE POLICY ayah_mappings_admin_write ON public.ayah_mappings
  FOR ALL TO authenticated
  USING (public.auth_has_permission('mushaf.write'))
  WITH CHECK (public.auth_has_permission('mushaf.write'));

-- quran_word_roots
CREATE POLICY quran_word_roots_public_read ON public.quran_word_roots
  FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY quran_word_roots_admin_write ON public.quran_word_roots
  FOR ALL TO authenticated
  USING (public.auth_has_permission('mushaf.write'))
  WITH CHECK (public.auth_has_permission('mushaf.write'));

-- user_search_history (owner only)
CREATE POLICY user_search_history_self ON public.user_search_history
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- recitation_sets
CREATE POLICY recitation_sets_public_read ON public.recitation_sets
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' AND deleted_at IS NULL)
    OR public.auth_has_permission('reciters.write')
    OR public.auth_has_permission('audio.write')
  );
CREATE POLICY recitation_sets_admin_write ON public.recitation_sets
  FOR ALL TO authenticated
  USING (
    public.auth_has_permission('reciters.write')
    OR public.auth_has_permission('audio.write')
  )
  WITH CHECK (
    public.auth_has_permission('reciters.write')
    OR public.auth_has_permission('audio.write')
  );

-- recitation_files
CREATE POLICY recitation_files_public_read ON public.recitation_files
  FOR SELECT TO anon, authenticated
  USING (
    public.auth_has_permission('audio.write')
    OR public.auth_has_permission('reciters.write')
    OR EXISTS (
      SELECT 1
      FROM public.recitation_sets rs
      WHERE rs.id = set_id
        AND rs.status = 'published'
        AND rs.deleted_at IS NULL
    )
  );
CREATE POLICY recitation_files_admin_write ON public.recitation_files
  FOR ALL TO authenticated
  USING (public.auth_has_permission('audio.write'))
  WITH CHECK (public.auth_has_permission('audio.write'));

-- recitation_timings
CREATE POLICY recitation_timings_public_read ON public.recitation_timings
  FOR SELECT TO anon, authenticated
  USING (
    public.auth_has_permission('audio.write')
    OR public.auth_has_permission('reciters.write')
    OR EXISTS (
      SELECT 1
      FROM public.recitation_files rf
      JOIN public.recitation_sets rs ON rs.id = rf.set_id
      WHERE rf.id = file_id
        AND rs.status = 'published'
        AND rs.deleted_at IS NULL
    )
  );
CREATE POLICY recitation_timings_admin_write ON public.recitation_timings
  FOR ALL TO authenticated
  USING (public.auth_has_permission('audio.write'))
  WITH CHECK (public.auth_has_permission('audio.write'));

-- Storage RLS for recitation-audio bucket
DROP POLICY IF EXISTS recitation_audio_admin_all ON storage.objects;
CREATE POLICY recitation_audio_admin_all ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'recitation-audio'
    AND public.auth_has_permission('audio.write')
  )
  WITH CHECK (
    bucket_id = 'recitation-audio'
    AND public.auth_has_permission('audio.write')
  );
