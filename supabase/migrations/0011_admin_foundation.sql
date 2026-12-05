-- 0011_admin_foundation.sql
-- Phase 2a Admin Foundation:
-- 1) site_settings.project_environment for non-production test safety guard
-- 2) public_site_settings_view extended with resolved media storage paths
-- 3) System role immutability trigger (cannot soft-delete, purge, or rename slug of system roles)
-- 4) Tightened audit_log insert policy (no arbitrary client spam by students/anon)

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS project_environment text NOT NULL DEFAULT 'development'
  CHECK (project_environment IN ('development', 'staging', 'production'));

-- Append resolved brand media paths at the end of public_site_settings_view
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
  fv.storage_path AS favicon_path
FROM public.site_settings s
LEFT JOIN public.media_assets ll ON ll.id = s.logo_light_media_id AND ll.deleted_at IS NULL
LEFT JOIN public.media_assets ld ON ld.id = s.logo_dark_media_id AND ld.deleted_at IS NULL
LEFT JOIN public.media_assets fv ON fv.id = s.favicon_media_id AND fv.deleted_at IS NULL
WHERE s.id = 1;

-- Protect system roles from deletion or slug tampering
CREATE OR REPLACE FUNCTION public.protect_system_roles()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system THEN
      RAISE EXCEPTION 'System roles cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.is_system THEN
    IF NEW.deleted_at IS NOT NULL OR NEW.slug IS DISTINCT FROM OLD.slug OR NEW.is_system IS DISTINCT FROM OLD.is_system THEN
      RAISE EXCEPTION 'System role slug, is_system flag, and active state cannot be altered';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_system_roles ON public.roles;
CREATE TRIGGER trg_protect_system_roles
  BEFORE UPDATE OR DELETE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_system_roles();

-- Restrict direct audit_log inserts to privileged roles (server-side writes use service_role)
DROP POLICY IF EXISTS audit_log_insert ON public.audit_log;
CREATE POLICY audit_log_insert ON public.audit_log
  FOR INSERT TO authenticated
  WITH CHECK (
    (actor_id = auth.uid() OR impersonator_id = auth.uid())
    AND (
      public.auth_has_permission('audit.read')
      OR public.auth_has_permission('users.write')
      OR public.auth_has_permission('settings.write')
    )
  );
