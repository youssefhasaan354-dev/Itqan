-- 0024_content_safety_review_flags.sql
-- Content safety hardening before Phase 3c-2:
-- Flags tracks implying religious credentials, rulings, or tafsir claims as needing scholar review
-- before publishing, keeping all 9 seeded learning tracks unpublished (`draft`).

ALTER TABLE public.tracks
  ADD COLUMN IF NOT EXISTS requires_scholar_review boolean NOT NULL DEFAULT false;

UPDATE public.tracks
SET
  requires_scholar_review = true,
  status = 'draft'
WHERE slug IN (
  'tajweed-makharij',
  'tilawah-tasheeh',
  'tafseer-muyassar',
  'uloom-alquran',
  'ijazah-sanad',
  'tadabbur-amal'
);
