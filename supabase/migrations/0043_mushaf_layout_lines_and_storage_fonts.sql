-- QUL V2 (1421H) exact 15-line layout lines table (surah_name, basmallah, ayah, is_centered)
-- Read-only for anon and authenticated; writable exclusively by service_role (`import-qul-v2`).

CREATE TABLE IF NOT EXISTS public.mushaf_layout_lines (
  edition_slug text NOT NULL DEFAULT 'hafs-default',
  page_number smallint NOT NULL CHECK (page_number >= 1 AND page_number <= 2000),
  line_number smallint NOT NULL CHECK (line_number >= 1 AND line_number <= 30),
  line_type text NOT NULL CHECK (line_type IN ('surah_name', 'basmallah', 'ayah')),
  is_centered boolean NOT NULL DEFAULT false,
  surah_number smallint REFERENCES public.surahs(number) ON DELETE RESTRICT,
  first_word_id integer,
  last_word_id integer,
  PRIMARY KEY (edition_slug, page_number, line_number)
);

CREATE INDEX IF NOT EXISTS idx_mushaf_layout_lines_lookup
  ON public.mushaf_layout_lines (edition_slug, page_number, line_number);

ALTER TABLE public.mushaf_layout_lines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mushaf_layout_lines_public_read ON public.mushaf_layout_lines;
CREATE POLICY mushaf_layout_lines_public_read ON public.mushaf_layout_lines
  FOR SELECT TO anon, authenticated
  USING (true);
