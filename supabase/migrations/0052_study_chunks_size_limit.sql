-- 0052: Raise `study-chunks` bucket per-file limit from 5 MB to 12 MB
-- so Surah Al-Baqarah of Tafsir al-Qurtubi (`books/qurtubi/2.json`) uploads cleanly.

UPDATE storage.buckets
SET file_size_limit = 12582912
WHERE id = 'study-chunks';
