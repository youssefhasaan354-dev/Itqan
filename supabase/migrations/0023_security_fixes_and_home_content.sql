-- 0023_security_fixes_and_home_content.sql
-- Required security fixes before Phase 3c:
-- 1) Prevent direct student writes on `attempts`, `progress`, and `profiles` streak metrics
-- 2) Disable seeded manual payment methods by default with empty instructions + enforce completeness check
-- 3) Harden certificates: owner privacy opt-out, strict public RPC output, min 12-char verification lookup
-- 4) Remove leftover demo/test tracks, set all 9 learning areas as unpublished drafts, and seed editable home sections

-- ============================================================================
-- 1. Student Forgery Hardening (RLS + Profiles Streak Protection)
-- ============================================================================

-- Enrolled students can READ their attempts, never INSERT/UPDATE/DELETE directly.
DROP POLICY IF EXISTS attempts_insert_self ON public.attempts;

-- Enrolled students can READ their lesson progress, never INSERT/UPDATE/DELETE directly.
DROP POLICY IF EXISTS progress_self_all ON public.progress;
DROP POLICY IF EXISTS progress_self_read ON public.progress;
CREATE POLICY progress_self_read ON public.progress
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.auth_is_enrolled(course_id));

-- Prevent non-service-role modifications of streak_count / last_active_date on profiles
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_super_admin_role_id uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF (
    NEW.streak_count IS DISTINCT FROM OLD.streak_count
    OR NEW.last_active_date IS DISTINCT FROM OLD.last_active_date
  ) THEN
    RAISE EXCEPTION 'Users cannot modify streak counters directly';
  END IF;

  IF NEW.id = auth.uid() AND (
    NEW.role_id IS DISTINCT FROM OLD.role_id
    OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
  ) THEN
    RAISE EXCEPTION 'Users cannot modify their own role or suspension status';
  END IF;

  IF NOT public.auth_has_permission('users.write') THEN
    IF NEW.role_id IS DISTINCT FROM OLD.role_id
      OR NEW.is_teacher IS DISTINCT FROM OLD.is_teacher
      OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
    THEN
      RAISE EXCEPTION 'Unauthorized modification of privileged profile columns';
    END IF;
    RETURN NEW;
  END IF;

  SELECT id INTO v_super_admin_role_id FROM public.roles WHERE slug = 'super_admin' LIMIT 1;
  IF (
    (NEW.role_id IS DISTINCT FROM OLD.role_id AND (NEW.role_id = v_super_admin_role_id OR OLD.role_id = v_super_admin_role_id))
    OR (OLD.role_id = v_super_admin_role_id AND NEW.is_suspended IS DISTINCT FROM OLD.is_suspended)
  ) AND NOT public.auth_is_role('super_admin') THEN
    RAISE EXCEPTION 'Only super_admin can assign or modify super_admin privileges';
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. Manual Payment Methods: Disabled by Default & Complete Before Enabling
-- ============================================================================

ALTER TABLE public.payment_methods
  DROP CONSTRAINT IF EXISTS chk_manual_method_complete;

UPDATE public.payment_methods
SET
  is_enabled = false,
  instructions_ar = '',
  account_identifier = NULL
WHERE code IN ('vodafone_cash', 'instapay', 'bank_transfer', 'fawry_cash')
  AND provider = 'manual';

ALTER TABLE public.payment_methods
  ADD CONSTRAINT chk_manual_method_complete CHECK (
    provider <> 'manual'
    OR is_enabled = false
    OR (
      length(btrim(instructions_ar)) >= 15
      AND length(btrim(COALESCE(account_identifier, ''))) >= 4
    )
  );

-- ============================================================================
-- 3. Certificates Privacy & Safe Public Verification RPC
-- ============================================================================

ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS hide_student_name boolean NOT NULL DEFAULT false;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS hide_name_on_certificates boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.verify_certificate_by_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(regexp_replace(btrim(COALESCE(p_code, '')), '-', '', 'g'));
  v_raw_clean text := upper(btrim(COALESCE(p_code, '')));
  v_cert record;
BEGIN
  -- Enforce at least 12 non-hyphen characters to resist short-code guessing
  IF length(v_clean) < 12 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    verification_code,
    student_name_snapshot,
    hide_student_name,
    course_title_snapshot,
    issued_at,
    revoked_at
  INTO v_cert
  FROM public.certificates
  WHERE upper(verification_code) = v_raw_clean
     OR upper(regexp_replace(verification_code, '-', '', 'g')) = v_clean
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'verification_code', v_cert.verification_code,
    'hide_student_name', v_cert.hide_student_name,
    'student_name_snapshot', CASE WHEN v_cert.hide_student_name THEN NULL ELSE v_cert.student_name_snapshot END,
    'course_title_snapshot', v_cert.course_title_snapshot,
    'issued_at', v_cert.issued_at,
    'is_revoked', v_cert.revoked_at IS NOT NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_certificate_by_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate_by_code(text) TO anon, authenticated;

-- ============================================================================
-- 4. Learning Tracks (9 Unpublished Draft Areas) & Clean Demo Leftovers
-- ============================================================================

DELETE FROM public.tracks
WHERE is_demo = true OR slug LIKE 'rls_%';

INSERT INTO public.tracks (
  slug, title_ar, subtitle_ar, description_ar, icon_name, accent_token, sort_order, status, is_demo
)
VALUES
  (
    'qaida-nooraniyah',
    'القاعدة النورانية وتأسيس القراءة',
    'الخطوة الأولى لإتقان الحروف والحركات والتهجئة الصحيحة',
    'تأسيس متدرج لقراءة المصحف الشريف وفق المخارج والصفات الصحيحة من الصفر.',
    'BookOpen',
    'navy',
    1,
    'draft',
    false
  ),
  (
    'tajweed-makharij',
    'التجويد ومخارج الحروف',
    'أحكام التلاوة النظرية والتطبيقية ومخارج الحروف وصفاتها',
    'دراسة منظمة لأحكام النون والميم الساكنتين والمدود والمخارج مع التطبيق العملي.',
    'AudioLines',
    'gold',
    2,
    'draft',
    false
  ),
  (
    'tilawah-tasheeh',
    'التلاوة وتصحيح الأداء',
    'قراءة متقنة بإشراف المجازين وتصحيح اللحن الجلي والخفي',
    'مسار تطبيقي لضبط التلاوة اليومية وتصحيح الأداء الصوتي.',
    'Mic',
    'navy',
    3,
    'draft',
    false
  ),
  (
    'hifz-murajaah',
    'الحفظ والمراجعة المنهجية',
    'خطط متدرجة لحفظ كتاب الله وتثبيت المحفوظ ومراجعته',
    'برامج عملية للحفظ الجديد والربط والمراجعة الدورية مع متابعة مستمرة.',
    'BookmarkCheck',
    'gold',
    4,
    'draft',
    false
  ),
  (
    'tafseer-muyassar',
    'التفسير الميسّر',
    'فهم معاني الآيات ومقاصد السور بأسلوب واضح وموثوق',
    'تفسير منضبط يعين المسلم على تدبر كتاب الله والعمل بهداياته.',
    'Sparkles',
    'navy',
    5,
    'draft',
    false
  ),
  (
    'uloom-alquran',
    'علوم القرآن الكريم',
    'المدخل المنهجي لعلوم الوحي والقراءات والناسخ والمنسوخ',
    'تأصيل علمي رصين في أسباب النزول وجمع القرآن والقراءات وأصول التفسير.',
    'ScrollText',
    'gold',
    6,
    'draft',
    false
  ),
  (
    'ijazah-sanad',
    'الإجازة والسند المتصل',
    'تأهيل المتمكنين للختم والعرض بالسند المتصل برواية حفص',
    'مسار الإقراء والختم بالسند وفق ضوابط الأداء المعتمدة.',
    'Award',
    'navy',
    7,
    'draft',
    false
  ),
  (
    'tadabbur-amal',
    'التدبّر والعمل بالقرآن',
    'ربط التلاوة والفهم بالخشوع والتزكية والتطبيق العملي',
    'منهجية علمية لاستخراج هدايات السور والآيات وتنزيلها في الواقع.',
    'Compass',
    'gold',
    8,
    'draft',
    false
  ),
  (
    'kids-tahfeez',
    'برامج الناشئة وتعليم الصغار',
    'بناء علاقة محببة مع كتاب الله للناشئة بأسلوب متدرج',
    'تأسيس القراءة والحفظ والتجويد المبسط للطلاب الصغار.',
    'GraduationCap',
    'navy',
    9,
    'draft',
    false
  )
ON CONFLICT (slug) DO UPDATE SET
  status = 'draft',
  accent_token = EXCLUDED.accent_token,
  is_demo = false;

-- ============================================================================
-- 5. Editable Home Page Sections (`pages_content`, page_key = 'home')
-- ============================================================================

INSERT INTO public.pages_content (page_key, section_key, content, status, published_at)
VALUES
  (
    'home',
    'about',
    jsonb_build_object(
      'eyebrow_ar', 'عن المنصة',
      'title_ar', 'منهجية رصينة في التلقي وحفظ كتاب الله',
      'body_ar', 'تجمع منصة أثر القرآن بين انضباط النص القرآني العثماني الموثق، والدروس المسجّلة والمصحف القارئ، والاختبارات التفاعلية لمتابعة تقدم الدارسين بوضوح ويسر.'
    ),
    'published',
    now()
  ),
  (
    'home',
    'what_you_study',
    jsonb_build_object(
      'title_ar', 'ماذا ستدرس في الأكاديمية؟',
      'subtitle_ar', 'أربعة محاور متكاملة تبدأ بتصحيح الحروف وتصل إلى التدبر وعلوم القرآن.',
      'items', jsonb_build_array(
        jsonb_build_object('title_ar', 'تصحيح التلاوة والمخارج', 'description_ar', 'ضبط مخارج الحروف وصفاتها والوقوف والابتداء على أصول القراءة الصحيحة.'),
        jsonb_build_object('title_ar', 'الحفظ والمراجعة المنضبطة', 'description_ar', 'بناء ورد يومي ثابت للمحفوظ والمراجعة مع تتبع التقدم والاستمرارية.'),
        jsonb_build_object('title_ar', 'فهم المعاني والتفسير', 'description_ar', 'تعلّم مقاصد السور ومعاني الآيات بأسلوب واضح ومصادر معتمدة.'),
        jsonb_build_object('title_ar', 'المصحف القارئ والتدريب العملي', 'description_ar', 'تلاوة وتكرار الآيات مع اختيار القراء وتظليل التجويد وملاحظات الآيات.')
      )
    ),
    'published',
    now()
  ),
  (
    'home',
    'how_it_works',
    jsonb_build_object(
      'title_ar', 'كيف تسير رحلتك التعليمية؟',
      'subtitle_ar', 'خطوات عملية واضحة من التسجيل حتى إتمام المسار.',
      'steps', jsonb_build_array(
        jsonb_build_object('title_ar', 'أنشئ حسابك وتصفح المسارات', 'description_ar', 'اطّلع على الدورات المتاحة أو افتح المصحف الشريف مباشرة للتلاوة والمراجعة.'),
        jsonb_build_object('title_ar', 'التحق بالدورة المناسبة لمستواك', 'description_ar', 'سجّل في الدورات المجانية فوراً أو أرسل إيصال الدفع للدورة المدفوعة للمراجعة المالية.'),
        jsonb_build_object('title_ar', 'تابع الدروس واجتز الاختبارات', 'description_ar', 'أكمل الدروس والاختبارات التفاعلية واحصل على شهادة إتمام موثقة برمز تحقق فريد.')
      )
    ),
    'published',
    now()
  ),
  (
    'home',
    'final_cta',
    jsonb_build_object(
      'title_ar', 'ابدأ خطوتك القادمة مع كتاب الله اليوم',
      'body_ar', 'يمكنك البدء مباشرة بتصفح المصحف الشريف أو إنشاء حساب طالب لحفظ علاماتك ومتابعة تقدمك.',
      'cta_label_ar', 'إنشاء حساب طالب',
      'cta_href', '/register',
      'secondary_label_ar', 'افتح المصحف الشريف',
      'secondary_href', '/mushaf'
    ),
    'published',
    now()
  )
ON CONFLICT (page_key, section_key) DO NOTHING;
