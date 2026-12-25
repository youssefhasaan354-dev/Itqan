-- 0034_bookings_rpc_and_lockdown.sql
-- Prompt 3.0 Phase 1 Fix A:
-- 1) Remove direct student INSERT / UPDATE / DELETE access on public.bookings
-- 2) Keep teacher / sessions.write admin write access on public.bookings
-- 3) Add row-locking SECURITY DEFINER RPCs:
--      - public.book_live_session(p_session_id uuid)
--      - public.cancel_live_session_booking(p_session_id uuid)
--    checking auth, suspension/deletion, feature flag, session status/time, enrollment, and capacity.

DROP POLICY IF EXISTS bookings_student_insert ON public.bookings;
DROP POLICY IF EXISTS bookings_student_update ON public.bookings;
DROP POLICY IF EXISTS bookings_teacher_admin_write ON public.bookings;

CREATE POLICY bookings_teacher_admin_write ON public.bookings
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.live_sessions ls
      WHERE ls.id = session_id
        AND ls.teacher_id = auth.uid()
    )
    OR public.auth_has_permission('sessions.write')
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.live_sessions ls
      WHERE ls.id = session_id
        AND ls.teacher_id = auth.uid()
    )
    OR public.auth_has_permission('sessions.write')
  );

CREATE OR REPLACE FUNCTION public.book_live_session(p_session_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sess public.live_sessions%ROWTYPE;
  v_existing_id uuid;
  v_existing_status public.booking_status;
  v_confirmed_count integer;
  v_live_enabled boolean := false;
  v_booking_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.deleted_at IS NULL
      AND p.is_suspended = false
  ) THEN
    RAISE EXCEPTION 'Account is suspended or deleted' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE((s.visibility_registry->>'live_sessions_enabled')::boolean, false)
  INTO v_live_enabled
  FROM public.site_settings s
  WHERE s.id = 1;

  IF NOT COALESCE(v_live_enabled, false) THEN
    RAISE EXCEPTION 'Live sessions are currently disabled' USING ERRCODE = '42501';
  END IF;

  -- Lock parent session row to serialize concurrent capacity checks cleanly
  SELECT *
  INTO v_sess
  FROM public.live_sessions ls
  WHERE ls.id = p_session_id
    AND ls.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Live session not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_sess.status NOT IN ('scheduled', 'live') THEN
    RAISE EXCEPTION 'Session is not open for booking' USING ERRCODE = 'P0001';
  END IF;

  IF v_sess.ends_at <= now() THEN
    RAISE EXCEPTION 'Session has already ended' USING ERRCODE = 'P0001';
  END IF;

  IF v_sess.course_id IS NOT NULL
     AND v_sess.teacher_id <> v_uid
     AND NOT public.auth_has_permission('sessions.write')
     AND NOT public.auth_is_enrolled(v_sess.course_id) THEN
    RAISE EXCEPTION 'Not enrolled in required course' USING ERRCODE = '42501';
  END IF;

  SELECT b.id, b.status
  INTO v_existing_id, v_existing_status
  FROM public.bookings b
  WHERE b.session_id = p_session_id
    AND b.user_id = v_uid
  FOR UPDATE;

  IF FOUND AND v_existing_status = 'confirmed' THEN
    RETURN v_existing_id;
  END IF;

  IF v_sess.max_capacity IS NOT NULL THEN
    SELECT COUNT(*)::integer
    INTO v_confirmed_count
    FROM public.bookings b
    WHERE b.session_id = p_session_id
      AND b.status = 'confirmed';

    IF v_confirmed_count >= v_sess.max_capacity THEN
      RAISE EXCEPTION 'Session capacity reached' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.bookings (session_id, user_id, status)
  VALUES (p_session_id, v_uid, 'confirmed')
  ON CONFLICT (session_id, user_id)
  DO UPDATE SET
    status = 'confirmed',
    updated_at = now()
  RETURNING id INTO v_booking_id;

  RETURN v_booking_id;
END;
$$;

REVOKE ALL ON FUNCTION public.book_live_session(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_live_session(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_live_session_booking(p_session_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sess public.live_sessions%ROWTYPE;
  v_booking_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.deleted_at IS NULL
      AND p.is_suspended = false
  ) THEN
    RAISE EXCEPTION 'Account is suspended or deleted' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_sess
  FROM public.live_sessions ls
  WHERE ls.id = p_session_id
    AND ls.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Live session not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_sess.status IN ('completed', 'cancelled') OR v_sess.ends_at <= now() THEN
    RAISE EXCEPTION 'Cannot cancel an ended or inactive session' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.bookings b
  SET
    status = 'cancelled',
    updated_at = now()
  WHERE b.session_id = p_session_id
    AND b.user_id = v_uid
    AND b.status = 'confirmed'
  RETURNING b.id INTO v_booking_id;

  IF v_booking_id IS NULL THEN
    RAISE EXCEPTION 'No active booking found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_booking_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_live_session_booking(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_live_session_booking(uuid) TO authenticated;
