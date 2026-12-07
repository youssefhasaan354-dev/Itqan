-- 0013_content_status_archived.sql
-- Adds 'archived' to public.content_status enum in its own migration transaction
-- so 0014 and application queries can safely reference 'archived'.

ALTER TYPE public.content_status ADD VALUE IF NOT EXISTS 'archived';
