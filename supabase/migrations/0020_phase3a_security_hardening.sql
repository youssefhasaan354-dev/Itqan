-- 0020_phase3a_security_hardening.sql
-- Phase 3a Security Follow-ups:
-- 1) Partial unique index enforcing at most ONE open order per (user_id, course_id).
-- 2) Atomic SECURITY DEFINER RPC (with FOR UPDATE row locks) for order state transitions,
--    manual receipt approval/rejection, coupon usage increment, and single-grant enrollment.

-- Clean up any hypothetical stale duplicate open orders if they ever existed in dev before indexing
WITH ranked_open AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY user_id, course_id
      ORDER BY created_at DESC, id DESC
    ) AS rn
  FROM public.orders
  WHERE deleted_at IS NULL
    AND course_id IS NOT NULL
    AND status IN ('created', 'pending', 'pending_review')
)
UPDATE public.orders o
SET status = 'cancelled'
FROM ranked_open r
WHERE o.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_one_open_per_user_course
  ON public.orders (user_id, course_id)
  WHERE deleted_at IS NULL
    AND course_id IS NOT NULL
    AND status IN ('created', 'pending', 'pending_review');

CREATE OR REPLACE FUNCTION public.apply_order_transition_atomic(
  p_order_id uuid,
  p_target_order_status public.order_status,
  p_target_payment_status public.payment_status DEFAULT NULL,
  p_refunded_cents integer DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_actor_id uuid DEFAULT NULL,
  p_provider_payment_id text DEFAULT NULL,
  p_raw_webhook_payload jsonb DEFAULT NULL,
  p_receipt_id uuid DEFAULT NULL,
  p_receipt_review_status text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_receipt public.manual_payment_receipts%ROWTYPE;
  v_course record;
  v_from_status public.order_status;
  v_next_refunded_cents integer;
  v_is_refund_target boolean;
  v_allowed boolean := false;
  v_enrollment_granted boolean := false;
  v_now timestamptz := now();
  v_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_after jsonb;
BEGIN
  -- Acquire row-level exclusive lock on the target order so concurrent approvals/webhooks serialize cleanly
  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', false,
      'error', 'الطلب غير موجود.'
    );
  END IF;

  -- Optional receipt lock (prevents double approval of the same manual receipt)
  IF p_receipt_id IS NOT NULL THEN
    SELECT *
    INTO v_receipt
    FROM public.manual_payment_receipts
    WHERE id = p_receipt_id
      AND order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'conflict', false,
        'error', 'الإيصال غير موجود أو لا ينتمي لهذا الطلب.'
      );
    END IF;

    IF v_receipt.upload_status <> 'ready' THEN
      RETURN jsonb_build_object(
        'ok', false,
        'conflict', true,
        'error', 'ملف الإيصال غير مكتمل الرفع.'
      );
    END IF;

    IF v_receipt.review_status <> 'pending_review' THEN
      RETURN jsonb_build_object(
        'ok', false,
        'conflict', true,
        'error', 'تمت مراجعة هذا الإيصال مسبقاً ولا يمكن تغييره مرة أخرى.'
      );
    END IF;
  END IF;

  v_from_status := v_order.status;

  -- Enforce explicit order state machine transitions
  IF v_from_status = 'created' AND p_target_order_status IN ('pending', 'pending_review', 'paid', 'failed', 'cancelled') THEN
    v_allowed := true;
  ELSIF v_from_status = 'pending' AND p_target_order_status IN ('pending_review', 'paid', 'failed', 'cancelled') THEN
    v_allowed := true;
  ELSIF v_from_status = 'pending_review' AND p_target_order_status IN ('paid', 'failed', 'cancelled') THEN
    v_allowed := true;
  ELSIF v_from_status = 'paid' AND p_target_order_status IN ('partially_refunded', 'refunded') THEN
    v_allowed := true;
  ELSIF v_from_status = 'partially_refunded' AND p_target_order_status = 'refunded' THEN
    v_allowed := true;
  ELSIF v_from_status = 'failed' AND p_target_order_status IN ('pending', 'pending_review', 'paid', 'cancelled') THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'error', format('الانتقال من "%s" إلى "%s" غير مسموح به.', v_from_status::text, p_target_order_status::text)
    );
  END IF;

  -- Course validity check before granting paid enrollment (must be published and not deleted)
  IF p_target_order_status = 'paid' AND v_order.course_id IS NOT NULL THEN
    SELECT id, status, deleted_at
    INTO v_course
    FROM public.courses
    WHERE id = v_order.course_id;

    IF NOT FOUND OR v_course.deleted_at IS NOT NULL OR v_course.status <> 'published' THEN
      RETURN jsonb_build_object(
        'ok', false,
        'conflict', true,
        'error', 'لا يمكن تفعيل الاشتراك لدورة غير منشورة أو محذوفة.'
      );
    END IF;
  END IF;

  IF p_refunded_cents IS NOT NULL THEN
    v_next_refunded_cents := LEAST(v_order.total_cents, GREATEST(v_order.refunded_cents, p_refunded_cents));
  ELSIF p_target_order_status = 'refunded' THEN
    v_next_refunded_cents := v_order.total_cents;
  ELSE
    v_next_refunded_cents := v_order.refunded_cents;
  END IF;

  v_is_refund_target := p_target_order_status IN ('refunded', 'partially_refunded');

  UPDATE public.orders
  SET
    status = p_target_order_status,
    refunded_cents = v_next_refunded_cents,
    refund_reason = CASE WHEN v_is_refund_target THEN COALESCE(v_reason, refund_reason) ELSE refund_reason END,
    refunded_at = CASE WHEN p_target_order_status = 'refunded' THEN COALESCE(refunded_at, v_now) ELSE refunded_at END,
    reviewed_by = CASE WHEN p_receipt_review_status IS NOT NULL AND p_actor_id IS NOT NULL THEN p_actor_id ELSE reviewed_by END,
    reviewed_at = CASE WHEN p_receipt_review_status IS NOT NULL THEN v_now ELSE reviewed_at END,
    review_note = CASE WHEN p_receipt_review_status IS NOT NULL THEN v_reason ELSE review_note END
  WHERE id = v_order.id;

  IF p_target_payment_status IS NOT NULL OR p_raw_webhook_payload IS NOT NULL OR p_provider_payment_id IS NOT NULL THEN
    UPDATE public.payments
    SET
      status = COALESCE(p_target_payment_status, status),
      refunded_cents = CASE WHEN v_next_refunded_cents <> v_order.refunded_cents THEN v_next_refunded_cents ELSE refunded_cents END,
      refunded_at = CASE WHEN p_target_payment_status = 'refunded' THEN COALESCE(refunded_at, v_now) ELSE refunded_at END,
      provider_payment_id = COALESCE(NULLIF(btrim(COALESCE(p_provider_payment_id, '')), ''), provider_payment_id),
      raw_webhook_payload = COALESCE(p_raw_webhook_payload, raw_webhook_payload)
    WHERE order_id = v_order.id;
  END IF;

  IF p_receipt_id IS NOT NULL AND p_receipt_review_status IN ('approved', 'rejected') THEN
    UPDATE public.manual_payment_receipts
    SET
      review_status = p_receipt_review_status,
      review_reason = v_reason,
      reviewed_by = p_actor_id,
      reviewed_at = v_now
    WHERE id = p_receipt_id
      AND review_status = 'pending_review';
  END IF;

  IF p_target_order_status = 'paid' AND v_order.course_id IS NOT NULL THEN
    INSERT INTO public.enrollments (user_id, course_id, order_id, source, status, deleted_at)
    VALUES (v_order.user_id, v_order.course_id, v_order.id, 'purchase', 'active', NULL)
    ON CONFLICT (user_id, course_id)
    DO UPDATE SET
      order_id = EXCLUDED.order_id,
      source = 'purchase',
      status = 'active',
      deleted_at = NULL;

    v_enrollment_granted := true;

    IF v_order.coupon_id IS NOT NULL AND v_from_status <> 'paid' THEN
      UPDATE public.coupons
      SET used_count = used_count + 1
      WHERE id = v_order.coupon_id;
    END IF;

    INSERT INTO public.notifications (user_id, title_ar, body_ar, action_url, category)
    VALUES (
      v_order.user_id,
      'تم تأكيد طلبك وتفعيل الاشتراك',
      format('تم تأكيد الطلب رقم %s وتفعيل وصولك للدورة بنجاح.', v_order.order_number),
      '/orders',
      'commerce'
    );
  ELSIF p_target_order_status = 'refunded' AND v_order.course_id IS NOT NULL THEN
    UPDATE public.enrollments
    SET status = 'revoked'
    WHERE order_id = v_order.id
      AND source = 'purchase';
  ELSIF p_target_order_status = 'failed' THEN
    INSERT INTO public.notifications (user_id, title_ar, body_ar, action_url, category)
    VALUES (
      v_order.user_id,
      'تعذر اعتماد الطلب',
      CASE
        WHEN v_reason IS NOT NULL THEN format('تعذر إتمام الطلب رقم %s: %s', v_order.order_number, v_reason)
        ELSE format('تعذر إتمام الدفع للطلب رقم %s. يمكنك إعادة المحاولة من صفحة طلباتي.', v_order.order_number)
      END,
      '/orders',
      'commerce'
    );
  END IF;

  v_after := jsonb_build_object(
    'status', p_target_order_status::text,
    'refunded_cents', v_next_refunded_cents,
    'enrollment_granted', v_enrollment_granted
  );

  RETURN jsonb_build_object(
    'ok', true,
    'fromStatus', v_from_status::text,
    'toStatus', p_target_order_status::text,
    'enrollmentGranted', v_enrollment_granted,
    'beforeData', jsonb_build_object('status', v_from_status::text, 'refunded_cents', v_order.refunded_cents),
    'afterData', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_order_transition_atomic(
  uuid, public.order_status, public.payment_status, integer, text, uuid, text, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_order_transition_atomic(
  uuid, public.order_status, public.payment_status, integer, text, uuid, text, jsonb, uuid, text
) TO service_role;
