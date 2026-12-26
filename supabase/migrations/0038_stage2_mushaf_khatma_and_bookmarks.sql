-- Stage 2: Mushaf reader enhancements — colored bookmarks & owner-scoped khatma plans
ALTER TABLE public.bookmarks
  ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT 'gold';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookmarks_color_check'
  ) THEN
    ALTER TABLE public.bookmarks
      ADD CONSTRAINT bookmarks_color_check
      CHECK (color IN ('gold', 'emerald', 'ruby', 'sapphire', 'amber'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.khatma_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title_ar text NOT NULL,
  target_days integer NOT NULL CHECK (target_days BETWEEN 1 AND 3650),
  start_page integer NOT NULL DEFAULT 1 CHECK (start_page BETWEEN 1 AND 604),
  current_page integer NOT NULL DEFAULT 1 CHECK (current_page BETWEEN 1 AND 604),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_khatma_plans_user_status
  ON public.khatma_plans (user_id, status, updated_at DESC);

ALTER TABLE public.khatma_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS khatma_plans_owner_select ON public.khatma_plans;
CREATE POLICY khatma_plans_owner_select ON public.khatma_plans
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS khatma_plans_owner_insert ON public.khatma_plans;
CREATE POLICY khatma_plans_owner_insert ON public.khatma_plans
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS khatma_plans_owner_update ON public.khatma_plans;
CREATE POLICY khatma_plans_owner_update ON public.khatma_plans
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS khatma_plans_owner_delete ON public.khatma_plans;
CREATE POLICY khatma_plans_owner_delete ON public.khatma_plans
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
