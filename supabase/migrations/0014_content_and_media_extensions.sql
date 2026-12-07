-- 0014_content_and_media_extensions.sql
-- Phase 2b: Extends existing tracks, courses, modules, lessons, and media_assets tables,
-- seeds the 6 foundational tracks, configures bucket MIME/size limits, fixes paywall RLS,
-- and enforces permission-based RLS (zero hardcoded role='admin' checks).

-- 1) Extend tracks with created_by + seed the 6 foundational tracks
ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

INSERT INTO public.tracks (slug, title_ar, subtitle_ar, description_ar, icon_name, accent_token, sort_order, status, is_demo)
VALUES
  (
    'qaida-nooraniyah',
    'القاعدة النورانية وتأسيس القراءة',
    'الخطوة الأولى لإتقان الحروف والحركات والتهجئة الصحيحة',
    'تأسيس متدرج لقراءة المصحف الشريف وفق المخارج والصفات الصحيحة من الصفر.',
    'BookOpen',
    'emerald',
    1,
    'published',
    false
  ),
  (
    'tajweed-makharij',
    'التجويد ومخارج الحروف',
    'أحكام التلاوة النظرية والتطبيقية ومخارج الحروف وصفاتها',
    'دراسة منظمة لأحكام النون والميم الساكنتين والمدود والمخارج مع التطبيق العملي.',
    'AudioLines',
    'gold',
    2,
    'published',
    false
  ),
  (
    'tilawah-tasheeh',
    'التلاوة وتصحيح الأداء',
    'قراءة متقنة بإشراف المجازين وتصحيح اللحن الجلي والخفي',
    'مسار تطبيقي لضبط التلاوة اليومية وتصحيح الأداء الصوتي على معلمين متقنين.',
    'Mic',
    'emerald',
    3,
    'published',
    false
  ),
  (
    'hifz-murajaah',
    'الحفظ والمراجعة المنهجية',
    'خطط متدرجة لحفظ كتاب الله وتثبيت المحفوظ ومراجعته',
    'برامج عملية للحفظ الجديد والربط والمراجعة الدورية مع متابعة مستمرة.',
    'BookmarkCheck',
    'gold',
    4,
    'published',
    false
  ),
  (
    'tafseer-muyassar',
    'التفسير الميسّر',
    'فهم معاني الآيات ومقاصد السور بأسلوب واضح وموثوق',
    'تفسير منضبط يعين المسلم على تدبر كتاب الله والعمل بهداياته.',
    'Sparkles',
    'emerald',
    5,
    'published',
    false
  ),
  (
    'uloom-alquran',
    'علوم القرآن الكريم',
    'المدخل المنهجي لعلوم الوحي والقراءات والناسخ والمنسوخ',
    'تأصيل علمي رصين في أسباب النزول وجمع القرآن والقراءات وأصول التفسير.',
    'ScrollText',
    'gold',
    6,
    'published',
    false
  )
ON CONFLICT (slug) DO NOTHING;

-- 2) Extend courses with sort_order, created_by, and ON DELETE SET NULL media FKs
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_courses_track_sort ON public.courses (track_id, sort_order);

UPDATE public.courses c
SET thumbnail_media_id = NULL
WHERE c.thumbnail_media_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.media_assets m WHERE m.id = c.thumbnail_media_id);

UPDATE public.courses c
SET promo_video_media_id = NULL
WHERE c.promo_video_media_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.media_assets m WHERE m.id = c.promo_video_media_id);

ALTER TABLE public.courses
  DROP CONSTRAINT IF EXISTS fk_courses_thumbnail_media,
  ADD CONSTRAINT fk_courses_thumbnail_media
    FOREIGN KEY (thumbnail_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;

ALTER TABLE public.courses
  DROP CONSTRAINT IF EXISTS fk_courses_promo_video_media,
  ADD CONSTRAINT fk_courses_promo_video_media
    FOREIGN KEY (promo_video_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;

-- 3) Extend modules with created_by
ALTER TABLE public.modules
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

-- 4) Extend lessons with nullable slug -> backfill -> NOT NULL + partial UNIQUE index,
-- description_ar, created_by, and ON DELETE SET NULL media FKs
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS description_ar text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

UPDATE public.lessons
SET slug = 'lesson-' || substr(id::text, 1, 8)
WHERE slug IS NULL OR length(trim(slug)) = 0;

ALTER TABLE public.lessons
  ALTER COLUMN slug SET DEFAULT ('lesson-' || substr(gen_random_uuid()::text, 1, 8)),
  ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_lessons_course_slug_active
  ON public.lessons (course_id, slug)
  WHERE deleted_at IS NULL;

UPDATE public.lessons l
SET video_media_id = NULL
WHERE l.video_media_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.media_assets m WHERE m.id = l.video_media_id);

UPDATE public.lessons l
SET audio_media_id = NULL
WHERE l.audio_media_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.media_assets m WHERE m.id = l.audio_media_id);

ALTER TABLE public.lessons
  DROP CONSTRAINT IF EXISTS fk_lessons_video_media,
  ADD CONSTRAINT fk_lessons_video_media
    FOREIGN KEY (video_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;

ALTER TABLE public.lessons
  DROP CONSTRAINT IF EXISTS fk_lessons_audio_media,
  ADD CONSTRAINT fk_lessons_audio_media
    FOREIGN KEY (audio_media_id) REFERENCES public.media_assets (id) ON DELETE SET NULL;

-- 5) Extend media_assets with pending/ready/failed status for two-step verified upload
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ready'
  CHECK (status IN ('pending', 'ready', 'failed'));

CREATE INDEX IF NOT EXISTS idx_media_status ON public.media_assets (status);

-- 6) Permission-based RLS updates & paywall bugfix (no hardcoded role='admin')

-- Tracks: public/student reads published only; courses.read reads all; courses.write writes
DROP POLICY IF EXISTS tracks_public_read ON public.tracks;
DROP POLICY IF EXISTS tracks_admin_all ON public.tracks;
DROP POLICY IF EXISTS tracks_read ON public.tracks;
DROP POLICY IF EXISTS tracks_write ON public.tracks;

CREATE POLICY tracks_read ON public.tracks
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' AND deleted_at IS NULL)
    OR public.auth_has_permission('courses.read')
  );

CREATE POLICY tracks_write ON public.tracks
  FOR ALL TO authenticated
  USING (public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('courses.write'));

-- Courses: tighten deleted_at for teacher read, keep permission matrix
DROP POLICY IF EXISTS courses_public_read ON public.courses;
CREATE POLICY courses_public_read ON public.courses
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' AND deleted_at IS NULL)
    OR (teacher_id = auth.uid() AND deleted_at IS NULL)
    OR public.auth_has_permission('courses.read')
  );

-- Lessons: FIX lessons_paywall_read so enrolled students CANNOT read draft/archived lessons
-- or lessons of unpublished courses; free previews also require published parent course.
DROP POLICY IF EXISTS lessons_paywall_read ON public.lessons;
CREATE POLICY lessons_paywall_read ON public.lessons
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL AND (
      (
        status = 'published'
        AND EXISTS (
          SELECT 1
          FROM public.courses c
          WHERE c.id = course_id
            AND c.status = 'published'
            AND c.deleted_at IS NULL
        )
        AND (
          is_free_preview = true
          OR public.auth_is_enrolled(course_id)
        )
      )
      OR public.auth_teaches_course(course_id)
      OR public.auth_has_permission('courses.read')
    )
  );

-- Lesson resources: align with fixed published lesson + published course paywall
DROP POLICY IF EXISTS lesson_resources_paywall_read ON public.lesson_resources;
CREATE POLICY lesson_resources_paywall_read ON public.lesson_resources
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1
      FROM public.lessons l
      JOIN public.courses c ON c.id = l.course_id
      WHERE l.id = lesson_id
        AND l.deleted_at IS NULL
        AND (
          (
            l.status = 'published'
            AND c.status = 'published'
            AND c.deleted_at IS NULL
            AND (
              l.is_free_preview = true
              OR public.auth_is_enrolled(l.course_id)
            )
          )
          OR public.auth_teaches_course(l.course_id)
          OR public.auth_has_permission('courses.read')
        )
    )
  );

-- Media assets: public-assets readable only when status='ready'; writes strictly require media.write
DROP POLICY IF EXISTS media_assets_read ON public.media_assets;
DROP POLICY IF EXISTS media_assets_write ON public.media_assets;

CREATE POLICY media_assets_read ON public.media_assets
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL AND (
      (bucket = 'public-assets' AND status = 'ready')
      OR public.auth_has_permission('media.write')
      OR public.auth_has_permission('courses.read')
    )
  );

CREATE POLICY media_assets_write ON public.media_assets
  FOR ALL TO authenticated
  USING (public.auth_has_permission('media.write'))
  WITH CHECK (public.auth_has_permission('media.write'));

-- 7) Harden Storage Buckets (size limits + strict MIME types; NO SVG in public-assets)
UPDATE storage.buckets
SET
  public = true,
  file_size_limit = 5242880, -- 5 MB
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
    'image/x-icon',
    'image/vnd.microsoft.icon'
  ]
WHERE id = 'public-assets';

UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 52428800, -- 50 MB (audio + PDF)
  allowed_mime_types = ARRAY[
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/mp4',
    'audio/aac',
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
WHERE id = 'lesson-media';

UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 20971520, -- 20 MB
  allowed_mime_types = ARRAY[
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/mp4',
    'audio/webm',
    'audio/aac'
  ]
WHERE id = 'recitations';

UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 10485760, -- 10 MB
  allowed_mime_types = ARRAY['application/pdf']
WHERE id = 'certificates';

-- Permission-based storage policies for private lesson-media (writes restricted to media.write;
-- reads happen via short-lived server signed URLs after verifying enrollment/preview)
DROP POLICY IF EXISTS storage_lesson_media_write ON storage.objects;
CREATE POLICY storage_lesson_media_write ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'lesson-media' AND public.auth_has_permission('media.write'))
  WITH CHECK (bucket_id = 'lesson-media' AND public.auth_has_permission('media.write'));
