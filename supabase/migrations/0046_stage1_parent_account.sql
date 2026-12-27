-- Stage 1: Parent read-only portal & revocable linking (additive)
-- Linking strictly via admin approval OR single-use invite code (never self-claim).

CREATE TABLE IF NOT EXISTS public.parent_child_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'revoked')),
  approved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  approved_at timestamptz,
  revoked_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  revoked_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_id <> child_id),
  UNIQUE (parent_id, child_id)
);

CREATE TABLE IF NOT EXISTS public.parent_invite_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  used_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  used_at timestamptz,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS parent_child_links_parent_idx
  ON public.parent_child_links (parent_id, status);
CREATE INDEX IF NOT EXISTS parent_child_links_child_idx
  ON public.parent_child_links (child_id, status);

CREATE OR REPLACE FUNCTION public.auth_is_approved_parent_of(p_child_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.parent_child_links l
    WHERE l.parent_id = auth.uid()
      AND l.child_id = p_child_id
      AND l.status = 'approved'
      AND l.revoked_at IS NULL
  );
$$;

ALTER TABLE public.parent_child_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS parent_child_links_read ON public.parent_child_links;
CREATE POLICY parent_child_links_read ON public.parent_child_links
  FOR SELECT TO authenticated
  USING (
    parent_id = auth.uid()
    OR child_id = auth.uid()
    OR public.auth_has_permission('users.manage')
  );

-- Admin only writes; NO parent self-claim INSERT/UPDATE policies
DROP POLICY IF EXISTS parent_child_links_admin_write ON public.parent_child_links;
CREATE POLICY parent_child_links_admin_write ON public.parent_child_links
  FOR ALL TO authenticated
  USING (public.auth_has_permission('users.manage'))
  WITH CHECK (public.auth_has_permission('users.manage'));

ALTER TABLE public.parent_invite_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS parent_invite_codes_admin_all ON public.parent_invite_codes;
CREATE POLICY parent_invite_codes_admin_all ON public.parent_invite_codes
  FOR ALL TO authenticated
  USING (public.auth_has_permission('users.manage'))
  WITH CHECK (public.auth_has_permission('users.manage'));

-- Extend read-only SELECT access strictly for approved linked parents
DROP POLICY IF EXISTS halaqa_attendance_parent_read ON public.halaqa_attendance;
CREATE POLICY halaqa_attendance_parent_read ON public.halaqa_attendance
  FOR SELECT TO authenticated
  USING (public.auth_is_approved_parent_of(user_id));

DROP POLICY IF EXISTS assignment_submissions_parent_read ON public.assignment_submissions;
CREATE POLICY assignment_submissions_parent_read ON public.assignment_submissions
  FOR SELECT TO authenticated
  USING (public.auth_is_approved_parent_of(user_id));

DROP POLICY IF EXISTS hifz_assignments_parent_read ON public.hifz_assignments;
CREATE POLICY hifz_assignments_parent_read ON public.hifz_assignments
  FOR SELECT TO authenticated
  USING (public.auth_is_approved_parent_of(student_id));

DROP POLICY IF EXISTS orders_parent_read ON public.orders;
CREATE POLICY orders_parent_read ON public.orders
  FOR SELECT TO authenticated
  USING (public.auth_is_approved_parent_of(user_id));
