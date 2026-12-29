-- 0056_atomic_fee_payment.sql
-- Makes manual fee payment recording atomic via FOR UPDATE lock on student_fee_invoices,
-- preventing concurrent payments from losing updates to `paid_cents`.

CREATE OR REPLACE FUNCTION public.record_manual_fee_payment_atomic(
  p_invoice_id uuid,
  p_pay_cents integer,
  p_method text,
  p_receipt_number text,
  p_actor_id uuid,
  p_reference_code text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.student_fee_invoices%ROWTYPE;
  v_net_total integer;
  v_next_paid integer;
  v_next_status text;
BEGIN
  IF p_invoice_id IS NULL OR p_pay_cents IS NULL OR p_pay_cents <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'بيانات الدفعة غير صالحة.');
  END IF;

  IF p_method NOT IN ('cash', 'wallet', 'transfer') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'طريقة الدفع غير مدعومة.');
  END IF;

  SELECT *
  INTO v_inv
  FROM public.student_fee_invoices
  WHERE id = p_invoice_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'الفاتورة غير موجودة.');
  END IF;

  v_net_total := GREATEST(0, v_inv.amount_cents - v_inv.discount_cents);
  v_next_paid := v_inv.paid_cents + p_pay_cents;
  v_next_status := CASE WHEN v_next_paid >= v_net_total THEN 'paid' ELSE 'partial' END;

  INSERT INTO public.manual_fee_payments (
    invoice_id,
    user_id,
    receipt_number,
    amount_cents,
    method,
    reference_code,
    recorded_by,
    notes
  )
  VALUES (
    v_inv.id,
    v_inv.user_id,
    p_receipt_number,
    p_pay_cents,
    p_method,
    NULLIF(btrim(COALESCE(p_reference_code, '')), ''),
    p_actor_id,
    NULLIF(btrim(COALESCE(p_notes, '')), '')
  );

  UPDATE public.student_fee_invoices
  SET
    paid_cents = v_next_paid,
    status = v_next_status,
    updated_at = now()
  WHERE id = v_inv.id;

  RETURN jsonb_build_object(
    'ok', true,
    'receiptNumber', p_receipt_number,
    'nextPaidCents', v_next_paid,
    'nextStatus', v_next_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_manual_fee_payment_atomic(
  uuid, integer, text, text, uuid, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_manual_fee_payment_atomic(
  uuid, integer, text, text, uuid, text, text
) TO service_role;
