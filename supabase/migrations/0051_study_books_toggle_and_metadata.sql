-- 0051: Study books metadata & per-book admin toggle (NO tafsir text stored in Postgres).
-- Extends tafsir_sources to serve as the central toggleable catalog for static compressed
-- JSON study chunks served from Supabase Storage bucket `study-chunks`.

ALTER TABLE public.tafsir_sources
  DROP CONSTRAINT IF EXISTS tafsir_sources_kind_check;

ALTER TABLE public.tafsir_sources
  ADD CONSTRAINT tafsir_sources_kind_check
  CHECK (kind IN ('tafsir', 'irab', 'asbab', 'gharib', 'meanings', 'benefits'));

ALTER TABLE public.tafsir_sources
  ADD COLUMN IF NOT EXISTS publisher_ar text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS edition_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS version_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS permission_status text NOT NULL DEFAULT 'cleared'
    CHECK (permission_status IN ('cleared', 'published_owner_decision_pending', 'pending_review')),
  ADD COLUMN IF NOT EXISTS chunks_base_path text,
  ADD COLUMN IF NOT EXISTS ayah_coverage_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_gzip_bytes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Admin/authorized editors (`mushaf.write`) can view ALL study books (including disabled)
-- and toggle `is_published` immediately without redeploying.
DROP POLICY IF EXISTS tafsir_sources_admin_read ON public.tafsir_sources;
CREATE POLICY tafsir_sources_admin_read ON public.tafsir_sources
  FOR SELECT TO authenticated
  USING (public.auth_has_permission('mushaf.write'));

DROP POLICY IF EXISTS tafsir_sources_admin_update ON public.tafsir_sources;
CREATE POLICY tafsir_sources_admin_update ON public.tafsir_sources
  FOR UPDATE TO authenticated
  USING (public.auth_has_permission('mushaf.write'))
  WITH CHECK (public.auth_has_permission('mushaf.write'));

DROP POLICY IF EXISTS tafsir_sources_admin_insert ON public.tafsir_sources;
CREATE POLICY tafsir_sources_admin_insert ON public.tafsir_sources
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_has_permission('mushaf.write'));

-- Public read-only Storage bucket for immutable static compressed JSON chunks (no PII, no PDFs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'study-chunks',
  'study-chunks',
  true,
  5242880,
  ARRAY['application/json']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['application/json'];

DROP POLICY IF EXISTS study_chunks_public_read ON storage.objects;
CREATE POLICY study_chunks_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'study-chunks');

-- Seed / upsert metadata for ALL 19 verified books (OWNER DECISION: is_published = true by default).
-- Contemporary works are explicitly marked `published_owner_decision_pending` (never `cleared`).
INSERT INTO public.tafsir_sources (
  id, kind, title_ar, author_ar, era_ar, publisher_ar, edition_text, version_text,
  license_text, attribution_ar, source_url, permission_status, chunks_base_path,
  sort_order, is_published
) VALUES
  ('al-mokhtasar-quranenc', 'tafsir', 'المختصر في تفسير القرآن الكريم', 'مركز تفسير للدراسات القرآنية', 'معاصر', 'مركز تفسير للدراسات القرآنية (عبر QuranEnc)', 'النسخة المعتمدة على QuranEnc', '1.0.0', 'Published by owner decision — permission pending (QuranEnc terms: no modification, attribution, version)', 'المختصر في تفسير القرآن الكريم — إعداد مركز تفسير للدراسات القرآنية، المصدر: quranenc.com (الإصدار 1.0.0)', 'https://quranenc.com/en/browse/arabic_mokhtasar', 'published_owner_decision_pending', 'books/al-mokhtasar-quranenc', 10, true),
  ('al-muyassar', 'tafsir', 'التفسير الميسر', 'نخبة من العلماء — إشراف مجمع الملك فهد', 'معاصر', 'مجمع الملك فهد لطباعة المصحف الشريف', 'عبر الموسوعة القرآنية', '2026-12-28', 'Published by owner decision — permission pending', 'التفسير الميسر — مجمع الملك فهد لطباعة المصحف الشريف (عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/al-muyassar', 20, true),
  ('saadi', 'tafsir', 'تيسير الكريم الرحمن', 'عبد الرحمن بن ناصر السعدي', 'ت ١٣٧٦هـ', 'مؤسسة الرسالة', 'الأولى، ١٤٢٠هـ / ٢٠٠٠م', '2026-12-28', 'Published by owner decision — permission pending', 'تيسير الكريم الرحمن — الشيخ عبد الرحمن السعدي (مؤسسة الرسالة، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/saadi', 30, true),
  ('jalalayn', 'tafsir', 'تفسير الجلالين', 'جلال الدين المحلي وجلال الدين السيوطي', 'ت ٨٦٤هـ / ٩١١هـ', 'دار الحديث — القاهرة', 'الأولى', '2026-12-28', 'Classical heritage via Quranpedia.net', 'تفسير الجلالين — تراث إسلامي (عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/jalalayn', 40, true),
  ('ibn-kathir', 'tafsir', 'تفسير القرآن العظيم (ابن كثير)', 'الحافظ إسماعيل بن عمر بن كثير', 'ت ٧٧٤هـ', 'دار طيبة للنشر والتوزيع', 'الثانية', '2026-12-28', 'Classical heritage via Quranpedia.net', 'تفسير القرآن العظيم — الحافظ ابن كثير (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/ibn-kathir', 50, true),
  ('baghawi', 'tafsir', 'معالم التنزيل (البغوي)', 'أبو محمد الحسين بن مسعود البغوي', 'ت ٥١٦هـ', 'دار طيبة للنشر والتوزيع', 'الرابعة', '2026-12-28', 'Classical heritage via Quranpedia.net', 'معالم التنزيل — الإمام البغوي (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/baghawi', 60, true),
  ('qurtubi', 'tafsir', 'الجامع لأحكام القرآن (القرطبي)', 'أبو عبد الله محمد بن أحمد القرطبي', 'ت ٦٧١هـ', 'دار الكتب المصرية — القاهرة', 'الثانية', '2026-12-28', 'Classical heritage via Quranpedia.net', 'الجامع لأحكام القرآن — الإمام القرطبي (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/qurtubi', 70, true),
  ('ibn-juzayy', 'tafsir', 'التسهيل لعلوم التنزيل (ابن جزي)', 'محمد بن أحمد بن جزي الكلبي الغرناطي', 'ت ٧٤١هـ', 'شركة دار الأرقم بن أبي الأرقم — بيروت', 'الأولى', '2026-12-28', 'Classical heritage via Quranpedia.net', 'التسهيل لعلوم التنزيل — ابن جزي الكلبي (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/ibn-juzayy', 80, true),
  ('aysar-al-tafasir', 'tafsir', 'أيسر التفاسير لكلام العلي الكبير', 'أبو بكر جابر الجزائري', 'ت ١٤٣٩هـ', 'مكتبة العلوم والحكم — المدينة المنورة', 'الخامسة', '2026-12-28', 'Published by owner decision — permission pending', 'أيسر التفاسير — الشيخ أبو بكر الجزائري (مكتبة العلوم والحكم، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/aysar-al-tafasir', 90, true),
  ('sharawi', 'tafsir', 'خواطر الشعراوي (تفسير الشعراوي)', 'محمد متولي الشعراوي', 'ت ١٤١٩هـ', 'مطابع أخبار اليوم', 'عبر الموسوعة القرآنية (تغطية جزئية: ٣٥٩٣ آية)', '2026-12-28', 'Published by owner decision — permission pending', 'خواطر الشعراوي — الشيخ محمد متولي الشعراوي (مطابع أخبار اليوم، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/sharawi', 100, true),
  ('wahidi-asbab', 'asbab', 'أسباب نزول القرآن', 'أبو الحسن علي بن أحمد الواحدي', 'ت ٤٦٨هـ', 'تراث إسلامي — عبر الموسوعة القرآنية', 'عبر الموسوعة القرآنية', '2026-12-28', 'Classical heritage via Quranpedia.net', 'أسباب نزول القرآن — الإمام الواحدي (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/wahidi-asbab', 110, true),
  ('al-muharrar-asbab', 'asbab', 'المحرر في أسباب نزول القرآن من خلال الكتب التسعة', 'د. خالد بن سليمان المزيني', 'معاصر', 'دار ابن الجوزي — الدمام', 'الأولى، ١٤٢٧هـ / ٢٠٠٦م', '2026-12-28', 'Published by owner decision — permission pending', 'المحرر في أسباب نزول القرآن — د. خالد المزيني (دار ابن الجوزي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/al-muharrar-asbab', 120, true),
  ('ukbari-irab', 'irab', 'التبيان في إعراب القرآن', 'أبو البقاء عبد الله بن الحسين العكبري', 'ت ٦١٦هـ', 'عيسى البابي الحلبي وشركاه', 'عبر الموسوعة القرآنية', '2026-12-28', 'Classical heritage via Quranpedia.net', 'التبيان في إعراب القرآن — أبو البقاء العكبري (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/ukbari-irab', 130, true),
  ('al-jadwal-irab', 'irab', 'الجدول في إعراب القرآن الكريم', 'محمود بن عبد الرحيم صافي', 'معاصر', 'دار الرشيد (دمشق) — مؤسسة الإيمان (بيروت)', 'الثالثة', '2026-12-28', 'Published by owner decision — permission pending', 'الجدول في إعراب القرآن — محمود صافي (دار الرشيد / مؤسسة الإيمان، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/al-jadwal-irab', 140, true),
  ('al-siraj-meanings', 'meanings', 'السراج في بيان غريب القرآن', 'محمد بن عبد العزيز الخضيري', 'معاصر', 'مكتبة الملك فهد الوطنية — المملكة العربية السعودية', 'الأولى، ١٤٢٩هـ / ٢٠٠٨م', '2026-12-28', 'Published by owner decision — permission pending', 'السراج في بيان غريب القرآن — محمد بن عبد العزيز الخضيري (عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/al-siraj-meanings', 150, true),
  ('kalimat-al-quran', 'meanings', 'كلمات القرآن تفسير وبيان', 'حسنين محمد مخلوف', 'ت ١٤١٠هـ', 'غير محدد في المصدر — عبر الموسوعة القرآنية', 'عبر الموسوعة القرآنية', '2026-12-28', 'Published by owner decision — permission pending', 'كلمات القرآن تفسير وبيان — الشيخ حسنين محمد مخلوف (عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/kalimat-al-quran', 160, true),
  ('sijistani-gharib', 'gharib', 'نزهة القلوب في تفسير غريب القرآن', 'أبو بكر محمد بن عزيز السجستاني', 'ت ٣٣٠هـ', 'تراث إسلامي — عبر الموسوعة القرآنية', 'عبر الموسوعة القرآنية', '2026-12-28', 'Classical heritage via Quranpedia.net', 'نزهة القلوب — أبو بكر السجستاني (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/sijistani-gharib', 170, true),
  ('ibn-al-jawzi-gharib', 'meanings', 'تذكرة الأريب في تفسير الغريب', 'أبو الفرج عبد الرحمن بن الجوزي', 'ت ٥٩٧هـ', 'دار الكتب العلمية — بيروت', 'الأولى', '2026-12-28', 'Classical heritage via Quranpedia.net', 'تذكرة الأريب — ابن الجوزي (تراث إسلامي، عبر quranpedia.net)', 'https://quranpedia.net/dumps', 'cleared', 'books/ibn-al-jawzi-gharib', 180, true),
  ('quranpedia-tadabbur-notes', 'benefits', 'الوقفات التدبرية والفوائد', 'مؤلفون متعددون (مجمع عبر الموسوعة القرآنية)', 'متنوع', 'الموسوعة القرآنية — quranpedia.net', 'تجميعة الوقفات التدبرية', '2026-12-28', 'Published by owner decision — permission pending', 'الوقفات التدبرية والفوائد — منسوبة لمؤلفيها عبر الموسوعة القرآنية (quranpedia.net)', 'https://quranpedia.net/dumps', 'published_owner_decision_pending', 'books/quranpedia-tadabbur-notes', 190, true)
ON CONFLICT (id) DO UPDATE SET
  kind = EXCLUDED.kind,
  title_ar = EXCLUDED.title_ar,
  author_ar = EXCLUDED.author_ar,
  era_ar = EXCLUDED.era_ar,
  publisher_ar = EXCLUDED.publisher_ar,
  edition_text = EXCLUDED.edition_text,
  version_text = EXCLUDED.version_text,
  license_text = EXCLUDED.license_text,
  attribution_ar = EXCLUDED.attribution_ar,
  source_url = EXCLUDED.source_url,
  permission_status = EXCLUDED.permission_status,
  chunks_base_path = EXCLUDED.chunks_base_path,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();
