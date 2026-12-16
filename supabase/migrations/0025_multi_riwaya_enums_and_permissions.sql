-- 0025_multi_riwaya_enums_and_permissions.sql
-- Seed dedicated granular permissions for Multi-Riwaya / Mushaf editions, Reciters, and Audio Uploads

INSERT INTO public.permissions (key, module, label_ar)
VALUES
  ('mushaf.write', 'mushaf', 'إدارة الروايات والمصاحف والطبعات'),
  ('reciters.write', 'reciters', 'إدارة القراء ومجموعات التلاوة'),
  ('audio.write', 'audio', 'إدارة الملفات الصوتية والتوقيتات')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.slug IN ('super_admin', 'admin')
  AND p.key IN ('mushaf.write', 'reciters.write', 'audio.write')
ON CONFLICT DO NOTHING;
