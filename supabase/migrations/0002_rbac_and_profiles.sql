-- 0002_rbac_and_profiles.sql
-- Roles, granular permissions, and user profiles

CREATE TABLE IF NOT EXISTS public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  description text,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  module text NOT NULL,
  label_ar text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_permissions_module ON public.permissions (module);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id uuid NOT NULL REFERENCES public.roles (id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  avatar_media_id uuid,
  bio_ar text,
  role_id uuid NOT NULL REFERENCES public.roles (id) ON DELETE RESTRICT,
  is_teacher boolean NOT NULL DEFAULT false,
  teacher_title_ar text,
  teacher_specialties text[] NOT NULL DEFAULT '{}',
  is_suspended boolean NOT NULL DEFAULT false,
  daily_goal_minutes integer NOT NULL DEFAULT 15,
  streak_count integer NOT NULL DEFAULT 0,
  last_active_date date,
  preferred_locale text NOT NULL DEFAULT 'ar',
  preferred_reciter_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role_id);
CREATE INDEX IF NOT EXISTS idx_profiles_teacher ON public.profiles (is_teacher) WHERE is_teacher = true;

-- Seed system roles
INSERT INTO public.roles (slug, name_ar, name_en, description, is_system)
VALUES
  ('super_admin', 'المشرف العام', 'Super Admin', 'صلاحيات كاملة للنظام بما فيها انتحال الهوية وإدارة الأدوار', true),
  ('admin', 'مدير المنصة', 'Admin', 'إدارة المحتوى والدورات والمستخدمين والمدفوعات', true),
  ('teacher', 'معلم', 'Teacher', 'إنشاء الدورات والحلقات ومراجعة تلاوات الطلاب', true),
  ('student', 'طالب', 'Student', 'حساب الطالب الافتراضي للتعلم والحفظ', true)
ON CONFLICT (slug) DO NOTHING;

-- Seed granular module permissions
INSERT INTO public.permissions (key, module, label_ar)
VALUES
  ('courses.read', 'courses', 'عرض جميع الدورات والدروس'),
  ('courses.write', 'courses', 'إنشاء وتعديل الدورات والدروس'),
  ('quizzes.read', 'quizzes', 'عرض الاختبارات وبنك الأسئلة'),
  ('quizzes.write', 'quizzes', 'إدارة الاختبارات وبنك الأسئلة'),
  ('sessions.write', 'sessions', 'إدارة الحلقات المباشرة'),
  ('cms.write', 'cms', 'تحرير محتوى الموقع والصفحات'),
  ('blog.write', 'blog', 'إدارة المقالات'),
  ('media.write', 'media', 'إدارة مكتبة الوسائط'),
  ('users.read', 'users', 'عرض المستخدمين'),
  ('users.write', 'users', 'تعديل المستخدمين وتعليق الحسابات'),
  ('users.impersonate', 'users', 'الدخول بهوية مستخدم (للمشرف العام فقط)'),
  ('roles.manage', 'roles', 'إدارة الأدوار والصلاحيات'),
  ('enrollments.write', 'commerce', 'منح وإلغاء التسجيل اليدوي'),
  ('commerce.read', 'commerce', 'عرض الطلبات والمدفوعات'),
  ('commerce.write', 'commerce', 'إدارة الباقات والقسائم والاسترداد'),
  ('communication.write', 'communication', 'إدارة الرسائل والإعلانات وقوالب البريد'),
  ('settings.write', 'settings', 'تعديل إعدادات المنصة العامة'),
  ('trash.manage', 'trash', 'استعادة أو حذف العناصر نهائياً من السلة'),
  ('audit.read', 'audit', 'الاطلاع على سجل التدقيق')
ON CONFLICT (key) DO NOTHING;

-- Assign all permissions to super_admin
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.slug = 'super_admin'
ON CONFLICT DO NOTHING;

-- Assign admin permissions (excluding users.impersonate and roles.manage)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.slug = 'admin'
  AND p.key NOT IN ('users.impersonate', 'roles.manage')
ON CONFLICT DO NOTHING;

-- Safe public view for teacher profiles (never exposes email or suspension internals)
CREATE OR REPLACE VIEW public.public_teachers_view AS
SELECT
  id,
  full_name,
  avatar_media_id,
  bio_ar,
  teacher_title_ar,
  teacher_specialties
FROM public.profiles
WHERE is_teacher = true
  AND is_suspended = false
  AND deleted_at IS NULL;
