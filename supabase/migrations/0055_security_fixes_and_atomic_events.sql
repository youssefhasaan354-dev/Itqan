-- 0055_security_fixes_and_atomic_events.sql
-- Additive security hardening & schema support following code review of main 0cd9e83:
-- 1) Tighten student_memorisation_plans RLS to require active teacher-student assignment
--    (public.auth_is_teacher_of_student) or courses.write permission (blocks arbitrary
--    authenticated users from creating/editing/reading plans for unrelated students).
-- 2) Separate Paymob order id (`payments.provider_order_id`) from transaction id
--    (`payments.provider_payment_id`) so webhooks match strictly by the HMAC-signed order.id.
-- 3) Add atomic `register_for_event_atomic` RPC (FOR UPDATE lock on events row) so
--    concurrent registrations cannot exceed event capacity.
-- 4) Add soft-delete columns (`deleted_at`) for admin delete/restore workflows on
--    student_memorisation_plans, placement_results, and competition_results.

-- ============================================================
-- 1) Tighten memorisation plans RLS (0047 fix)
-- ============================================================
ALTER TABLE public.student_memorisation_plans
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE public.placement_results
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE public.competition_results
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

DROP POLICY IF EXISTS memorisation_plans_read ON public.student_memorisation_plans;
CREATE POLICY memorisation_plans_read ON public.student_memorisation_plans
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      student_id = auth.uid()
      OR public.auth_is_approved_parent_of(student_id)
      OR public.auth_has_permission('courses.write')
      OR public.auth_is_teacher_of_student(auth.uid(), student_id)
    )
  );

-- Allow admins with courses.write to also inspect soft-deleted rows for restore UI
DROP POLICY IF EXISTS memorisation_plans_admin_read_all ON public.student_memorisation_plans;
CREATE POLICY memorisation_plans_admin_read_all ON public.student_memorisation_plans
  FOR SELECT TO authenticated
  USING (public.auth_has_permission('courses.write'));

DROP POLICY IF EXISTS memorisation_plans_teacher_admin_write ON public.student_memorisation_plans;
CREATE POLICY memorisation_plans_teacher_admin_write ON public.student_memorisation_plans
  FOR ALL TO authenticated
  USING (
    public.auth_has_permission('courses.write')
    OR (
      teacher_id = auth.uid()
      AND public.auth_is_teacher_of_student(auth.uid(), student_id)
    )
  )
  WITH CHECK (
    public.auth_has_permission('courses.write')
    OR (
      teacher_id = auth.uid()
      AND public.auth_is_teacher_of_student(auth.uid(), student_id)
    )
  );

-- Keep soft-deleted rows hidden from non-admins on placement_results & competition_results
DROP POLICY IF EXISTS placement_results_read ON public.placement_results;
CREATE POLICY placement_results_read ON public.placement_results
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND (user_id = auth.uid() OR public.auth_is_approved_parent_of(user_id)))
    OR public.auth_has_permission('users.manage')
    OR public.auth_has_permission('courses.write')
  );

DROP POLICY IF EXISTS competition_results_private_read ON public.competition_results;
CREATE POLICY competition_results_private_read ON public.competition_results
  FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL AND (user_id = auth.uid() OR public.auth_is_approved_parent_of(user_id)))
    OR public.auth_has_permission('courses.write')
    OR public.auth_has_permission('users.manage')
  );

-- ============================================================
-- 2) Separate provider_order_id from provider_payment_id (Paymob)
-- ============================================================
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS provider_order_id text;

CREATE INDEX IF NOT EXISTS idx_payments_provider_order_id
  ON public.payments (provider, provider_order_id)
  WHERE provider_order_id IS NOT NULL;

COMMENT ON COLUMN public.payments.provider_order_id IS
  'External gateway order ID stored at checkout (e.g. Paymob order.id, HMAC-signed in webhooks). Separate from provider_payment_id (transaction ID).';

-- ============================================================
-- 3) Atomic event registration RPC (prevents capacity race)
-- ============================================================
CREATE OR REPLACE FUNCTION public.register_for_event_atomic(
  p_event_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_existing_status text;
  v_registered_count integer;
BEGIN
  IF p_event_id IS NULL OR p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'بيانات التسجيل غير صالحة.');
  END IF;

  -- Exclusive row lock serializes concurrent registrations for this event
  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = p_event_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR v_event.status <> 'published' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'الفعالية غير متاحة للتسجيل.');
  END IF;

  IF v_event.ends_at IS NOT NULL AND v_event.ends_at < now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'انتهت هذه الفعالية بالفعل.');
  END IF;

  SELECT status
  INTO v_existing_status
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND user_id = p_user_id;

  -- Idempotent: already registered users succeed without double-counting
  IF v_existing_status = 'registered' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyRegistered', true,
      'message', 'أنت مسجل بالفعل في هذه الفعالية.'
    );
  END IF;

  SELECT count(*)::integer
  INTO v_registered_count
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND status = 'registered';

  IF v_registered_count >= v_event.capacity THEN
    RETURN jsonb_build_object('ok', false, 'error', 'اكتملت السعة المحددة لهذه الفعالية.');
  END IF;

  INSERT INTO public.event_registrations (event_id, user_id, status)
  VALUES (p_event_id, p_user_id, 'registered')
  ON CONFLICT (event_id, user_id)
  DO UPDATE SET status = 'registered';

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyRegistered', false,
    'registeredCount', v_registered_count + 1,
    'capacity', v_event.capacity,
    'message', 'تم تسجيلك في الفعالية بنجاح.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_for_event_atomic(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_for_event_atomic(uuid, uuid)
  TO service_role;
