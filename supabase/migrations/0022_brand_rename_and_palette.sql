-- 0022_brand_rename_and_palette.sql
-- Brand Rename ("أثر القرآن" / "Athar Al-Quran" — "أكاديمية تعليم القرآن الكريم")
-- and Navy/Gold palette default update (idempotent; preserves internal DB names).

ALTER TABLE public.site_settings
  ALTER COLUMN platform_name_ar SET DEFAULT 'أثر القرآن',
  ALTER COLUMN platform_name_en SET DEFAULT 'Athar Al-Quran',
  ALTER COLUMN tagline_ar SET DEFAULT 'أكاديمية تعليم القرآن الكريم',
  ALTER COLUMN color_preset SET DEFAULT 'navy_gold';

UPDATE public.site_settings
SET
  platform_name_ar = 'أثر القرآن',
  platform_name_en = 'Athar Al-Quran',
  tagline_ar = 'أكاديمية تعليم القرآن الكريم',
  color_preset = 'navy_gold',
  updated_at = now()
WHERE id = 1;

UPDATE public.payment_methods
SET account_identifier = 'athar@instapay'
WHERE code = 'instapay'
  AND account_identifier = 'itqan@instapay';

UPDATE public.email_templates
SET
  subject_ar = replace(replace(subject_ar, 'إتقان', 'أثر القرآن'), 'Itqan', 'Athar Al-Quran'),
  body_html = replace(replace(body_html, 'إتقان', 'أثر القرآن'), 'Itqan', 'Athar Al-Quran')
WHERE subject_ar LIKE '%إتقان%'
   OR subject_ar LIKE '%Itqan%'
   OR body_html LIKE '%إتقان%'
   OR body_html LIKE '%Itqan%';

UPDATE public.email_template_versions
SET
  subject_ar = replace(replace(subject_ar, 'إتقان', 'أثر القرآن'), 'Itqan', 'Athar Al-Quran'),
  body_html = replace(replace(body_html, 'إتقان', 'أثر القرآن'), 'Itqan', 'Athar Al-Quran')
WHERE subject_ar LIKE '%إتقان%'
   OR subject_ar LIKE '%Itqan%'
   OR body_html LIKE '%إتقان%'
   OR body_html LIKE '%Itqan%';

UPDATE public.pages_content
SET
  content = replace(replace(content::text, 'إتقان', 'أثر القرآن'), 'Itqan', 'Athar Al-Quran')::jsonb
WHERE content::text LIKE '%إتقان%'
   OR content::text LIKE '%Itqan%';

INSERT INTO public.pages_content (
  page_key,
  section_key,
  content,
  seo_title_ar,
  seo_description_ar,
  status,
  published_at
)
VALUES
  (
    'privacy',
    'main',
    jsonb_build_object(
      'title_ar', 'سياسة الخصوصية',
      'body_html', '<p>تلتزم أكاديمية <strong>أثر القرآن</strong> بحماية خصوصية بيانات الطلاب والمعلمين وعدم مشاركتها مع أي طرف ثالث إلا بالقدر اللازم لتقديم الخدمة التعليمية وإتمام الدفع.</p><p>تُحفظ إيصالات السداد في حاويات تخزين خاصة لا يمكن الوصول إليها إلا لصاحب الطلب والإدارة المالية المخوّلة.</p>'
    ),
    'سياسة الخصوصية | أثر القرآن',
    'سياسة حماية البيانات والخصوصية في أكاديمية أثر القرآن.',
    'published',
    now()
  ),
  (
    'terms',
    'main',
    jsonb_build_object(
      'title_ar', 'الشروط والأحكام',
      'body_html', '<p>باستخدامك منصة <strong>أثر القرآن — أكاديمية تعليم القرآن الكريم</strong> فإنك توافق على ضوابط التسجيل والاستخدام الشخصي غير التجاري للمواد التعليمية والحلقات المباشرة.</p><p>يُحفظ النص القرآني الكريم في المنصة بالرسم العثماني الموثّق، وتخضع جميع الشهادات الصادرة للتحقق الإلكتروني عبر رمز التحقق المعتمد.</p>'
    ),
    'الشروط والأحكام | أثر القرآن',
    'شروط وأحكام الانتفاع والالتحاق في أكاديمية أثر القرآن.',
    'published',
    now()
  )
ON CONFLICT (page_key, section_key) DO NOTHING;
