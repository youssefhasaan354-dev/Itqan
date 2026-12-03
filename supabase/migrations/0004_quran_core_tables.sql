-- 0004_quran_core_tables.sql
-- Immutable Quran reference tables (read-only for everyone except service_role)

CREATE TABLE IF NOT EXISTS public.surahs (
  number smallint PRIMARY KEY CHECK (number >= 1 AND number <= 114),
  name_ar text NOT NULL,
  name_uthmani text NOT NULL,
  name_en text NOT NULL,
  revelation_place text NOT NULL CHECK (revelation_place IN ('makkah', 'madinah')),
  ayah_count smallint NOT NULL CHECK (ayah_count > 0),
  bismillah_pre boolean NOT NULL DEFAULT true,
  page_start smallint NOT NULL CHECK (page_start >= 1 AND page_start <= 604),
  page_end smallint NOT NULL CHECK (page_end >= 1 AND page_end <= 604)
);

CREATE TABLE IF NOT EXISTS public.ayahs (
  id integer PRIMARY KEY CHECK (id >= 1 AND id <= 6236),
  surah_number smallint NOT NULL REFERENCES public.surahs (number) ON DELETE RESTRICT,
  ayah_number smallint NOT NULL CHECK (ayah_number > 0),
  verse_key text NOT NULL UNIQUE,
  text_uthmani text NOT NULL CHECK (length(trim(text_uthmani)) > 0),
  text_uthmani_tajweed text NOT NULL CHECK (length(trim(text_uthmani_tajweed)) > 0),
  text_imlaei_simple text NOT NULL CHECK (length(trim(text_imlaei_simple)) > 0),
  juz smallint NOT NULL CHECK (juz >= 1 AND juz <= 30),
  hizb smallint NOT NULL CHECK (hizb >= 1 AND hizb <= 60),
  rub_el_hizb smallint NOT NULL CHECK (rub_el_hizb >= 1 AND rub_el_hizb <= 240),
  page smallint NOT NULL CHECK (page >= 1 AND page <= 604),
  sajdah text,
  words_meta jsonb,
  UNIQUE (surah_number, ayah_number)
);

CREATE INDEX IF NOT EXISTS idx_ayahs_page ON public.ayahs (page);
CREATE INDEX IF NOT EXISTS idx_ayahs_juz ON public.ayahs (juz);
CREATE INDEX IF NOT EXISTS idx_ayahs_surah_ayah ON public.ayahs (surah_number, ayah_number);
CREATE INDEX IF NOT EXISTS idx_ayahs_imlaei_fts ON public.ayahs USING gin (to_tsvector('arabic', text_imlaei_simple));

CREATE TABLE IF NOT EXISTS public.reciters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  style_ar text NOT NULL,
  source_provider text NOT NULL,
  source_id text NOT NULL,
  audio_base_url text NOT NULL,
  supports_word_sync boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.ayah_audio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reciter_id uuid NOT NULL REFERENCES public.reciters (id) ON DELETE CASCADE,
  ayah_id integer NOT NULL REFERENCES public.ayahs (id) ON DELETE CASCADE,
  audio_url text NOT NULL,
  duration_ms integer,
  segments jsonb,
  UNIQUE (reciter_id, ayah_id)
);

CREATE INDEX IF NOT EXISTS idx_ayah_audio_reciter_ayah ON public.ayah_audio (reciter_id, ayah_id);
