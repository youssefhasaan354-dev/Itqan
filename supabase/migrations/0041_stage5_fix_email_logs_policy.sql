-- Fix email_logs admin read RLS policy to use existing permission keys
-- (`communication.write` / `audit.read` instead of nonexistent `communication.read`).

DROP POLICY IF EXISTS email_logs_admin_read ON public.email_logs;
CREATE POLICY email_logs_admin_read ON public.email_logs
  FOR SELECT TO authenticated
  USING (
    public.auth_has_permission('communication.write')
    OR public.auth_has_permission('audit.read')
  );
