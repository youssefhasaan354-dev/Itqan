-- Stage 5A: Manual Fee Ledger, Invoices, Discounts, Due/Overdue tracking & Printable Receipts
-- Uses integer minor units (piasters/cents) exclusively. Zero card data ever stored.

CREATE TABLE IF NOT EXISTS public.student_fee_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  course_id uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  fee_type text NOT NULL DEFAULT 'monthly' CHECK (fee_type IN ('monthly', 'course', 'other')),
  label_ar text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  paid_cents integer NOT NULL DEFAULT 0 CHECK (paid_cents >= 0),
  currency text NOT NULL DEFAULT 'EGP',
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'partial', 'paid', 'overdue', 'waived')),
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.manual_fee_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.student_fee_invoices (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  receipt_number text NOT NULL UNIQUE,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  method text NOT NULL CHECK (method IN ('cash', 'wallet', 'transfer')),
  reference_code text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_fee_invoices_user_idx
  ON public.student_fee_invoices (user_id, due_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS student_fee_invoices_status_idx
  ON public.student_fee_invoices (status, due_date ASC) WHERE deleted_at IS NULL;

ALTER TABLE public.student_fee_invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fee_invoices_read ON public.student_fee_invoices;
CREATE POLICY fee_invoices_read ON public.student_fee_invoices
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      user_id = auth.uid()
      OR public.auth_is_approved_parent_of(user_id)
      OR public.auth_has_permission('commerce.write')
      OR public.auth_has_permission('commerce.read')
    )
  );
DROP POLICY IF EXISTS fee_invoices_admin_write ON public.student_fee_invoices;
CREATE POLICY fee_invoices_admin_write ON public.student_fee_invoices
  FOR ALL TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));

ALTER TABLE public.manual_fee_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS manual_fee_payments_read ON public.manual_fee_payments;
CREATE POLICY manual_fee_payments_read ON public.manual_fee_payments
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_is_approved_parent_of(user_id)
    OR public.auth_has_permission('commerce.write')
    OR public.auth_has_permission('commerce.read')
  );
DROP POLICY IF EXISTS manual_fee_payments_admin_write ON public.manual_fee_payments;
CREATE POLICY manual_fee_payments_admin_write ON public.manual_fee_payments
  FOR ALL TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));
