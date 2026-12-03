-- 0003_site_settings_and_cms.sql
-- Singleton site_settings, pages_content, posts, faqs, testimonials

CREATE TABLE IF NOT EXISTS public.site_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_name_ar text NOT NULL DEFAULT 'إتقان',
  platform_name_en text NOT NULL DEFAULT 'Itqan',
  tagline_ar text NOT NULL DEFAULT 'منصة تعليم القرآن الكريم وعلومه',
  logo_light_media_id uuid,
  logo_dark_media_id uuid,
  favicon_media_id uuid,
  color_preset text NOT NULL DEFAULT 'emerald_gold',
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  contact_email text,
  contact_phone text,
  smtp_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  payment_provider public.payment_provider NOT NULL DEFAULT 'paymob',
  payment_config_status jsonb NOT NULL DEFAULT '{"paymob": false, "stripe": false}'::jsonb,
  feature_toggles jsonb NOT NULL DEFAULT '{"google_oauth": false, "stripe_enabled": false, "public_mushaf": true}'::jsonb,
  maintenance_mode boolean NOT NULL DEFAULT false,
  default_locale text NOT NULL DEFAULT 'ar',
  numeral_style public.numeral_style NOT NULL DEFAULT 'arabic_indic',
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed singleton row
INSERT INTO public.site_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Public-safe projection view (excludes smtp_config & sensitive fields)
CREATE OR REPLACE VIEW public.public_site_settings_view AS
SELECT
  platform_name_ar,
  platform_name_en,
  tagline_ar,
  logo_light_media_id,
  logo_dark_media_id,
  favicon_media_id,
  color_preset,
  social_links,
  contact_email,
  contact_phone,
  feature_toggles,
  maintenance_mode,
  default_locale,
  numeral_style
FROM public.site_settings
WHERE id = 1;

CREATE TABLE IF NOT EXISTS public.pages_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_key text NOT NULL,
  section_key text NOT NULL,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  seo_title_ar text,
  seo_description_ar text,
  og_image_media_id uuid,
  status public.content_status NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (page_key, section_key)
);

CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  excerpt_ar text,
  body_html text NOT NULL DEFAULT '',
  ayah_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  cover_media_id uuid,
  author_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  tags text[] NOT NULL DEFAULT '{}',
  seo_title_ar text,
  seo_description_ar text,
  status public.content_status NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_posts_status_pub ON public.posts (status, published_at);

CREATE TABLE IF NOT EXISTS public.faqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_ar text NOT NULL,
  answer_ar text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  sort_order integer NOT NULL DEFAULT 0,
  status public.content_status NOT NULL DEFAULT 'published',
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_faqs_sort ON public.faqs (sort_order);

CREATE TABLE IF NOT EXISTS public.testimonials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_name_ar text NOT NULL,
  author_role_ar text,
  quote_ar text NOT NULL,
  rating smallint NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
  avatar_media_id uuid,
  course_id uuid,
  sort_order integer NOT NULL DEFAULT 0,
  status public.content_status NOT NULL DEFAULT 'published',
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
