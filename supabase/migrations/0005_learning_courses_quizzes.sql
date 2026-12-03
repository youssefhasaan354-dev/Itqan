-- 0005_learning_courses_quizzes.sql
-- Tracks, courses, modules, lessons, resources, quizzes, enrollments, progress, bookmarks, notes

CREATE TABLE IF NOT EXISTS public.tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  subtitle_ar text,
  description_ar text,
  icon_name text NOT NULL DEFAULT 'BookOpen',
  accent_token text NOT NULL DEFAULT 'emerald',
  sort_order integer NOT NULL DEFAULT 0,
  status public.content_status NOT NULL DEFAULT 'published',
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_tracks_sort ON public.tracks (sort_order);

CREATE TABLE IF NOT EXISTS public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.tracks (id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  subtitle_ar text,
  description_html text NOT NULL DEFAULT '',
  level public.course_level NOT NULL DEFAULT 'all',
  price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency text NOT NULL DEFAULT 'EGP',
  is_free boolean NOT NULL DEFAULT false,
  thumbnail_media_id uuid,
  promo_video_media_id uuid,
  estimated_hours numeric(5,1) NOT NULL DEFAULT 0,
  status public.content_status NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  is_featured boolean NOT NULL DEFAULT false,
  is_demo boolean NOT NULL DEFAULT false,
  seo_title_ar text,
  seo_description_ar text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_courses_track ON public.courses (track_id);
CREATE INDEX IF NOT EXISTS idx_courses_teacher ON public.courses (teacher_id);

CREATE TABLE IF NOT EXISTS public.modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  title_ar text NOT NULL,
  description_ar text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_modules_course_sort ON public.modules (course_id, sort_order);

CREATE TABLE IF NOT EXISTS public.lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.modules (id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  title_ar text NOT NULL,
  lesson_type public.lesson_type NOT NULL DEFAULT 'video',
  content_html text NOT NULL DEFAULT '',
  ayah_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  video_media_id uuid,
  external_video_url text,
  audio_media_id uuid,
  duration_seconds integer NOT NULL DEFAULT 0,
  is_free_preview boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  status public.content_status NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_lessons_module_sort ON public.lessons (module_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_lessons_course ON public.lessons (course_id);

CREATE TABLE IF NOT EXISTS public.lesson_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.lessons (id) ON DELETE CASCADE,
  title_ar text NOT NULL,
  media_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_resources_lesson ON public.lesson_resources (lesson_id);

CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  lesson_id uuid REFERENCES public.lessons (id) ON DELETE SET NULL,
  title_ar text NOT NULL,
  description_ar text,
  pass_percentage smallint NOT NULL DEFAULT 70 CHECK (pass_percentage BETWEEN 1 AND 100),
  max_attempts smallint,
  time_limit_minutes integer,
  shuffle_questions boolean NOT NULL DEFAULT false,
  status public.content_status NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_quizzes_course ON public.quizzes (course_id);

CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes (id) ON DELETE CASCADE,
  question_type public.question_type NOT NULL DEFAULT 'mcq',
  prompt_ar text NOT NULL,
  ayah_ref jsonb,
  audio_media_id uuid,
  explanation_ar text,
  points smallint NOT NULL DEFAULT 1,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_questions_quiz ON public.questions (quiz_id, sort_order);

CREATE TABLE IF NOT EXISTS public.options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.questions (id) ON DELETE CASCADE,
  label_ar text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  correct_order smallint,
  blank_answer text,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_options_question ON public.options (question_id, sort_order);

CREATE TABLE IF NOT EXISTS public.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  score_percentage numeric(5,2) NOT NULL DEFAULT 0,
  passed boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_attempts_user_quiz ON public.attempts (user_id, quiz_id);

CREATE TABLE IF NOT EXISTS public.enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  order_id uuid,
  source public.enrollment_source NOT NULL DEFAULT 'purchase',
  status public.enrollment_status NOT NULL DEFAULT 'active',
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (user_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_user ON public.enrollments (user_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON public.enrollments (course_id);

CREATE TABLE IF NOT EXISTS public.progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses (id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.lessons (id) ON DELETE CASCADE,
  watched_seconds integer NOT NULL DEFAULT 0,
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS idx_progress_user_course ON public.progress (user_id, course_id);

CREATE TABLE IF NOT EXISTS public.bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  target_type public.bookmark_target NOT NULL,
  lesson_id uuid REFERENCES public.lessons (id) ON DELETE CASCADE,
  course_id uuid REFERENCES public.courses (id) ON DELETE CASCADE,
  surah_number smallint REFERENCES public.surahs (number) ON DELETE RESTRICT,
  ayah_number smallint,
  mushaf_page smallint,
  label_ar text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON public.bookmarks (user_id);

CREATE TABLE IF NOT EXISTS public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  lesson_id uuid REFERENCES public.lessons (id) ON DELETE CASCADE,
  ayah_id integer REFERENCES public.ayahs (id) ON DELETE RESTRICT,
  body_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_notes_user ON public.notes (user_id);
