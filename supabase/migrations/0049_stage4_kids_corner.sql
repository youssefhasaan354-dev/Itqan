-- Stage 4: Kids Corner — admin-curated external links ONLY (no child accounts, no comments, no ads)

CREATE TABLE IF NOT EXISTS public.kids_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_ar text NOT NULL,
  category text NOT NULL DEFAULT 'stories' CHECK (category IN ('stories', 'alphabet', 'recitation', 'games', 'videos')),
  age_group text NOT NULL DEFAULT '4-10',
  description_ar text,
  external_url text NOT NULL,
  provider text,
  source_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

ALTER TABLE public.kids_resources ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS kids_resources_public_read ON public.kids_resources;
CREATE POLICY kids_resources_public_read ON public.kids_resources
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL AND (status = 'published' OR public.auth_has_permission('courses.write')));
DROP POLICY IF EXISTS kids_resources_admin_write ON public.kids_resources;
CREATE POLICY kids_resources_admin_write ON public.kids_resources
  FOR ALL TO authenticated
  USING (public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('courses.write'));
