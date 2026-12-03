-- 0006_hifz_live_certificates.sql
-- Hifz assignments, audio recitation submissions, live sessions, bookings, certificates

CREATE TABLE IF NOT EXISTS public.hifz_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  course_id uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  assignment_type public.hifz_type NOT NULL DEFAULT 'hifz',
  from_surah smallint NOT NULL REFERENCES public.surahs (number) ON DELETE RESTRICT,
  from_ayah smallint NOT NULL,
  to_surah smallint NOT NULL REFERENCES public.surahs (number) ON DELETE RESTRICT,
  to_ayah smallint NOT NULL,
  due_date date,
  next_review_date date,
  status public.hifz_status NOT NULL DEFAULT 'assigned',
  teacher_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_hifz_student ON public.hifz_assignments (student_id);
CREATE INDEX IF NOT EXISTS idx_hifz_teacher ON public.hifz_assignments (teacher_id);

CREATE TABLE IF NOT EXISTS public.recitation_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid REFERENCES public.hifz_assignments (id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  surah_number smallint NOT NULL REFERENCES public.surahs (number) ON DELETE RESTRICT,
  from_ayah smallint NOT NULL,
  to_ayah smallint NOT NULL,
  audio_media_id uuid NOT NULL,
  student_notes text,
  teacher_feedback text,
  rating smallint CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  status public.recitation_status NOT NULL DEFAULT 'pending',
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_recit_student ON public.recitation_submissions (student_id);
CREATE INDEX IF NOT EXISTS idx_recit_teacher_status ON public.recitation_submissions (teacher_id, status);

CREATE TABLE IF NOT EXISTS public.live_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  teacher_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  title_ar text NOT NULL,
  description_ar text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  max_capacity integer,
  meeting_provider text NOT NULL DEFAULT 'external_link',
  meeting_url_encrypted text,
  recording_media_id uuid,
  is_public_preview boolean NOT NULL DEFAULT false,
  status public.session_status NOT NULL DEFAULT 'scheduled',
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_sessions_starts ON public.live_sessions (starts_at);
CREATE INDEX IF NOT EXISTS idx_sessions_teacher ON public.live_sessions (teacher_id);

-- Public-safe schedule view (never exposes meeting_url_encrypted)
CREATE OR REPLACE VIEW public.public_live_sessions_view AS
SELECT
  id,
  course_id,
  teacher_id,
  title_ar,
  description_ar,
  starts_at,
  ends_at,
  max_capacity,
  is_public_preview,
  status,
  is_demo
FROM public.live_sessions
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.live_sessions (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status public.booking_status NOT NULL DEFAULT 'confirmed',
  reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON public.bookings (user_id);

CREATE TABLE IF NOT EXISTS public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses (id) ON DELETE RESTRICT,
  student_name_snapshot text NOT NULL,
  course_title_snapshot text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  pdf_media_id uuid,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_cert_code ON public.certificates (verification_code);
