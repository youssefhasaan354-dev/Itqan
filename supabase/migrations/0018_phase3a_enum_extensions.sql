-- 0018_phase3a_enum_extensions.sql
-- Adds Phase 3a payment_provider, order_status, and payment_status enum values
-- in an isolated migration before 0019 references them.

ALTER TYPE public.payment_provider ADD VALUE IF NOT EXISTS 'manual';
ALTER TYPE public.payment_provider ADD VALUE IF NOT EXISTS 'mock';

ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'created';
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'pending_review';
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'partially_refunded';

ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'pending_review';
ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'partially_refunded';
