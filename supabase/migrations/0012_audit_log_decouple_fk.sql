-- Migration 0012: Decouple audit_log actor/impersonator foreign keys
-- Reason: audit_log has trg_audit_log_immutable (BEFORE UPDATE OR DELETE), which
-- blocks ON DELETE SET NULL cascades when deleting throwaway or GDPR-removed users.
-- Keeping actor_id and impersonator_id as historical UUIDs preserves immutability.

ALTER TABLE public.audit_log
  DROP CONSTRAINT IF EXISTS audit_log_actor_id_fkey,
  DROP CONSTRAINT IF EXISTS audit_log_impersonator_id_fkey;
