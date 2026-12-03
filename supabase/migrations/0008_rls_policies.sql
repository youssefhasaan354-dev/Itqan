-- 0008_rls_policies.sql
-- Authorization helper functions + deny-by-default RLS policies on ALL tables

-- ============================================================================
-- 1. Security Helper Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.auth_is_role(p_role_slug text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles pr
    JOIN public.roles r ON r.id = pr.role_id
    WHERE pr.id = auth.uid()
      AND pr.deleted_at IS NULL
      AND pr.is_suspended = false
      AND r.deleted_at IS NULL
      AND r.slug = p_role_slug
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_has_permission(p_perm_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles pr
    JOIN public.roles r ON r.id = pr.role_id
    LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
    LEFT JOIN public.permissions pm ON pm.id = rp.permission_id
    WHERE pr.id = auth.uid()
      AND pr.deleted_at IS NULL
      AND pr.is_suspended = false
      AND r.deleted_at IS NULL
      AND (r.slug = 'super_admin' OR pm.key = p_perm_key)
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_is_enrolled(p_course_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    WHERE e.user_id = auth.uid()
      AND e.course_id = p_course_id
      AND e.status = 'active'
      AND e.deleted_at IS NULL
      AND (e.expires_at IS NULL OR e.expires_at > now())
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_teaches_course(p_course_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE c.id = p_course_id
      AND c.teacher_id = auth.uid()
      AND c.deleted_at IS NULL
  );
$$;

-- ============================================================================
-- 2. Enable RLS on EVERY Table
-- ============================================================================

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pages_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.surahs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ayahs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reciters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ayah_audio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hifz_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recitation_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. RBAC & Profiles Policies
-- ============================================================================

CREATE POLICY roles_read_auth ON public.roles
  FOR SELECT TO authenticated USING (deleted_at IS NULL OR public.auth_has_permission('roles.manage'));
CREATE POLICY roles_manage_super ON public.roles
  FOR ALL TO authenticated
  USING (public.auth_is_role('super_admin') OR public.auth_has_permission('roles.manage'))
  WITH CHECK (public.auth_is_role('super_admin') OR public.auth_has_permission('roles.manage'));

CREATE POLICY permissions_read_auth ON public.permissions
  FOR SELECT TO authenticated USING (true);

CREATE POLICY role_permissions_read_auth ON public.role_permissions
  FOR SELECT TO authenticated USING (true);
CREATE POLICY role_permissions_manage_super ON public.role_permissions
  FOR ALL TO authenticated
  USING (public.auth_is_role('super_admin') OR public.auth_has_permission('roles.manage'))
  WITH CHECK (public.auth_is_role('super_admin') OR public.auth_has_permission('roles.manage'));

CREATE POLICY profiles_read_self_or_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.auth_has_permission('users.read'));

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND is_suspended = false AND deleted_at IS NULL)
  WITH CHECK (id = auth.uid());

CREATE POLICY profiles_admin_write ON public.profiles
  FOR ALL TO authenticated
  USING (public.auth_has_permission('users.write'))
  WITH CHECK (public.auth_has_permission('users.write'));

-- ============================================================================
-- 4. Site Settings & CMS Policies
-- ============================================================================

CREATE POLICY site_settings_admin_all ON public.site_settings
  FOR ALL TO authenticated
  USING (public.auth_has_permission('settings.write'))
  WITH CHECK (public.auth_has_permission('settings.write'));

CREATE POLICY pages_content_public_read ON public.pages_content
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);
CREATE POLICY pages_content_admin_all ON public.pages_content
  FOR ALL TO authenticated
  USING (public.auth_has_permission('cms.write'))
  WITH CHECK (public.auth_has_permission('cms.write'));

CREATE POLICY posts_public_read ON public.posts
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);
CREATE POLICY posts_admin_all ON public.posts
  FOR ALL TO authenticated
  USING (public.auth_has_permission('blog.write'))
  WITH CHECK (public.auth_has_permission('blog.write'));

CREATE POLICY faqs_public_read ON public.faqs
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);
CREATE POLICY faqs_admin_all ON public.faqs
  FOR ALL TO authenticated
  USING (public.auth_has_permission('cms.write'))
  WITH CHECK (public.auth_has_permission('cms.write'));

CREATE POLICY testimonials_public_read ON public.testimonials
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);
CREATE POLICY testimonials_admin_all ON public.testimonials
  FOR ALL TO authenticated
  USING (public.auth_has_permission('cms.write'))
  WITH CHECK (public.auth_has_permission('cms.write'));

-- ============================================================================
-- 5. Quran Core Tables (STRICT READ-ONLY EXCEPT SERVICE ROLE)
-- ============================================================================

CREATE POLICY surahs_read_only ON public.surahs
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY ayahs_read_only ON public.ayahs
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY reciters_read_only ON public.reciters
  FOR SELECT TO anon, authenticated USING (is_active = true);

CREATE POLICY ayah_audio_read_only ON public.ayah_audio
  FOR SELECT TO anon, authenticated USING (true);

-- ============================================================================
-- 6. Courses, Modules, Lessons, Quizzes, Progress & Notes
-- ============================================================================

CREATE POLICY tracks_public_read ON public.tracks
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);
CREATE POLICY tracks_admin_all ON public.tracks
  FOR ALL TO authenticated
  USING (public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('courses.write'));

CREATE POLICY courses_public_read ON public.courses
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' AND deleted_at IS NULL)
    OR teacher_id = auth.uid()
    OR public.auth_has_permission('courses.read')
  );
CREATE POLICY courses_teacher_or_admin_insert ON public.courses
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.auth_is_role('teacher') AND teacher_id = auth.uid())
    OR public.auth_has_permission('courses.write')
  );
CREATE POLICY courses_teacher_or_admin_update ON public.courses
  FOR UPDATE TO authenticated
  USING (
    (teacher_id = auth.uid() AND deleted_at IS NULL)
    OR public.auth_has_permission('courses.write')
  )
  WITH CHECK (
    teacher_id = auth.uid()
    OR public.auth_has_permission('courses.write')
  );
CREATE POLICY courses_admin_delete ON public.courses
  FOR DELETE TO authenticated
  USING (public.auth_has_permission('courses.write'));

CREATE POLICY modules_read ON public.modules
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL AND (
      EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND c.status = 'published' AND c.deleted_at IS NULL)
      OR public.auth_teaches_course(course_id)
      OR public.auth_has_permission('courses.read')
    )
  );
CREATE POLICY modules_write ON public.modules
  FOR ALL TO authenticated
  USING (public.auth_teaches_course(course_id) OR public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_teaches_course(course_id) OR public.auth_has_permission('courses.write'));

-- Strict paywall on lessons
CREATE POLICY lessons_paywall_read ON public.lessons
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL AND (
      (is_free_preview = true AND status = 'published')
      OR public.auth_is_enrolled(course_id)
      OR public.auth_teaches_course(course_id)
      OR public.auth_has_permission('courses.read')
    )
  );
CREATE POLICY lessons_write ON public.lessons
  FOR ALL TO authenticated
  USING (public.auth_teaches_course(course_id) OR public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_teaches_course(course_id) OR public.auth_has_permission('courses.write'));

CREATE POLICY lesson_resources_paywall_read ON public.lesson_resources
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM public.lessons l
      WHERE l.id = lesson_id AND l.deleted_at IS NULL AND (
        l.is_free_preview = true
        OR public.auth_is_enrolled(l.course_id)
        OR public.auth_teaches_course(l.course_id)
        OR public.auth_has_permission('courses.read')
      )
    )
  );
CREATE POLICY lesson_resources_write ON public.lesson_resources
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.lessons l
      WHERE l.id = lesson_id AND (public.auth_teaches_course(l.course_id) OR public.auth_has_permission('courses.write'))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.lessons l
      WHERE l.id = lesson_id AND (public.auth_teaches_course(l.course_id) OR public.auth_has_permission('courses.write'))
    )
  );

CREATE POLICY quizzes_read ON public.quizzes
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      public.auth_is_enrolled(course_id)
      OR public.auth_teaches_course(course_id)
      OR public.auth_has_permission('quizzes.read')
    )
  );
CREATE POLICY quizzes_write ON public.quizzes
  FOR ALL TO authenticated
  USING (public.auth_teaches_course(course_id) OR public.auth_has_permission('quizzes.write'))
  WITH CHECK (public.auth_teaches_course(course_id) OR public.auth_has_permission('quizzes.write'));

CREATE POLICY questions_read ON public.questions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = quiz_id AND q.deleted_at IS NULL AND (
        public.auth_is_enrolled(q.course_id)
        OR public.auth_teaches_course(q.course_id)
        OR public.auth_has_permission('quizzes.read')
      )
    )
  );
CREATE POLICY questions_write ON public.questions
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = quiz_id AND (public.auth_teaches_course(q.course_id) OR public.auth_has_permission('quizzes.write'))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = quiz_id AND (public.auth_teaches_course(q.course_id) OR public.auth_has_permission('quizzes.write'))
    )
  );

-- Options answer key hidden from students; only owning teachers/admins read raw table
CREATE POLICY options_teacher_admin_read ON public.options
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.questions qu
      JOIN public.quizzes q ON q.id = qu.quiz_id
      WHERE qu.id = question_id AND (
        public.auth_teaches_course(q.course_id)
        OR public.auth_has_permission('quizzes.read')
      )
    )
  );
CREATE POLICY options_write ON public.options
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.questions qu
      JOIN public.quizzes q ON q.id = qu.quiz_id
      WHERE qu.id = question_id AND (public.auth_teaches_course(q.course_id) OR public.auth_has_permission('quizzes.write'))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.questions qu
      JOIN public.quizzes q ON q.id = qu.quiz_id
      WHERE qu.id = question_id AND (public.auth_teaches_course(q.course_id) OR public.auth_has_permission('quizzes.write'))
    )
  );

CREATE POLICY attempts_read ON public.attempts
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.quizzes q WHERE q.id = quiz_id AND public.auth_teaches_course(q.course_id))
    OR public.auth_has_permission('quizzes.read')
  );
CREATE POLICY attempts_insert_self ON public.attempts
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY enrollments_read ON public.enrollments
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.auth_teaches_course(course_id)
    OR public.auth_has_permission('enrollments.write')
  );
CREATE POLICY enrollments_admin_write ON public.enrollments
  FOR ALL TO authenticated
  USING (public.auth_has_permission('enrollments.write'))
  WITH CHECK (public.auth_has_permission('enrollments.write'));

CREATE POLICY progress_self_all ON public.progress
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.auth_is_enrolled(course_id))
  WITH CHECK (user_id = auth.uid() AND public.auth_is_enrolled(course_id));
CREATE POLICY progress_teacher_admin_read ON public.progress
  FOR SELECT TO authenticated
  USING (public.auth_teaches_course(course_id) OR public.auth_has_permission('courses.read'));

CREATE POLICY bookmarks_owner_all ON public.bookmarks
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY notes_owner_all ON public.notes
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- 7. Hifz, Live Sessions, Bookings & Certificates
-- ============================================================================

CREATE POLICY hifz_read ON public.hifz_assignments
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      student_id = auth.uid()
      OR teacher_id = auth.uid()
      OR public.auth_has_permission('courses.read')
    )
  );
CREATE POLICY hifz_teacher_admin_write ON public.hifz_assignments
  FOR ALL TO authenticated
  USING (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'))
  WITH CHECK (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'));

CREATE POLICY recitations_read ON public.recitation_submissions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      student_id = auth.uid()
      OR teacher_id = auth.uid()
      OR public.auth_has_permission('courses.read')
    )
  );
CREATE POLICY recitations_student_insert ON public.recitation_submissions
  FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid());
CREATE POLICY recitations_teacher_admin_update ON public.recitation_submissions
  FOR UPDATE TO authenticated
  USING (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'))
  WITH CHECK (teacher_id = auth.uid() OR public.auth_has_permission('courses.write'));

CREATE POLICY live_sessions_teacher_admin_read ON public.live_sessions
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL AND (
      teacher_id = auth.uid()
      OR public.auth_has_permission('sessions.write')
      OR (course_id IS NOT NULL AND public.auth_is_enrolled(course_id))
      OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.session_id = id AND b.user_id = auth.uid() AND b.status = 'confirmed')
    )
  );
CREATE POLICY live_sessions_write ON public.live_sessions
  FOR ALL TO authenticated
  USING (teacher_id = auth.uid() OR public.auth_has_permission('sessions.write'))
  WITH CHECK (teacher_id = auth.uid() OR public.auth_has_permission('sessions.write'));

CREATE POLICY bookings_read ON public.bookings
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.live_sessions ls WHERE ls.id = session_id AND ls.teacher_id = auth.uid())
    OR public.auth_has_permission('sessions.write')
  );
CREATE POLICY bookings_student_insert ON public.bookings
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY bookings_student_update ON public.bookings
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.live_sessions ls WHERE ls.id = session_id AND ls.teacher_id = auth.uid())
    OR public.auth_has_permission('sessions.write')
  )
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.live_sessions ls WHERE ls.id = session_id AND ls.teacher_id = auth.uid())
    OR public.auth_has_permission('sessions.write')
  );

CREATE POLICY certificates_read_own_or_admin ON public.certificates
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.auth_has_permission('courses.read'));
CREATE POLICY certificates_admin_write ON public.certificates
  FOR ALL TO authenticated
  USING (public.auth_has_permission('courses.write'))
  WITH CHECK (public.auth_has_permission('courses.write'));

-- ============================================================================
-- 8. Commerce, Media, Communication & Audit
-- ============================================================================

CREATE POLICY pricing_plans_public_read ON public.pricing_plans
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);
CREATE POLICY pricing_plans_admin_all ON public.pricing_plans
  FOR ALL TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));

CREATE POLICY coupons_admin_all ON public.coupons
  FOR ALL TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));

CREATE POLICY orders_read_own_or_admin ON public.orders
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.auth_has_permission('commerce.read'));
CREATE POLICY orders_admin_update ON public.orders
  FOR UPDATE TO authenticated
  USING (public.auth_has_permission('commerce.write'))
  WITH CHECK (public.auth_has_permission('commerce.write'));

CREATE POLICY payments_read_own_or_admin ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.auth_has_permission('commerce.read')
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid())
  );

-- webhook_events & rate_limit_hits: deny all non-service-role access (no policies needed when RLS enabled)

CREATE POLICY media_assets_read ON public.media_assets
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL AND (
      bucket = 'public-assets'
      OR uploaded_by = auth.uid()
      OR public.auth_has_permission('media.write')
    )
  );
CREATE POLICY media_assets_write ON public.media_assets
  FOR ALL TO authenticated
  USING (uploaded_by = auth.uid() OR public.auth_has_permission('media.write'))
  WITH CHECK (uploaded_by = auth.uid() OR public.auth_has_permission('media.write'));

CREATE POLICY contact_messages_admin_all ON public.contact_messages
  FOR ALL TO authenticated
  USING (public.auth_has_permission('communication.write'))
  WITH CHECK (public.auth_has_permission('communication.write'));

CREATE POLICY notifications_read_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.auth_has_permission('communication.write'));
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
CREATE POLICY notifications_admin_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_has_permission('communication.write'));

CREATE POLICY announcements_read_active ON public.announcements
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL
    AND status = 'published'
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  );
CREATE POLICY announcements_admin_all ON public.announcements
  FOR ALL TO authenticated
  USING (public.auth_has_permission('communication.write'))
  WITH CHECK (public.auth_has_permission('communication.write'));

CREATE POLICY email_templates_admin_all ON public.email_templates
  FOR ALL TO authenticated
  USING (public.auth_has_permission('communication.write'))
  WITH CHECK (public.auth_has_permission('communication.write'));

-- Audit log: read for audit.read, insert allowed for authenticated server actions, NEVER update/delete
CREATE POLICY audit_log_read ON public.audit_log
  FOR SELECT TO authenticated
  USING (public.auth_has_permission('audit.read'));
CREATE POLICY audit_log_insert ON public.audit_log
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid() OR impersonator_id = auth.uid());
