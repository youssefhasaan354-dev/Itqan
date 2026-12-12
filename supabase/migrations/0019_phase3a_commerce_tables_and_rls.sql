-- 0019_phase3a_commerce_tables_and_rls.sql
-- Phase 3a: Payment methods catalog, order state machine columns, manual receipts,
-- private receipt bucket, finance reviewer role, and safe public course syllabus view.

-- 1) Seed dedicated finance role (admin/finance can review & approve manual payments)
INSERT INTO public.roles (slug, name_ar, name_en, description, is_system)
VALUES (
  'finance',
  'المسؤول المالي',
  'Finance Reviewer',
  'مراجعة إيصالات الدفع اليدوية، إدارة طرق الدفع والقسائم، ومعالجة الاسترداد',
  true
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.key IN ('commerce.read', 'commerce.write', 'enrollments.write', 'audit.read')
WHERE r.slug = 'finance'
ON CONFLICT DO NOTHING;

-- 2) Admin-configurable payment methods
CREATE TABLE IF NOT EXISTS public.payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  provider public.payment_provider NOT NULL DEFAULT 'manual',
  name_ar text NOT NULL,
  name_en text NOT NULL,
  instructions_ar text NOT NULL DEFAULT '',
  account_identifier text,
  currency text NOT NULL DEFAULT 'EGP',
  requires_receipt boolean NOT NULL DEFAULT true,
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_enabled_sort
  ON public.payment_methods (is_enabled, sort_order)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_payment_methods_updated ON public.payment_methods;
CREATE TRIGGER trg_payment_methods_updated
  BEFORE UPDATE ON public.payment_methods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_methods_read_enabled_or_admin ON public.payment_methods;
CREATE POLICY payment_methods_read_enabled_or_admin ON public.payment_methods
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL AND (
      is_enabled = true
      OR public.auth_has_permission('commerce.read')
    )
  );

DROP POLICY IF EXISTS payment_methods_admin_write ON public.payment_methods;
CREATE POLICY payment_methods_admin_write ON public.payment_methods
  FOR ALL TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));

-- Seed default Egyptian manual methods, Mock Gateway (dev/testable), and disabled Paymob/Stripe stubs
INSERT INTO public.payment_methods (
  code, provider, name_ar, name_en, instructions_ar, account_identifier, currency, requires_receipt, is_enabled, sort_order
)
VALUES
  (
    'vodafone_cash',
    'manual',
    'فودافون كاش (Vodafone Cash)',
    'Vodafone Cash',
    'حوّل المبلغ المطلوب إلى محفظة فودافون كاش الموضحة أدناه، ثم ارفع صورة إيصال التحويل أو لقطة الشاشة لتأكيد التسجيل.',
    '01000000000',
    'EGP',
    true,
    true,
    1
  ),
  (
    'instapay',
    'manual',
    'إنستاباي (InstaPay)',
    'InstaPay',
    'قم بالتحويل الفوري عبر تطبيق إنستاباي إلى العنوان الموضّح أدناه، وأرفق إيصال العملية لإتمام المراجعة.',
    'itqan@instapay',
    'EGP',
    true,
    true,
    2
  ),
  (
    'bank_transfer',
    'manual',
    'تحويل بنكي',
    'Bank Transfer',
    'حوّل قيمة الطلب إلى الحساب البنكي الموضّح وأرفق صورة إشعار التحويل البنكي مع ذكر رقم الطلب.',
    'EG000000000000000000000000000',
    'EGP',
    true,
    true,
    3
  ),
  (
    'fawry_cash',
    'manual',
    'فوري / الدفع النقدي',
    'Fawry / Cash Payment',
    'أتمم الدفع عبر منفذ فوري أو الدفع النقدي المعتمد وأرفق صورة إيصال السداد للمراجعة المالية.',
    'كود الخدمة يُحدَّث من الإدارة',
    'EGP',
    true,
    true,
    4
  ),
  (
    'mock_gateway',
    'mock',
    'بوابة الدفع التجريبية (محاكاة)',
    'Mock Payment Gateway',
    'بوابة اختبار آمنة تحاكي الدفع الإلكتروني (نجاح، فشل، معلق، أو Webhook متأخر) دون الحاجة لحساب مزوّد حقيقي.',
    NULL,
    'EGP',
    false,
    true,
    5
  ),
  (
    'paymob',
    'paymob',
    'باي موب — بطاقات بنكية (Paymob)',
    'Paymob Card Checkout',
    'بوابة البطاقات البنكية المصرية عبر Paymob (معطّلة حتى ربط مفاتيح التشغيل الحقيقية).',
    NULL,
    'EGP',
    false,
    false,
    6
  ),
  (
    'stripe',
    'stripe',
    'سترايب — بطاقات دولية (Stripe)',
    'Stripe Checkout',
    'بوابة الدفع الدولية Stripe (اختيارية ومعطّلة افتراضياً حتى تفعيل المفاتيح).',
    NULL,
    'EGP',
    false,
    false,
    7
  )
ON CONFLICT (code) DO NOTHING;

-- 3) Extend orders & payments (all monetary values strictly integer minor units)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method_id uuid REFERENCES public.payment_methods (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_provider public.payment_provider,
  ADD COLUMN IF NOT EXISTS idempotency_key text UNIQUE,
  ADD COLUMN IF NOT EXISTS refunded_cents integer NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS refunded_cents integer NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  ADD COLUMN IF NOT EXISTS provider_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 4) Manual Payment Receipts (private bucket + finance/admin approval)
CREATE TABLE IF NOT EXISTS public.manual_payment_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  payment_id uuid REFERENCES public.payments (id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  payment_method_id uuid REFERENCES public.payment_methods (id) ON DELETE SET NULL,
  bucket text NOT NULL DEFAULT 'payment-receipts',
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sender_reference text,
  upload_status text NOT NULL DEFAULT 'pending' CHECK (upload_status IN ('pending', 'ready', 'failed')),
  review_status text NOT NULL DEFAULT 'pending_review' CHECK (review_status IN ('pending_review', 'approved', 'rejected')),
  review_reason text,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_manual_receipts_order
  ON public.manual_payment_receipts (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_manual_receipts_review
  ON public.manual_payment_receipts (review_status, created_at DESC);

DROP TRIGGER IF EXISTS trg_manual_payment_receipts_updated ON public.manual_payment_receipts;
CREATE TRIGGER trg_manual_payment_receipts_updated
  BEFORE UPDATE ON public.manual_payment_receipts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.manual_payment_receipts ENABLE ROW LEVEL SECURITY;

-- Students read ONLY their own receipts; commerce.read (admin/finance) reads all
DROP POLICY IF EXISTS receipts_read_own_or_finance ON public.manual_payment_receipts;
CREATE POLICY receipts_read_own_or_finance ON public.manual_payment_receipts
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_has_permission('commerce.read')
  );

-- Only finance/admin (commerce.write) can mutate receipt review states; uploads use server Signed URLs
DROP POLICY IF EXISTS receipts_admin_write ON public.manual_payment_receipts;
CREATE POLICY receipts_admin_write ON public.manual_payment_receipts
  FOR ALL TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));

-- 5) Private Storage Bucket for payment receipts (5 MB limit, JPG/PNG/WebP/PDF only, NO SVG)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-receipts',
  'payment-receipts',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

-- 6) Safe public course syllabus view (titles & free-preview metadata ONLY; never exposes paywalled content)
CREATE OR REPLACE VIEW public.public_course_syllabus_view AS
SELECT
  l.id,
  l.course_id,
  l.module_id,
  l.slug,
  l.title_ar,
  l.lesson_type,
  l.duration_seconds,
  l.is_free_preview,
  l.sort_order
FROM public.lessons l
JOIN public.courses c ON c.id = l.course_id
WHERE c.status = 'published'
  AND c.deleted_at IS NULL
  AND l.status = 'published'
  AND l.deleted_at IS NULL;

GRANT SELECT ON public.public_course_syllabus_view TO anon, authenticated;
