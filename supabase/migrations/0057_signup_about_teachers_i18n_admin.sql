-- Migration 0057: Student/Teacher signup applications + CV bucket, rich bilingual Teacher profiles,
-- ordered/hideable /about sections (no invented facts), and full Admin CMS/Settings controls
-- (bilingual tagline, navigation, footer, custom colors, replaceable site images, supported locales).
-- Strictly additive. Quran tables remain read-only.

-- 1. Extend teacher_applications for authenticated teacher signup flow
ALTER TABLE public.teacher_applications
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS qualifications_ar text,
  ADD COLUMN IF NOT EXISTS qualifications_en text,
  ADD COLUMN IF NOT EXISTS ijazah_ar text,
  ADD COLUMN IF NOT EXISTS ijazah_en text,
  ADD COLUMN IF NOT EXISTS experience_years integer CHECK (experience_years IS NULL OR (experience_years >= 0 AND experience_years <= 80)),
  ADD COLUMN IF NOT EXISTS experience_ar text,
  ADD COLUMN IF NOT EXISTS experience_en text,
  ADD COLUMN IF NOT EXISTS riwayat text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS languages text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cv_storage_path text,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

CREATE INDEX IF NOT EXISTS idx_teacher_applications_user_id
  ON public.teacher_applications (user_id)
  WHERE user_id IS NOT NULL AND deleted_at IS NULL;

-- Applicants may read ONLY their own application status (zero self-approval or cross-user read)
DROP POLICY IF EXISTS teacher_applications_owner_read ON public.teacher_applications;
CREATE POLICY teacher_applications_owner_read ON public.teacher_applications
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND user_id = auth.uid()
  );

-- 2. Private storage bucket for teacher application CVs (random paths, signed URLs via server role only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'teacher-cvs',
  'teacher-cvs',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png'
  ]
)
ON CONFLICT (id) DO NOTHING;

-- 3. Extend profiles for rich bilingual public teacher profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS teacher_slug text,
  ADD COLUMN IF NOT EXISTS teacher_title_en text,
  ADD COLUMN IF NOT EXISTS bio_en text,
  ADD COLUMN IF NOT EXISTS qualifications_ar text,
  ADD COLUMN IF NOT EXISTS qualifications_en text,
  ADD COLUMN IF NOT EXISTS ijazah_ar text,
  ADD COLUMN IF NOT EXISTS ijazah_en text,
  ADD COLUMN IF NOT EXISTS experience_years integer CHECK (experience_years IS NULL OR (experience_years >= 0 AND experience_years <= 80)),
  ADD COLUMN IF NOT EXISTS experience_ar text,
  ADD COLUMN IF NOT EXISTS experience_en text,
  ADD COLUMN IF NOT EXISTS riwayat text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS languages text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS teacher_photo_path text,
  ADD COLUMN IF NOT EXISTS teacher_sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS teacher_public_visible boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_teacher_slug_unique
  ON public.profiles (teacher_slug)
  WHERE teacher_slug IS NOT NULL AND deleted_at IS NULL;

-- Append-only update to public_teachers_view (never exposes email, phone, or internal fields)
CREATE OR REPLACE VIEW public.public_teachers_view AS
SELECT
  id,
  full_name,
  avatar_media_id,
  bio_ar,
  teacher_title_ar,
  teacher_specialties,
  teacher_slug,
  teacher_title_en,
  bio_en,
  qualifications_ar,
  qualifications_en,
  ijazah_ar,
  ijazah_en,
  experience_years,
  experience_ar,
  experience_en,
  riwayat,
  languages,
  teacher_photo_path,
  teacher_sort_order,
  teacher_public_visible
FROM public.profiles
WHERE is_teacher = true
  AND teacher_public_visible = true
  AND is_suspended = false
  AND deleted_at IS NULL
ORDER BY teacher_sort_order ASC, created_at ASC;

GRANT SELECT ON public.public_teachers_view TO anon, authenticated;

-- 4. Extend pages_content with ordering & hide toggle for rich /about and home CMS
ALTER TABLE public.pages_content
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;

-- Seed structured /about sections idempotently (ONLY owner-authorized statements; ZERO invented names/facts/numbers)
INSERT INTO public.pages_content (page_key, section_key, content, status, sort_order, is_hidden)
VALUES
  (
    'about',
    'hero',
    jsonb_build_object(
      'eyebrow_ar', 'أثر القرآن',
      'eyebrow_en', 'Athar Al-Quran',
      'title_ar', 'عن أكاديمية أثر القرآن',
      'title_en', 'About Athar Al-Quran Academy',
      'body_ar', 'خبرة أكثر من عشر سنوات في التدريس، ومتاح تعليم القرآن لغير الناطقين بالعربية.',
      'body_en', 'Over ten years of teaching experience. Quran teaching is available for non-Arabic speakers.',
      'image_url', '/images/hero-mosque.webp',
      'reviewed_by', 'owner-authorized-prompt'
    ),
    'published',
    1,
    false
  ),
  (
    'about',
    'non_arab',
    jsonb_build_object(
      'eyebrow_ar', 'تعليم عالمي',
      'eyebrow_en', 'Global Learning',
      'title_ar', 'متاح تعليم القرآن لغير الناطقين بالعربية',
      'title_en', 'Quran Teaching Available for Non-Arabic Speakers',
      'body_ar', 'نوفر مساراً ميسراً لتعليم تلاوة القرآن الكريم وحفظه لغير الناطقين بالعربية بخطوات واضحة ومتابعة منظمة. تواصل معنا للتعرف على المواعيد والتفاصيل المتاحة.',
      'body_en', 'We offer an accessible path to learn Quran recitation and memorization for non-Arabic speakers with clear steps and organized follow-up. Contact us to learn about available schedules and details.',
      'image_url', '/images/study-desk.webp',
      'cta_label_ar', 'تواصل معنا',
      'cta_label_en', 'Contact Us',
      'cta_href', '/contact',
      'reviewed_by', 'owner-authorized-prompt'
    ),
    'published',
    2,
    false
  ),
  (
    'about',
    'story',
    jsonb_build_object(
      'title_ar', 'قصتنا',
      'title_en', 'Our Story',
      'body_ar', '',
      'body_en', '',
      'image_url', '/images/islamic-dome.webp'
    ),
    'draft',
    3,
    true
  ),
  (
    'about',
    'vision_mission',
    jsonb_build_object(
      'title_ar', 'الرؤية والرسالة',
      'title_en', 'Vision & Mission',
      'body_ar', '',
      'body_en', '',
      'items', '[]'::jsonb
    ),
    'draft',
    4,
    true
  ),
  (
    'about',
    'values',
    jsonb_build_object(
      'title_ar', 'قيمنا',
      'title_en', 'Our Values',
      'items', '[]'::jsonb
    ),
    'draft',
    5,
    true
  ),
  (
    'about',
    'programs',
    jsonb_build_object(
      'title_ar', 'برامجنا التعليمية',
      'title_en', 'Our Programs',
      'items', '[]'::jsonb
    ),
    'draft',
    6,
    true
  ),
  (
    'about',
    'methodology',
    jsonb_build_object(
      'title_ar', 'منهجية التدريس',
      'title_en', 'Teaching Methodology',
      'body_ar', '',
      'body_en', '',
      'items', '[]'::jsonb
    ),
    'draft',
    7,
    true
  ),
  (
    'about',
    'teachers',
    jsonb_build_object(
      'title_ar', 'هيئة المعلمين',
      'title_en', 'Our Teachers',
      'body_ar', '',
      'body_en', '',
      'reviewed_by', 'owner-authorized-prompt'
    ),
    'published',
    8,
    false
  ),
  (
    'about',
    'achievements',
    jsonb_build_object(
      'title_ar', 'الإنجازات',
      'title_en', 'Achievements',
      'items', '[]'::jsonb
    ),
    'draft',
    9,
    true
  ),
  (
    'about',
    'gallery',
    jsonb_build_object(
      'title_ar', 'معرض الصور',
      'title_en', 'Gallery',
      'items', '[]'::jsonb
    ),
    'draft',
    10,
    true
  ),
  (
    'about',
    'video',
    jsonb_build_object(
      'title_ar', 'فيديو تعريفي',
      'title_en', 'Introduction Video',
      'video_url', '',
      'body_ar', '',
      'body_en', ''
    ),
    'draft',
    11,
    true
  ),
  (
    'about',
    'faq',
    jsonb_build_object(
      'title_ar', 'الأسئلة الشائعة',
      'title_en', 'Frequently Asked Questions',
      'reviewed_by', 'owner-authorized-prompt'
    ),
    'published',
    12,
    false
  ),
  (
    'about',
    'contact_cta',
    jsonb_build_object(
      'title_ar', 'تواصل معنا للبدء',
      'title_en', 'Contact Us to Get Started',
      'body_ar', 'يسعدنا الإجابة عن استفساراتكم حول البرامج والمواعيد المتاحة للناطقين بالعربية وغير الناطقين بها.',
      'body_en', 'We are happy to answer your questions about available programs and schedules for Arabic and non-Arabic speakers.',
      'cta_label_ar', 'تواصل معنا',
      'cta_label_en', 'Contact Us',
      'cta_href', '/contact',
      'reviewed_by', 'owner-authorized-prompt'
    ),
    'published',
    13,
    false
  )
ON CONFLICT (page_key, section_key) DO NOTHING;

-- 5. Extend site_settings for full Admin control (bilingual tagline, navigation, footer, custom colors, replaceable site images, locales)
ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS tagline_en text NOT NULL DEFAULT 'Quran Learning Academy',
  ADD COLUMN IF NOT EXISTS nav_config jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS footer_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS site_images jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS custom_colors jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS supported_locales text[] NOT NULL DEFAULT ARRAY['ar', 'en'];

-- Append-only update to public_site_settings_view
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
  s.motion_level,
  s.pwa_enabled,
  s.pwa_offline_packs_enabled,
  s.pwa_audio_offline_enabled,
  s.pwa_install_prompt_enabled,
  s.pwa_kill_switch,
  s.pwa_manifest_name,
  s.pwa_manifest_short_name,
  s.recitation_recording_legal_approved,
  s.recitation_retention_days_reviewed,
  s.recitation_retention_days_unreviewed,
  s.tagline_en,
  s.nav_config,
  s.footer_config,
  s.site_images,
  s.custom_colors,
  s.supported_locales
FROM public.site_settings s
LEFT JOIN public.media_assets ll ON ll.id = s.logo_light_media_id AND ll.deleted_at IS NULL
LEFT JOIN public.media_assets ld ON ld.id = s.logo_dark_media_id AND ld.deleted_at IS NULL
LEFT JOIN public.media_assets fv ON fv.id = s.favicon_media_id AND fv.deleted_at IS NULL
WHERE s.id = 1;

GRANT SELECT ON public.public_site_settings_view TO anon, authenticated;
