-- 0033_phase1_account_deletion_and_private_avatars.sql
-- Prompt 3.0 Phase 1:
-- 1) Child-safe private `user-avatars` bucket (NO public access, server-only upload after EXIF strip, signed URLs only)
-- 2) Allow users to read their own `user-avatars` row in media_assets
-- 3) `account_deletion_requests` table with RLS (one open request per user, self-insert/cancel, admin review)

-- ============================================================================
-- 1. Private `user-avatars` Bucket (Strict Child-Safe Access)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-avatars',
  'user-avatars',
  false,
  2097152, -- 2 MB
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];

-- Only owner or users.read admin can SELECT objects; direct client INSERT/UPDATE/DELETE is NOT granted
-- so every avatar upload must flow through the server endpoint (magic-byte check + EXIF/metadata strip).
DROP POLICY IF EXISTS storage_user_avatars_read ON storage.objects;
CREATE POLICY storage_user_avatars_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.auth_has_permission('users.read')
    )
  );

DROP POLICY IF EXISTS media_assets_read ON public.media_assets;
CREATE POLICY media_assets_read ON public.media_assets
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL AND (
      (bucket = 'public-assets' AND status = 'ready')
      OR (bucket = 'user-avatars' AND uploaded_by = auth.uid() AND status = 'ready')
      OR public.auth_has_permission('media.write')
      OR public.auth_has_permission('courses.read')
      OR public.auth_has_permission('users.read')
    )
  );

-- ============================================================================
-- 2. Account Deletion Requests & RLS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  reason text NOT NULL DEFAULT '',
  retention_acknowledged boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_account_deletion_one_pending
  ON public.account_deletion_requests (user_id)
  WHERE status = 'pending';

DROP TRIGGER IF EXISTS trg_account_deletion_requests_updated_at ON public.account_deletion_requests;
CREATE TRIGGER trg_account_deletion_requests_updated_at
  BEFORE UPDATE ON public.account_deletion_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_deletion_read ON public.account_deletion_requests;
CREATE POLICY account_deletion_read ON public.account_deletion_requests
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_has_permission('users.read')
  );

DROP POLICY IF EXISTS account_deletion_insert_self ON public.account_deletion_requests;
CREATE POLICY account_deletion_insert_self ON public.account_deletion_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'pending'
    AND retention_acknowledged = true
  );

DROP POLICY IF EXISTS account_deletion_update ON public.account_deletion_requests;
CREATE POLICY account_deletion_update ON public.account_deletion_requests
  FOR UPDATE TO authenticated
  USING (
    (user_id = auth.uid() AND status = 'pending')
    OR public.auth_has_permission('users.write')
  )
  WITH CHECK (
    (user_id = auth.uid() AND status = 'cancelled')
    OR public.auth_has_permission('users.write')
  );
