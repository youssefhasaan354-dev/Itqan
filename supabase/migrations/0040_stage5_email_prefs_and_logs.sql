-- Stage 5: Email preferences, unguessable unsubscribe tokens & fail-safe email logs

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_opt_in_reminders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS email_unsubscribe_token text;

UPDATE public.profiles
SET email_unsubscribe_token = encode(extensions.gen_random_bytes(24), 'hex')
WHERE email_unsubscribe_token IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN email_unsubscribe_token SET DEFAULT encode(extensions.gen_random_bytes(24), 'hex'),
  ALTER COLUMN email_unsubscribe_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_unsubscribe_token
  ON public.profiles (email_unsubscribe_token);

CREATE TABLE IF NOT EXISTS public.email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_email text NOT NULL,
  template_key text NOT NULL,
  subject_ar text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent', 'skipped', 'failed')),
  error_message text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_logs_created_at
  ON public.email_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_logs_user
  ON public.email_logs (user_id, created_at DESC);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_logs_admin_read ON public.email_logs;
CREATE POLICY email_logs_admin_read ON public.email_logs
  FOR SELECT TO authenticated
  USING (public.auth_has_permission('communication.read'));

DROP POLICY IF EXISTS email_logs_user_read_own ON public.email_logs;
CREATE POLICY email_logs_user_read_own ON public.email_logs
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
