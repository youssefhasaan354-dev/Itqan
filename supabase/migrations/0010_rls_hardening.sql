-- 0010_rls_hardening.sql
-- Hardens profile privilege protection so admins with `users.write` cannot
-- self-escalate or assign `super_admin` without holding `super_admin`.

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_super_admin_role_id uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Nobody (including admin) may alter their own role_id or suspension flag via profile update
  IF NEW.id = auth.uid() AND (
    NEW.role_id IS DISTINCT FROM OLD.role_id
    OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
  ) THEN
    RAISE EXCEPTION 'Users cannot modify their own role or suspension status';
  END IF;

  -- Modifying another user's privileged columns requires users.write
  IF NOT public.auth_has_permission('users.write') THEN
    IF NEW.role_id IS DISTINCT FROM OLD.role_id
      OR NEW.is_teacher IS DISTINCT FROM OLD.is_teacher
      OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
    THEN
      RAISE EXCEPTION 'Unauthorized modification of privileged profile columns';
    END IF;
    RETURN NEW;
  END IF;

  -- Assigning or altering a super_admin profile requires super_admin role
  SELECT id INTO v_super_admin_role_id FROM public.roles WHERE slug = 'super_admin' LIMIT 1;
  IF (
    (NEW.role_id IS DISTINCT FROM OLD.role_id AND (NEW.role_id = v_super_admin_role_id OR OLD.role_id = v_super_admin_role_id))
    OR (OLD.role_id = v_super_admin_role_id AND NEW.is_suspended IS DISTINCT FROM OLD.is_suspended)
  ) AND NOT public.auth_is_role('super_admin') THEN
    RAISE EXCEPTION 'Only super_admin can assign or modify super_admin privileges';
  END IF;

  RETURN NEW;
END;
$$;
