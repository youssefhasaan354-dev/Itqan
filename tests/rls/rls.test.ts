/**
 * Database RLS Security Integration Tests
 *
 * Runs against the linked Supabase dev project or local Docker Supabase.
 * NEVER skips when env vars are missing — fails loudly by design.
 *
 * Run: pnpm test:rls
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertSafeTestDatabase } from "@/lib/security/test-guard";

const SUPABASE_URL =
  process.env.TEST_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY =
  process.env.TEST_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY =
  process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_SERVICE_ROLE_KEY;

if (process.env.ALLOW_TEST_USERS !== "true") {
  throw new Error(
    "RLS TEST FAILURE: Refusing to create throwaway users unless ALLOW_TEST_USERS=true is explicitly set."
  );
}

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  throw new Error(
    "RLS TEST FAILURE: Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY (or TEST_SUPABASE_* overrides)."
  );
}

const URL_VAL = SUPABASE_URL;
const ANON_VAL = ANON_KEY;
const SERVICE_VAL = SERVICE_KEY;

const runTag = `rls_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const TEST_PASSWORD = `RlsTest!${Date.now()}Aa1`;

interface CreatedUser {
  id: string;
  email: string;
  client: SupabaseClient;
}

function makeClient(): SupabaseClient {
  return createClient(URL_VAL, ANON_VAL, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const adminService: SupabaseClient = createClient(URL_VAL, SERVICE_VAL, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let studentA: CreatedUser;
let studentB: CreatedUser;
let teacherA: CreatedUser;
let teacherB: CreatedUser;
let adminUser: CreatedUser;
let financeUser: CreatedUser;
let superAdminUser: CreatedUser;

let roleIds: Record<string, string> = {};
let trackId = "";
let draftTrackId = "";
let courseAId = "";
let courseBId = "";
let draftCourseId = "";
let moduleBId = "";
let draftModuleId = "";
let lessonBPaidId = "";
let draftLessonInCourseBId = "";
let paidLessonInDraftCourseId = "";
let orderBId = "";
let mediaAssetPaidId = "";
let pendingMediaId = "";
let pubQuizId = "";
let draftQuizId = "";
let pubQuestionId = "";
let draftQuestionId = "";
let liveSessionNearId = "";
let liveSessionFarId = "";
let pubPostId = "";
let draftPostId = "";
let scheduledPostId = "";
let pubFaqId = "";
let draftFaqId = "";
let approvedTestimId = "";
let pendingTestimId = "";
let draftApprovedTestimId = "";
let couponTestId = "";
let contactMsgTestId = "";
let announcementDraftId = "";
let notificationBId = "";
let emailTplTestId = "";
let pendingOrderAId = "";
let receiptBId = "";
let receiptBStoragePath = "";
let disabledMethodId = "";
let paidStoragePath = "";
let recitationStoragePath = "";
let auditTestId = "";

async function createAndSignInUser(
  label: string,
  roleSlug: "student" | "teacher" | "admin" | "finance" | "super_admin",
  isTeacher = false
): Promise<CreatedUser> {
  const email = `${runTag}_${label}@example.invalid`;
  const { data: created, error: createErr } =
    await adminService.auth.admin.createUser({
      email,
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: `RLS ${label}` },
    });

  if (createErr || !created.user) {
    throw new Error(`Failed creating user ${label}: ${createErr?.message}`);
  }

  const targetRoleId = roleIds[roleSlug];
  if (!targetRoleId) {
    throw new Error(`Role slug ${roleSlug} not found in roles table`);
  }

  const { error: profErr } = await adminService
    .from("profiles")
    .update({
      role_id: targetRoleId,
      is_teacher: isTeacher,
      full_name: `RLS ${label}`,
    })
    .eq("id", created.user.id);

  if (profErr) {
    throw new Error(`Failed updating profile ${label}: ${profErr.message}`);
  }

  const client = makeClient();
  const { error: signErr } = await client.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });

  if (signErr) {
    throw new Error(`Failed signing in ${label}: ${signErr.message}`);
  }

  return { id: created.user.id, email, client };
}

beforeAll(async () => {
  await assertSafeTestDatabase();

  const { data: rolesData, error: rolesErr } = await adminService
    .from("roles")
    .select("id, slug");

  if (rolesErr || !rolesData) {
    throw new Error(`Failed loading roles: ${rolesErr?.message}`);
  }

  roleIds = Object.fromEntries(rolesData.map((r) => [r.slug, r.id]));

  [
    studentA,
    studentB,
    teacherA,
    teacherB,
    adminUser,
    financeUser,
    superAdminUser,
  ] = await Promise.all([
    createAndSignInUser("student_a", "student"),
    createAndSignInUser("student_b", "student"),
    createAndSignInUser("teacher_a", "teacher", true),
    createAndSignInUser("teacher_b", "teacher", true),
    createAndSignInUser("admin", "admin"),
    createAndSignInUser("finance", "finance"),
    createAndSignInUser("super_admin", "super_admin"),
  ]);

  // Seed throwaway track, courses, module, paid lesson, enrollment, progress, order, private media
  const { data: track, error: trackErr } = await adminService
    .from("tracks")
    .insert({
      slug: `${runTag}-track`,
      title_ar: "مسار اختبار RLS",
      status: "published",
      is_demo: true,
    })
    .select("id")
    .single();
  if (trackErr || !track) throw trackErr;
  trackId = track.id;

  const { data: courses, error: courseErr } = await adminService
    .from("courses")
    .insert([
      {
        track_id: trackId,
        teacher_id: teacherA.id,
        slug: `${runTag}-course-a`,
        title_ar: "دورة المعلم أ",
        status: "published",
        is_free: false,
        price_cents: 10000,
      },
      {
        track_id: trackId,
        teacher_id: teacherB.id,
        slug: `${runTag}-course-b`,
        title_ar: "دورة المعلم ب",
        status: "published",
        is_free: false,
        price_cents: 20000,
      },
    ])
    .select("id, slug");
  if (courseErr || !courses || courses.length < 2) throw courseErr;
  courseAId = courses.find((c) => c.slug.endsWith("-course-a"))!.id;
  courseBId = courses.find((c) => c.slug.endsWith("-course-b"))!.id;

  const { data: modB, error: modErr } = await adminService
    .from("modules")
    .insert({ course_id: courseBId, title_ar: "وحدة ب", sort_order: 1 })
    .select("id")
    .single();
  if (modErr || !modB) throw modErr;
  moduleBId = modB.id;

  const { data: lesB, error: lesErr } = await adminService
    .from("lessons")
    .insert({
      module_id: moduleBId,
      course_id: courseBId,
      title_ar: "درس مدفوع ب",
      lesson_type: "video",
      content_html: "<p>محتوى مدفوع خاص</p>",
      is_free_preview: false,
      status: "published",
      sort_order: 1,
    })
    .select("id")
    .single();
  if (lesErr || !lesB) throw lesErr;
  lessonBPaidId = lesB.id;

  // Enroll studentB in courseB (studentA is NOT enrolled in courseB)
  const { error: enrErr } = await adminService.from("enrollments").insert({
    user_id: studentB.id,
    course_id: courseBId,
    source: "manual_grant",
    status: "active",
  });
  if (enrErr) throw enrErr;

  const { error: progErr } = await adminService.from("progress").insert({
    user_id: studentB.id,
    course_id: courseBId,
    lesson_id: lessonBPaidId,
    watched_seconds: 120,
    completed: false,
  });
  if (progErr) throw progErr;

  const { data: ordB, error: ordErr } = await adminService
    .from("orders")
    .insert({
      order_number: `ORD-${runTag}`,
      user_id: studentB.id,
      course_id: courseBId,
      subtotal_cents: 20000,
      discount_cents: 0,
      total_cents: 20000,
      status: "paid",
    })
    .select("id")
    .single();
  if (ordErr || !ordB) throw ordErr;
  orderBId = ordB.id;

  // Private storage assets (valid PDF + WebM headers matching hardened bucket MIME limits)
  paidStoragePath = `${runTag}/paid-lesson.pdf`;
  recitationStoragePath = `${studentB.id}/${runTag}-recit.webm`;

  const { error: paidUpErr } = await adminService.storage
    .from("lesson-media")
    .upload(paidStoragePath, Buffer.from("%PDF-1.4\npaid-content"), {
      contentType: "application/pdf",
      upsert: true,
    });
  if (paidUpErr) throw paidUpErr;

  const { error: recUpErr } = await adminService.storage
    .from("recitations")
    .upload(
      recitationStoragePath,
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]),
      {
        contentType: "audio/webm",
        upsert: true,
      }
    );
  if (recUpErr) throw recUpErr;

  const { data: mediaRow, error: mediaErr } = await adminService
    .from("media_assets")
    .insert({
      bucket: "lesson-media",
      storage_path: paidStoragePath,
      file_name: "paid-lesson.pdf",
      mime_type: "application/pdf",
      size_bytes: 21,
      status: "ready",
      uploaded_by: teacherB.id,
    })
    .select("id")
    .single();
  if (mediaErr || !mediaRow) throw mediaErr;
  mediaAssetPaidId = mediaRow.id;

  // Phase 2b fixtures: draft track, draft course, draft lesson in enrolled courseB,
  // paid lesson in draft course (enrolled studentB), and pending media asset.
  const { data: dTrack, error: dTrackErr } = await adminService
    .from("tracks")
    .insert({
      slug: `${runTag}-draft-track`,
      title_ar: "مسار مسودة RLS",
      status: "draft",
      is_demo: true,
    })
    .select("id")
    .single();
  if (dTrackErr || !dTrack) throw dTrackErr;
  draftTrackId = dTrack.id;

  const { data: dCourse, error: dCourseErr } = await adminService
    .from("courses")
    .insert({
      track_id: trackId,
      teacher_id: teacherB.id,
      slug: `${runTag}-draft-course`,
      title_ar: "دورة مسودة ب",
      status: "draft",
      is_free: false,
      price_cents: 15000,
    })
    .select("id")
    .single();
  if (dCourseErr || !dCourse) throw dCourseErr;
  draftCourseId = dCourse.id;

  const { error: enrDraftErr } = await adminService.from("enrollments").insert({
    user_id: studentB.id,
    course_id: draftCourseId,
    source: "manual_grant",
    status: "active",
  });
  if (enrDraftErr) throw enrDraftErr;

  const { data: dMod, error: dModErr } = await adminService
    .from("modules")
    .insert({
      course_id: draftCourseId,
      title_ar: "وحدة دورة مسودة",
      sort_order: 1,
    })
    .select("id")
    .single();
  if (dModErr || !dMod) throw dModErr;
  draftModuleId = dMod.id;

  const { data: dLessonB, error: dLesBErr } = await adminService
    .from("lessons")
    .insert({
      module_id: moduleBId,
      course_id: courseBId,
      slug: `${runTag}-draft-lesson-b`,
      title_ar: "درس مسودة في دورة منشورة",
      lesson_type: "article",
      content_html: "<p>مسودة سرية</p>",
      is_free_preview: false,
      status: "draft",
      sort_order: 2,
    })
    .select("id")
    .single();
  if (dLesBErr || !dLessonB) throw dLesBErr;
  draftLessonInCourseBId = dLessonB.id;

  const { data: pLesDraftCourse, error: pLesDraftErr } = await adminService
    .from("lessons")
    .insert({
      module_id: draftModuleId,
      course_id: draftCourseId,
      slug: `${runTag}-paid-in-draft-course`,
      title_ar: "درس غير مجاني في دورة غير منشورة",
      lesson_type: "article",
      content_html: "<p>محتوى غير منشور بعد</p>",
      is_free_preview: false,
      status: "published",
      sort_order: 1,
    })
    .select("id")
    .single();
  if (pLesDraftErr || !pLesDraftCourse) throw pLesDraftErr;
  paidLessonInDraftCourseId = pLesDraftCourse.id;

  const { data: pMedia, error: pMediaErr } = await adminService
    .from("media_assets")
    .insert({
      bucket: "public-assets",
      storage_path: `${runTag}/pending-check.png`,
      file_name: "pending-check.png",
      mime_type: "image/png",
      size_bytes: 128,
      status: "pending",
      uploaded_by: adminUser.id,
    })
    .select("id")
    .single();
  if (pMediaErr || !pMedia) throw pMediaErr;
  pendingMediaId = pMedia.id;

  // Phase 2c-1 fixtures: published quiz & draft quiz on courseB + questions + options
  const [{ data: qPub, error: qPubErr }, { data: qDraft, error: qDraftErr }] =
    await Promise.all([
      adminService
        .from("quizzes")
        .insert({
          course_id: courseBId,
          lesson_id: lessonBPaidId,
          title_ar: "اختبار منشور ب",
          pass_percentage: 70,
          status: "published",
        })
        .select("id")
        .single(),
      adminService
        .from("quizzes")
        .insert({
          course_id: courseBId,
          lesson_id: lessonBPaidId,
          title_ar: "اختبار مسودة ب",
          pass_percentage: 70,
          status: "draft",
        })
        .select("id")
        .single(),
    ]);
  if (qPubErr || !qPub) throw qPubErr;
  if (qDraftErr || !qDraft) throw qDraftErr;
  pubQuizId = qPub.id;
  draftQuizId = qDraft.id;

  const [
    { data: quPub, error: quPubErr },
    { data: quDraft, error: quDraftErr },
  ] = await Promise.all([
    adminService
      .from("questions")
      .insert({
        quiz_id: pubQuizId,
        question_type: "mcq",
        prompt_ar: "ما حكم النون الساكنة عند الباء؟",
        ayah_ref: {
          surah: 2,
          from_ayah: 255,
          to_ayah: 255,
          surah_name_ar: "البقرة",
        },
        points: 2,
        sort_order: 1,
      })
      .select("id")
      .single(),
    adminService
      .from("questions")
      .insert({
        quiz_id: draftQuizId,
        question_type: "mcq",
        prompt_ar: "سؤال مسودة لا يُرى للطالب",
        points: 1,
        sort_order: 1,
      })
      .select("id")
      .single(),
  ]);
  if (quPubErr || !quPub) throw quPubErr;
  if (quDraftErr || !quDraft) throw quDraftErr;
  pubQuestionId = quPub.id;
  draftQuestionId = quDraft.id;

  const { error: optsErr } = await adminService.from("options").insert([
    {
      question_id: pubQuestionId,
      label_ar: "الإقلاب",
      is_correct: true,
      sort_order: 1,
    },
    {
      question_id: pubQuestionId,
      label_ar: "الإظهار",
      is_correct: false,
      sort_order: 2,
    },
    {
      question_id: draftQuestionId,
      label_ar: "خيار مسودة",
      is_correct: true,
      sort_order: 1,
    },
  ]);
  if (optsErr) throw optsErr;

  // Phase 2c-2 fixtures: live_sessions, bookings, posts, faqs, testimonials
  const nowMs = Date.now();
  const [{ data: sessNear, error: snErr }, { data: sessFar, error: sfErr }] =
    await Promise.all([
      adminService
        .from("live_sessions")
        .insert({
          teacher_id: teacherB.id,
          course_id: null,
          title_ar: "حلقة قريبة محمية RLS",
          starts_at: new Date(nowMs + 5 * 60_000).toISOString(),
          ends_at: new Date(nowMs + 55 * 60_000).toISOString(),
          meeting_provider: "google_meet",
          meeting_url: "https://meet.google.com/rls-near-secret",
          status: "scheduled",
        })
        .select("id")
        .single(),
      adminService
        .from("live_sessions")
        .insert({
          teacher_id: teacherB.id,
          course_id: courseBId,
          title_ar: "حلقة مستقبلية محمية RLS",
          starts_at: new Date(nowMs + 3 * 3600_000).toISOString(),
          ends_at: new Date(nowMs + 4 * 3600_000).toISOString(),
          meeting_provider: "zoom",
          meeting_url: "https://zoom.us/j/999888777",
          status: "scheduled",
        })
        .select("id")
        .single(),
    ]);
  if (snErr || !sessNear) throw snErr;
  if (sfErr || !sessFar) throw sfErr;
  liveSessionNearId = sessNear.id;
  liveSessionFarId = sessFar.id;

  const { error: bookErr } = await adminService.from("bookings").insert([
    {
      session_id: liveSessionNearId,
      user_id: studentA.id,
      status: "confirmed",
    },
    {
      session_id: liveSessionFarId,
      user_id: studentB.id,
      status: "confirmed",
    },
  ]);
  if (bookErr) throw bookErr;

  const [{ data: pPub }, { data: pDraft }, { data: pSched }] =
    await Promise.all([
      adminService
        .from("posts")
        .insert({
          slug: `${runTag}-pub-post`,
          title_ar: "مقال منشور RLS",
          body_html: "<p>نص تعليمي</p>",
          status: "published",
          published_at: new Date(nowMs - 60_000).toISOString(),
        })
        .select("id")
        .single(),
      adminService
        .from("posts")
        .insert({
          slug: `${runTag}-draft-post`,
          title_ar: "مقال مسودة RLS",
          body_html: "<p>مسودة</p>",
          status: "draft",
        })
        .select("id")
        .single(),
      adminService
        .from("posts")
        .insert({
          slug: `${runTag}-sched-post`,
          title_ar: "مقال مجدول RLS",
          body_html: "<p>مجدول</p>",
          status: "scheduled",
          published_at: new Date(nowMs + 3600_000).toISOString(),
        })
        .select("id")
        .single(),
    ]);
  pubPostId = pPub?.id ?? "";
  draftPostId = pDraft?.id ?? "";
  scheduledPostId = pSched?.id ?? "";

  const [{ data: fPub }, { data: fDraft }] = await Promise.all([
    adminService
      .from("faqs")
      .insert({
        question_ar: "سؤال شائع منشور RLS",
        answer_ar: "إجابة منشورة",
        status: "published",
      })
      .select("id")
      .single(),
    adminService
      .from("faqs")
      .insert({
        question_ar: "سؤال شائع مسودة RLS",
        answer_ar: "إجابة مسودة",
        status: "draft",
      })
      .select("id")
      .single(),
  ]);
  pubFaqId = fPub?.id ?? "";
  draftFaqId = fDraft?.id ?? "";

  const [{ data: tApp }, { data: tPend }, { data: tDraftApp }] =
    await Promise.all([
      adminService
        .from("testimonials")
        .insert({
          author_name_ar: "طالب معتمد RLS",
          quote_ar: "شهادة منشورة ومعتمدة",
          status: "published",
          approval_status: "approved",
        })
        .select("id")
        .single(),
      adminService
        .from("testimonials")
        .insert({
          author_name_ar: "طالب منتظر RLS",
          quote_ar: "شهادة بانتظار الاعتماد",
          status: "published",
          approval_status: "pending",
        })
        .select("id")
        .single(),
      adminService
        .from("testimonials")
        .insert({
          author_name_ar: "طالب مسودة RLS",
          quote_ar: "شهادة غير منشورة",
          status: "draft",
          approval_status: "approved",
        })
        .select("id")
        .single(),
    ]);
  approvedTestimId = tApp?.id ?? "";
  pendingTestimId = tPend?.id ?? "";
  draftApprovedTestimId = tDraftApp?.id ?? "";

  // Phase 2c-3 fixtures: courseA enrollment for teacherA isolation, coupon, contact_message, announcement, notification, email_template
  await adminService.from("enrollments").insert({
    user_id: studentA.id,
    course_id: courseAId,
    source: "manual_grant",
    status: "active",
    grant_reason: "اختبار نطاق المعلم",
  });

  const [
    { data: cpn },
    { data: cm },
    { data: ann },
    { data: notif },
    { data: tpl },
  ] = await Promise.all([
    adminService
      .from("coupons")
      .insert({
        code: `RLS_${runTag.toUpperCase()}`,
        discount_type: "percent",
        discount_value: 20,
        is_active: true,
      })
      .select("id")
      .single(),
    adminService
      .from("contact_messages")
      .insert({
        name: "زائر اختبار",
        email: "visitor@example.invalid",
        subject: "استفسار RLS",
        message: "نص رسالة محمية",
      })
      .select("id")
      .single(),
    adminService
      .from("announcements")
      .insert({
        title_ar: "إعلان مسودة RLS",
        body_ar: "لا يُرى للطلاب",
        status: "draft",
      })
      .select("id")
      .single(),
    adminService
      .from("notifications")
      .insert({
        user_id: studentB.id,
        title_ar: "إشعار خاص بـ B",
        body_ar: "محتوى إشعار خاص",
      })
      .select("id")
      .single(),
    adminService
      .from("email_templates")
      .insert({
        template_key: `rls_tpl_${runTag}`,
        subject_ar: "قالب اختبار RLS",
        body_html: "<p>مرحباً</p>",
      })
      .select("id")
      .single(),
  ]);
  couponTestId = cpn?.id ?? "";
  contactMsgTestId = cm?.id ?? "";
  announcementDraftId = ann?.id ?? "";
  notificationBId = notif?.id ?? "";
  emailTplTestId = tpl?.id ?? "";
  if (emailTplTestId) {
    await adminService.from("email_template_versions").insert({
      template_id: emailTplTestId,
      template_key: `rls_tpl_${runTag}`,
      version_number: 1,
      subject_ar: "قالب اختبار RLS",
      body_html: "<p>مرحباً</p>",
    });
  }

  // Phase 3a fixtures: pending order for studentA, receipt for studentB in payment-receipts, disabled payment method
  receiptBStoragePath = `${studentB.id}/${runTag}-receipt.png`;
  await adminService.storage
    .from("payment-receipts")
    .upload(
      receiptBStoragePath,
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      { contentType: "image/png", upsert: true }
    );

  const [{ data: ordPendingA }, { data: recB }, { data: disMethod }] =
    await Promise.all([
      adminService
        .from("orders")
        .insert({
          order_number: `ITQ-RLS-${runTag}`,
          user_id: studentA.id,
          course_id: courseBId,
          subtotal_cents: 20000,
          discount_cents: 0,
          total_cents: 20000,
          currency: "EGP",
          payment_provider: "manual",
          status: "pending",
        })
        .select("id")
        .single(),
      adminService
        .from("manual_payment_receipts")
        .insert({
          order_id: orderBId,
          user_id: studentB.id,
          bucket: "payment-receipts",
          storage_path: receiptBStoragePath,
          file_name: "receipt.png",
          mime_type: "image/png",
          size_bytes: 8,
          upload_status: "ready",
          review_status: "pending_review",
        })
        .select("id")
        .single(),
      adminService
        .from("payment_methods")
        .insert({
          code: `rls_disabled_${runTag}`,
          provider: "manual",
          name_ar: "وسيلة معطلة RLS",
          name_en: "Disabled RLS Method",
          is_enabled: false,
        })
        .select("id")
        .single(),
    ]);
  pendingOrderAId = ordPendingA?.id ?? "";
  receiptBId = recB?.id ?? "";
  disabledMethodId = disMethod?.id ?? "";
});

afterAll(async () => {
  // Clean up storage objects, DB records, and throwaway auth users
  if (paidStoragePath) {
    await adminService.storage.from("lesson-media").remove([paidStoragePath]);
  }
  if (recitationStoragePath) {
    await adminService.storage
      .from("recitations")
      .remove([recitationStoragePath]);
  }
  if (mediaAssetPaidId) {
    await adminService.from("media_assets").delete().eq("id", mediaAssetPaidId);
  }
  const sessionIds = [liveSessionNearId, liveSessionFarId].filter(Boolean);
  if (sessionIds.length > 0) {
    await adminService.from("live_sessions").delete().in("id", sessionIds);
  }
  const postIds = [pubPostId, draftPostId, scheduledPostId].filter(Boolean);
  if (postIds.length > 0) {
    await adminService.from("posts").delete().in("id", postIds);
  }
  const faqIds = [pubFaqId, draftFaqId].filter(Boolean);
  if (faqIds.length > 0) {
    await adminService.from("faqs").delete().in("id", faqIds);
  }
  const testimIds = [
    approvedTestimId,
    pendingTestimId,
    draftApprovedTestimId,
  ].filter(Boolean);
  if (testimIds.length > 0) {
    await adminService.from("testimonials").delete().in("id", testimIds);
  }
  if (couponTestId) {
    await adminService.from("coupons").delete().eq("id", couponTestId);
  }
  if (contactMsgTestId) {
    await adminService
      .from("contact_messages")
      .delete()
      .eq("id", contactMsgTestId);
  }
  if (announcementDraftId) {
    await adminService
      .from("announcements")
      .delete()
      .eq("id", announcementDraftId);
  }
  if (notificationBId) {
    await adminService.from("notifications").delete().eq("id", notificationBId);
  }
  if (emailTplTestId) {
    await adminService
      .from("email_templates")
      .delete()
      .eq("id", emailTplTestId);
  }
  if (pendingMediaId) {
    await adminService.from("media_assets").delete().eq("id", pendingMediaId);
  }
  if (receiptBStoragePath) {
    await adminService.storage
      .from("payment-receipts")
      .remove([receiptBStoragePath]);
  }
  if (receiptBId) {
    await adminService
      .from("manual_payment_receipts")
      .delete()
      .eq("id", receiptBId);
  }
  if (pendingOrderAId) {
    await adminService.from("orders").delete().eq("id", pendingOrderAId);
  }
  if (disabledMethodId) {
    await adminService
      .from("payment_methods")
      .delete()
      .eq("id", disabledMethodId);
  }
  if (orderBId) {
    await adminService.from("orders").delete().eq("id", orderBId);
  }
  if (draftCourseId) {
    await adminService.from("courses").delete().eq("id", draftCourseId);
  }
  if (courseAId) {
    await adminService.from("courses").delete().eq("id", courseAId);
  }
  if (courseBId) {
    await adminService.from("courses").delete().eq("id", courseBId);
  }
  if (draftTrackId) {
    await adminService.from("tracks").delete().eq("id", draftTrackId);
  }
  if (trackId) {
    await adminService.from("tracks").delete().eq("id", trackId);
  }

  const userIds = [
    studentA?.id,
    studentB?.id,
    teacherA?.id,
    teacherB?.id,
    adminUser?.id,
    financeUser?.id,
    superAdminUser?.id,
  ].filter((id): id is string => Boolean(id));

  for (const uid of userIds) {
    await adminService.auth.admin.deleteUser(uid);
  }
});

describe("Supabase RLS Security Suite", () => {
  it("prevents student A from reading student B profile, progress, and orders", async () => {
    const { data: profB } = await studentA.client
      .from("profiles")
      .select("id, full_name")
      .eq("id", studentB.id);
    expect(profB ?? []).toHaveLength(0);

    const { data: progB } = await studentA.client
      .from("progress")
      .select("id, watched_seconds")
      .eq("user_id", studentB.id);
    expect(progB ?? []).toHaveLength(0);

    const { data: ordB } = await studentA.client
      .from("orders")
      .select("id, total_cents")
      .eq("user_id", studentB.id);
    expect(ordB ?? []).toHaveLength(0);
  });

  it("prevents unenrolled student A from reading paid lessons, media_assets, and private storage buckets", async () => {
    const { data: paidLesson } = await studentA.client
      .from("lessons")
      .select("id, content_html")
      .eq("id", lessonBPaidId);
    expect(paidLesson ?? []).toHaveLength(0);

    // Enrolled student B CAN read the paid lesson
    const { data: enrolledLesson } = await studentB.client
      .from("lessons")
      .select("id, content_html")
      .eq("id", lessonBPaidId);
    expect(enrolledLesson).toHaveLength(1);

    const { data: paidMedia } = await studentA.client
      .from("media_assets")
      .select("id, storage_path")
      .eq("id", mediaAssetPaidId);
    expect(paidMedia ?? []).toHaveLength(0);

    const { data: dlPaid, error: dlPaidErr } = await studentA.client.storage
      .from("lesson-media")
      .download(paidStoragePath);
    expect(dlPaid).toBeNull();
    expect(dlPaidErr).not.toBeNull();

    const { data: signPaid, error: signPaidErr } = await studentA.client.storage
      .from("lesson-media")
      .createSignedUrl(paidStoragePath, 60);
    expect(signPaid).toBeNull();
    expect(signPaidErr).not.toBeNull();

    const { data: dlRecit, error: dlRecitErr } = await studentA.client.storage
      .from("recitations")
      .download(recitationStoragePath);
    expect(dlRecit).toBeNull();
    expect(dlRecitErr).not.toBeNull();
  });

  it("prevents teacher A from editing or deleting teacher B courses, modules, or lessons", async () => {
    const { data: updCourse } = await teacherA.client
      .from("courses")
      .update({ title_ar: "اختراق" })
      .eq("id", courseBId)
      .select("id");
    expect(updCourse ?? []).toHaveLength(0);

    const { data: delCourse } = await teacherA.client
      .from("courses")
      .delete()
      .eq("id", courseBId)
      .select("id");
    expect(delCourse ?? []).toHaveLength(0);

    const { data: updLesson } = await teacherA.client
      .from("lessons")
      .update({ title_ar: "اختراق درس" })
      .eq("id", lessonBPaidId)
      .select("id");
    expect(updLesson ?? []).toHaveLength(0);
  });

  it("blocks anon and every authenticated role (including admin and super_admin) from writing Quran tables", async () => {
    const anonClient = makeClient();
    const actors: Array<{ name: string; client: SupabaseClient }> = [
      { name: "anon", client: anonClient },
      { name: "student", client: studentA.client },
      { name: "teacher", client: teacherA.client },
      { name: "admin", client: adminUser.client },
      { name: "super_admin", client: superAdminUser.client },
    ];

    for (const actor of actors) {
      const { error: surahIns } = await actor.client.from("surahs").insert({
        number: 115,
        name_ar: "اختبار",
        name_uthmani: "اختبار",
        name_en: "Test",
        revelation_place: "makkah",
        ayah_count: 1,
        bismillah_pre: true,
        page_start: 1,
        page_end: 1,
      });
      expect(surahIns, `${actor.name} insert surahs`).not.toBeNull();

      const { data: surahUpd } = await actor.client
        .from("surahs")
        .update({ name_ar: "معدل" })
        .eq("number", 1)
        .select("number");
      expect(surahUpd ?? [], `${actor.name} update surahs`).toHaveLength(0);

      const { data: ayahUpd } = await actor.client
        .from("ayahs")
        .update({ text_uthmani: "تعديل" })
        .eq("id", 1)
        .select("id");
      expect(ayahUpd ?? [], `${actor.name} update ayahs`).toHaveLength(0);

      const { error: layoutIns } = await actor.client
        .from("mushaf_layout_lines")
        .insert({
          edition_slug: "hafs-default",
          page_number: 604,
          line_number: 25,
          line_type: "ayah",
        });
      expect(
        layoutIns,
        `${actor.name} insert mushaf_layout_lines`
      ).not.toBeNull();

      const { error: recIns } = await actor.client.from("reciters").insert({
        slug: `${runTag}-${actor.name}`,
        name_ar: "قارئ اختبار",
        style_ar: "مرتل",
        source_provider: "everyayah",
        source_id: "test",
        audio_base_url: "https://example.invalid",
      });
      expect(recIns, `${actor.name} insert reciters`).not.toBeNull();

      const { data: audioDelData } = await actor.client
        .from("ayah_audio")
        .delete()
        .neq("id", "00000000-0000-0000-0000-000000000000")
        .select("id");
      expect(
        audioDelData ?? [],
        `${actor.name} delete ayah_audio`
      ).toHaveLength(0);

      const { data: audioUpd } = await actor.client
        .from("ayah_audio")
        .update({ audio_url: "https://evil.invalid" })
        .neq("id", "00000000-0000-0000-0000-000000000000")
        .select("id");
      expect(audioUpd ?? [], `${actor.name} update ayah_audio`).toHaveLength(0);
    }
  });

  it("allows only super_admin to impersonate and blocks role self-escalation by any user", async () => {
    const anonClient = makeClient();

    const { data: anonImp } = await anonClient.rpc("auth_has_permission", {
      p_perm_key: "users.impersonate",
    });
    expect(anonImp).toBe(false);

    const { data: stuImp } = await studentA.client.rpc("auth_has_permission", {
      p_perm_key: "users.impersonate",
    });
    expect(stuImp).toBe(false);

    const { data: teaImp } = await teacherA.client.rpc("auth_has_permission", {
      p_perm_key: "users.impersonate",
    });
    expect(teaImp).toBe(false);

    const { data: admImp } = await adminUser.client.rpc("auth_has_permission", {
      p_perm_key: "users.impersonate",
    });
    expect(admImp).toBe(false);

    const { data: supImp } = await superAdminUser.client.rpc(
      "auth_has_permission",
      {
        p_perm_key: "users.impersonate",
      }
    );
    expect(supImp).toBe(true);

    // Student cannot escalate own role_id or is_teacher
    const { error: stuEsc } = await studentA.client
      .from("profiles")
      .update({ role_id: roleIds["super_admin"] })
      .eq("id", studentA.id);
    expect(stuEsc).not.toBeNull();

    // Admin CANNOT escalate themselves (or promote another user) to super_admin!
    const { error: admEsc } = await adminUser.client
      .from("profiles")
      .update({ role_id: roleIds["super_admin"] })
      .eq("id", adminUser.id);
    expect(admEsc).not.toBeNull();

    const { error: admPromoteErr } = await adminUser.client
      .from("profiles")
      .update({ role_id: roleIds["super_admin"] })
      .eq("id", studentA.id);
    expect(admPromoteErr).not.toBeNull();
  });

  it("blocks anon from site_settings and makes audit_log immutable for all roles including service_role", async () => {
    const anonClient = makeClient();
    const { data: settingsData } = await anonClient
      .from("site_settings")
      .select("smtp_config");
    expect(settingsData ?? []).toHaveLength(0);

    const { data: inserted, error: insertErr } = await adminService
      .from("audit_log")
      .insert({
        action: "rls_test",
        entity_type: "system",
        entity_id: runTag,
      })
      .select("id")
      .single();

    expect(insertErr).toBeNull();
    expect(inserted?.id).toBeTruthy();
    auditTestId = inserted!.id;

    // Even service_role cannot update or delete audit_log
    const { error: updErr } = await adminService
      .from("audit_log")
      .update({ action: "tampered" })
      .eq("id", auditTestId);
    expect(updErr).not.toBeNull();

    const { error: delErr } = await adminService
      .from("audit_log")
      .delete()
      .eq("id", auditTestId);
    expect(delErr).not.toBeNull();

    // Super admin cannot delete or update audit_log (0 rows affected + row remains intact)
    const { data: supDelRows } = await superAdminUser.client
      .from("audit_log")
      .delete()
      .eq("id", auditTestId)
      .select("id");
    expect(supDelRows ?? []).toHaveLength(0);

    const { data: supUpdRows } = await superAdminUser.client
      .from("audit_log")
      .update({ action: "tampered_by_super" })
      .eq("id", auditTestId)
      .select("id");
    expect(supUpdRows ?? []).toHaveLength(0);

    // Confirm row is still intact with original action
    const { data: intact } = await adminService
      .from("audit_log")
      .select("id, action")
      .eq("id", auditTestId)
      .single();
    expect(intact?.action).toBe("rls_test");
  });

  it("enforces Phase 2a RBAC boundaries on roles, system roles, site_settings, and audit_log inserts", async () => {
    // 1. Admin (without roles.manage) cannot create custom roles or modify role_permissions
    const { error: admRoleIns } = await adminUser.client.from("roles").insert({
      slug: `${runTag}_admin_custom`,
      name_ar: "دور غير مصرح",
      name_en: "Unauthorized",
      is_system: false,
    });
    expect(admRoleIns).not.toBeNull();

    // 2. Super admin CAN create and soft-delete custom roles, but CANNOT delete or alter slug of system roles
    const { data: customRole, error: supRoleErr } = await superAdminUser.client
      .from("roles")
      .insert({
        slug: `${runTag}_reviewer`,
        name_ar: "مراجع",
        name_en: "Reviewer",
        is_system: false,
      })
      .select("id")
      .single();
    expect(supRoleErr).toBeNull();
    expect(customRole?.id).toBeTruthy();

    // System role protection trigger blocks deleting or renaming slug of 'student'
    const { error: sysDelErr } = await adminService
      .from("roles")
      .delete()
      .eq("id", roleIds["student"]!);
    expect(sysDelErr).not.toBeNull();

    const { error: sysSoftDelErr } = await adminService
      .from("roles")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", roleIds["student"]!);
    expect(sysSoftDelErr).not.toBeNull();

    // Clean up throwaway custom role
    if (customRole?.id) {
      await adminService.from("roles").delete().eq("id", customRole.id);
    }

    // 3. Student cannot mutate site_settings and cannot spam audit_log directly
    const { data: stuSettingsUpd } = await studentA.client
      .from("site_settings")
      .update({ platform_name_ar: "اختراق" })
      .eq("id", 1)
      .select("id");
    expect(stuSettingsUpd ?? []).toHaveLength(0);

    const { error: stuAuditIns } = await studentA.client
      .from("audit_log")
      .insert({
        actor_id: studentA.id,
        action: "forged_audit",
        entity_type: "profiles",
      });
    expect(stuAuditIns).not.toBeNull();

    // 4. Student cannot read audit_log
    const { data: stuAuditRead } = await studentA.client
      .from("audit_log")
      .select("id")
      .limit(5);
    expect(stuAuditRead ?? []).toHaveLength(0);
  });

  it("enforces Phase 2b draft/archived visibility and lessons_paywall_read boundaries", async () => {
    const anonClient = makeClient();

    // 1. Anon and students cannot read draft tracks or draft courses
    const { data: anonDraftTrack } = await anonClient
      .from("tracks")
      .select("id")
      .eq("id", draftTrackId);
    expect(anonDraftTrack ?? []).toHaveLength(0);

    const { data: stuDraftCourse } = await studentB.client
      .from("courses")
      .select("id")
      .eq("id", draftCourseId);
    expect(stuDraftCourse ?? []).toHaveLength(0);

    // 2. Pending public-assets row is hidden from anon/students
    const { data: stuPendingMedia } = await studentA.client
      .from("media_assets")
      .select("id")
      .eq("id", pendingMediaId);
    expect(stuPendingMedia ?? []).toHaveLength(0);

    // 3. Enrolled student B CANNOT read a draft lesson inside course B (where student B IS enrolled)
    const { data: enrolledDraftLesson } = await studentB.client
      .from("lessons")
      .select("id, content_html")
      .eq("id", draftLessonInCourseBId);
    expect(enrolledDraftLesson ?? []).toHaveLength(0);

    // 4. Enrolled student B CANNOT read a non-free lesson inside an unpublished (draft) course
    const { data: enrolledUnpublishedCourseLesson } = await studentB.client
      .from("lessons")
      .select("id, content_html")
      .eq("id", paidLessonInDraftCourseId);
    expect(enrolledUnpublishedCourseLesson ?? []).toHaveLength(0);

    // 5. Course teacher B and permissioned admin CAN read those drafts
    const { data: teacherDraftLesson } = await teacherB.client
      .from("lessons")
      .select("id")
      .eq("id", draftLessonInCourseBId);
    expect(teacherDraftLesson).toHaveLength(1);

    const { data: adminDraftTrack } = await adminUser.client
      .from("tracks")
      .select("id")
      .eq("id", draftTrackId);
    expect(adminDraftTrack).toHaveLength(1);
  });

  it("blocks unauthorized content/media writes and blocks SVG uploads in public-assets", async () => {
    // Student cannot insert tracks, courses, modules, lessons, or media_assets
    const { error: stuTrackIns } = await studentA.client.from("tracks").insert({
      slug: `${runTag}-unauth-track`,
      title_ar: "مسار غير مصرح",
    });
    expect(stuTrackIns).not.toBeNull();

    const { error: stuCourseIns } = await studentA.client
      .from("courses")
      .insert({
        track_id: trackId,
        teacher_id: studentA.id,
        slug: `${runTag}-unauth-course`,
        title_ar: "دورة غير مصرحة",
      });
    expect(stuCourseIns).not.toBeNull();

    const { error: stuLessonIns } = await studentA.client
      .from("lessons")
      .insert({
        course_id: courseBId,
        module_id: moduleBId,
        slug: `${runTag}-unauth-lesson`,
        title_ar: "درس غير مصرح",
      });
    expect(stuLessonIns).not.toBeNull();

    const { error: stuMediaIns } = await studentA.client
      .from("media_assets")
      .insert({
        bucket: "public-assets",
        storage_path: `${runTag}/forged.png`,
        file_name: "forged.png",
        mime_type: "image/png",
        size_bytes: 10,
        status: "ready",
        uploaded_by: studentA.id,
      });
    expect(stuMediaIns).not.toBeNull();

    // SVG is rejected by public-assets Storage bucket configuration
    const { error: svgErr } = await adminService.storage
      .from("public-assets")
      .upload(`${runTag}/xss.svg`, Buffer.from("<svg></svg>"), {
        contentType: "image/svg+xml",
        upsert: true,
      });
    expect(svgErr).not.toBeNull();
  });

  it("protects quiz answer keys on options while scoping student_quiz_options_view and draft quizzes", async () => {
    const anonClient = makeClient();

    // 1. Enrolled student B CANNOT read raw public.options (is_correct / blank_answer / correct_order)
    const { data: enrolledRawOpts } = await studentB.client
      .from("options")
      .select("id, label_ar, is_correct")
      .eq("question_id", pubQuestionId);
    expect(enrolledRawOpts ?? []).toHaveLength(0);

    // 2. Unenrolled student A CANNOT read raw options OR student_quiz_options_view
    const { data: unenrolledViewOpts } = await studentA.client
      .from("student_quiz_options_view")
      .select("id, question_id, label_ar, sort_order")
      .eq("question_id", pubQuestionId);
    expect(unenrolledViewOpts ?? []).toHaveLength(0);

    // 3. Anon CANNOT read student_quiz_options_view
    const { data: anonViewOpts, error: anonViewErr } = await anonClient
      .from("student_quiz_options_view")
      .select("id, label_ar")
      .eq("question_id", pubQuestionId);
    expect(Boolean(anonViewErr) || (anonViewOpts ?? []).length === 0).toBe(
      true
    );

    // 4. Enrolled student B CAN read student_quiz_options_view for published quiz without answer columns
    const { data: enrolledViewOpts, error: enrolledViewErr } =
      await studentB.client
        .from("student_quiz_options_view")
        .select("id, question_id, label_ar, sort_order")
        .eq("question_id", pubQuestionId)
        .order("sort_order", { ascending: true });
    expect(enrolledViewErr).toBeNull();
    expect(enrolledViewOpts).toHaveLength(2);
    expect(Object.keys(enrolledViewOpts?.[0] ?? {}).sort()).toEqual([
      "id",
      "label_ar",
      "question_id",
      "sort_order",
    ]);

    // 5. Enrolled student B CANNOT read draft quiz, draft question, or draft options via view
    const { data: stuDraftQuiz } = await studentB.client
      .from("quizzes")
      .select("id")
      .eq("id", draftQuizId);
    expect(stuDraftQuiz ?? []).toHaveLength(0);

    const { data: stuDraftQuestion } = await studentB.client
      .from("questions")
      .select("id")
      .eq("id", draftQuestionId);
    expect(stuDraftQuestion ?? []).toHaveLength(0);

    const { data: stuDraftViewOpts } = await studentB.client
      .from("student_quiz_options_view")
      .select("id")
      .eq("question_id", draftQuestionId);
    expect(stuDraftViewOpts ?? []).toHaveLength(0);

    // 6. Course teacher B & admin (quizzes.read) CAN read raw options including is_correct
    const { data: teacherRawOpts } = await teacherB.client
      .from("options")
      .select("id, is_correct")
      .eq("question_id", pubQuestionId);
    expect(teacherRawOpts).toHaveLength(2);

    const { data: adminRawOpts } = await adminUser.client
      .from("options")
      .select("id, is_correct")
      .eq("question_id", pubQuestionId);
    expect(adminRawOpts).toHaveLength(2);

    // 7. Student cannot write quizzes, questions, or options
    const { error: stuQuizIns } = await studentB.client.from("quizzes").insert({
      course_id: courseBId,
      title_ar: "اختبار مزيف",
    });
    expect(stuQuizIns).not.toBeNull();
  });

  it("enforces live_sessions meeting_url confidentiality (RLS + join window + teacher ownership)", async () => {
    const anonClient = makeClient();

    // 1. Anon and students CANNOT query raw live_sessions directly (protects meeting_url)
    const { data: anonRaw } = await anonClient
      .from("live_sessions")
      .select("id, meeting_url")
      .eq("id", liveSessionNearId);
    expect(anonRaw ?? []).toHaveLength(0);

    const { data: bookedStuRaw } = await studentA.client
      .from("live_sessions")
      .select("id, meeting_url")
      .eq("id", liveSessionNearId);
    expect(bookedStuRaw ?? []).toHaveLength(0);

    // 2. public_live_sessions_view exposes schedule metadata but NEVER meeting_url
    const { data: viewRows } = await anonClient
      .from("public_live_sessions_view")
      .select("*")
      .eq("id", liveSessionNearId);
    expect(viewRows).toHaveLength(1);
    expect(
      Object.prototype.hasOwnProperty.call(viewRows?.[0] ?? {}, "meeting_url")
    ).toBe(false);

    // 3. Unbooked & unenrolled studentB CANNOT get link via RPC even inside time window
    const { data: unbookedLink } = await studentB.client.rpc(
      "get_session_meeting_link",
      { p_session_id: liveSessionNearId }
    );
    expect(unbookedLink).toBeNull();

    // 4. Booked & enrolled studentB CANNOT get link when outside 15m window (3h early)
    const { data: earlyLink } = await studentB.client.rpc(
      "get_session_meeting_link",
      { p_session_id: liveSessionFarId }
    );
    expect(earlyLink).toBeNull();

    // Temporarily enable live_sessions_enabled to verify window/ownership rules when ON
    const { data: prevSettings } = await adminService
      .from("site_settings")
      .select("visibility_registry")
      .eq("id", 1)
      .single();
    const prevReg = (prevSettings?.visibility_registry ?? {}) as Record<
      string,
      boolean
    >;

    try {
      await adminService
        .from("site_settings")
        .update({
          visibility_registry: { ...prevReg, live_sessions_enabled: true },
        })
        .eq("id", 1);

      // 5. Booked studentA CAN get link via RPC inside 15m window
      const { data: nearLink, error: nearErr } = await studentA.client.rpc(
        "get_session_meeting_link",
        { p_session_id: liveSessionNearId }
      );
      expect(nearErr).toBeNull();
      expect(nearLink).toBe("https://meet.google.com/rls-near-secret");

      // 6. Teacher B (owner) and admin (sessions.write) CAN read meeting link anytime
      const { data: ownerFarLink } = await teacherB.client.rpc(
        "get_session_meeting_link",
        { p_session_id: liveSessionFarId }
      );
      expect(ownerFarLink).toBe("https://zoom.us/j/999888777");

      const { data: adminLink } = await adminUser.client.rpc(
        "get_session_meeting_link",
        { p_session_id: liveSessionNearId }
      );
      expect(adminLink).toBe("https://meet.google.com/rls-near-secret");
    } finally {
      await adminService
        .from("site_settings")
        .update({ visibility_registry: prevReg })
        .eq("id", 1);
    }

    // 7. Teacher A CANNOT view or edit Teacher B's session
    const { data: teacherAUpd } = await teacherA.client
      .from("live_sessions")
      .update({ title_ar: "محاولة تعديل" })
      .eq("id", liveSessionNearId)
      .select("id");
    expect(teacherAUpd ?? []).toHaveLength(0);
  });

  it("hides unpublished/scheduled posts, draft FAQs, and unapproved testimonials from anon and students", async () => {
    const anonClient = makeClient();

    const [{ data: anonPosts }, { data: stuPosts }] = await Promise.all([
      anonClient
        .from("posts")
        .select("id")
        .in("id", [pubPostId, draftPostId, scheduledPostId]),
      studentA.client
        .from("posts")
        .select("id")
        .in("id", [pubPostId, draftPostId, scheduledPostId]),
    ]);
    expect((anonPosts ?? []).map((p) => p.id)).toEqual([pubPostId]);
    expect((stuPosts ?? []).map((p) => p.id)).toEqual([pubPostId]);

    const [{ data: anonFaqs }, { data: stuFaqs }] = await Promise.all([
      anonClient.from("faqs").select("id").in("id", [pubFaqId, draftFaqId]),
      studentA.client
        .from("faqs")
        .select("id")
        .in("id", [pubFaqId, draftFaqId]),
    ]);
    expect((anonFaqs ?? []).map((f) => f.id)).toEqual([pubFaqId]);
    expect((stuFaqs ?? []).map((f) => f.id)).toEqual([pubFaqId]);

    const [{ data: anonTestims }, { data: stuTestims }] = await Promise.all([
      anonClient
        .from("testimonials")
        .select("id")
        .in("id", [approvedTestimId, pendingTestimId, draftApprovedTestimId]),
      studentA.client
        .from("testimonials")
        .select("id")
        .in("id", [approvedTestimId, pendingTestimId, draftApprovedTestimId]),
    ]);
    expect((anonTestims ?? []).map((t) => t.id)).toEqual([approvedTestimId]);
    expect((stuTestims ?? []).map((t) => t.id)).toEqual([approvedTestimId]);
  });

  it("enforces Phase 2c-3 RLS on commerce, communication, email template versions, non-PII analytics RPCs, and teacher roster", async () => {
    const anonClient = makeClient();

    // 1. Commerce & Enrollments: studentA & anon cannot read coupons, studentB orders, or self-enroll
    const [{ data: stuCoupons }, { error: stuCpnIns }, { error: stuEnrIns }] =
      await Promise.all([
        studentA.client.from("coupons").select("id").eq("id", couponTestId),
        studentA.client.from("coupons").insert({
          code: `HACK_${runTag}`,
          discount_value: 99,
        }),
        studentA.client.from("enrollments").insert({
          user_id: studentA.id,
          course_id: courseBId,
          source: "manual_grant",
        }),
      ]);
    expect(stuCoupons ?? []).toHaveLength(0);
    expect(stuCpnIns).not.toBeNull();
    expect(stuEnrIns).not.toBeNull();

    // Admin with commerce.read/write can read coupons & orderBId
    const [{ data: admCoupons }, { data: admOrderB }] = await Promise.all([
      adminUser.client.from("coupons").select("id").eq("id", couponTestId),
      adminUser.client.from("orders").select("id").eq("id", orderBId),
    ]);
    expect(admCoupons).toHaveLength(1);
    expect(admOrderB).toHaveLength(1);

    // 2. Communication: studentA & anon cannot read contact_messages, email_templates, versions, studentB notification, or draft announcements
    const [
      { data: stuContact },
      { data: stuTpl },
      { data: stuTplVer },
      { data: stuNotifB },
      { data: anonAnn },
    ] = await Promise.all([
      studentA.client
        .from("contact_messages")
        .select("id")
        .eq("id", contactMsgTestId),
      studentA.client
        .from("email_templates")
        .select("id")
        .eq("id", emailTplTestId),
      studentA.client
        .from("email_template_versions")
        .select("id")
        .eq("template_id", emailTplTestId),
      studentA.client
        .from("notifications")
        .select("id")
        .eq("id", notificationBId),
      anonClient
        .from("announcements")
        .select("id")
        .eq("id", announcementDraftId),
    ]);
    expect(stuContact ?? []).toHaveLength(0);
    expect(stuTpl ?? []).toHaveLength(0);
    expect(stuTplVer ?? []).toHaveLength(0);
    expect(stuNotifB ?? []).toHaveLength(0);
    expect(anonAnn ?? []).toHaveLength(0);

    // Admin with communication.write CAN read inbox and template versions
    const { data: admTplVer } = await adminUser.client
      .from("email_template_versions")
      .select("id")
      .eq("template_id", emailTplTestId);
    expect(admTplVer).toHaveLength(1);

    // 3. Analytics RPCs: student & teacher forbidden; admin (analytics.read) succeeds with zero PII
    const [
      { error: stuAnErr },
      { error: tchAnErr },
      { data: admSummary, error: admAnErr },
    ] = await Promise.all([
      studentA.client.rpc("get_admin_analytics_summary", { p_days: 30 }),
      teacherA.client.rpc("get_admin_lesson_funnel", { p_limit: 5 }),
      adminUser.client.rpc("get_admin_analytics_summary", { p_days: 30 }),
    ]);
    expect(stuAnErr).not.toBeNull();
    expect(tchAnErr).not.toBeNull();
    expect(admAnErr).toBeNull();
    expect(typeof (admSummary as Record<string, unknown>)?.total_users).toBe(
      "number"
    );

    // 4. Teacher Roster RPC: teacherA sees ONLY courseA studentA, NEVER teacherB's studentB
    const [{ data: tchAStudents, error: tchAErr }, { data: stuRoster }] =
      await Promise.all([
        teacherA.client.rpc("get_teacher_enrolled_students"),
        studentA.client.rpc("get_teacher_enrolled_students"),
      ]);
    expect(tchAErr).toBeNull();
    expect(stuRoster ?? []).toHaveLength(0);
    const rosterRows = (tchAStudents ?? []) as Array<{
      course_id: string;
      student_id: string;
    }>;
    const tchACourseIds = rosterRows.map((r) => r.course_id);
    const tchAStudentIds = rosterRows.map((r) => r.student_id);
    expect(tchACourseIds).toContain(courseAId);
    expect(tchACourseIds).not.toContain(courseBId);
    expect(tchAStudentIds).not.toContain(studentB.id);
  });

  it("enforces Phase 3a payment RLS: isolates orders/receipts, blocks student self-pay/amount tampering, restricts approval to finance/admin", async () => {
    const anonClient = makeClient();

    // 1. Student A CANNOT read student B's receipt row or private receipt file
    const [{ data: stuReadRecB }, { data: stuSignRec, error: stuSignErr }] =
      await Promise.all([
        studentA.client
          .from("manual_payment_receipts")
          .select("id")
          .eq("id", receiptBId),
        studentA.client.storage
          .from("payment-receipts")
          .createSignedUrl(receiptBStoragePath, 60),
      ]);
    expect(stuReadRecB ?? []).toHaveLength(0);
    expect(Boolean(stuSignErr) || !stuSignRec?.signedUrl).toBe(true);

    // 2. Student A CANNOT insert orders, mark own pending order paid, or alter total_cents
    const [{ error: stuOrdIns }, { data: stuOrdUpd }, { data: stuOrdTamper }] =
      await Promise.all([
        studentA.client.from("orders").insert({
          order_number: `HACK-${runTag}`,
          user_id: studentA.id,
          course_id: courseBId,
          total_cents: 0,
          status: "paid",
        }),
        studentA.client
          .from("orders")
          .update({ status: "paid" })
          .eq("id", pendingOrderAId)
          .select("id"),
        studentA.client
          .from("orders")
          .update({ total_cents: 1 })
          .eq("id", pendingOrderAId)
          .select("id"),
      ]);
    expect(stuOrdIns).not.toBeNull();
    expect(stuOrdUpd ?? []).toHaveLength(0);
    expect(stuOrdTamper ?? []).toHaveLength(0);

    // 3. Student A & Teacher A CANNOT approve manual receipts or see/modify disabled payment methods
    const [
      { data: stuRecUpd },
      { data: tchRecUpd },
      { data: anonDisabledPm },
      { data: stuPmWrite },
      { error: stuPmInsertErr },
    ] = await Promise.all([
      studentA.client
        .from("manual_payment_receipts")
        .update({ review_status: "approved" })
        .eq("id", receiptBId)
        .select("id"),
      teacherA.client
        .from("manual_payment_receipts")
        .update({ review_status: "approved" })
        .eq("id", receiptBId)
        .select("id"),
      anonClient
        .from("payment_methods")
        .select("id")
        .eq("id", disabledMethodId),
      studentA.client
        .from("payment_methods")
        .update({ is_enabled: true })
        .eq("id", disabledMethodId)
        .select("id"),
      studentA.client.from("payment_methods").insert({
        code: `hack-pm-${runTag}`,
        provider: "manual",
        name_ar: "طريقة مخترقة",
        name_en: "Hacked Method",
      }),
    ]);
    expect(stuRecUpd ?? []).toHaveLength(0);
    expect(tchRecUpd ?? []).toHaveLength(0);
    expect(anonDisabledPm ?? []).toHaveLength(0);
    expect(stuPmWrite ?? []).toHaveLength(0);
    expect(stuPmInsertErr).not.toBeNull();

    // 4. Finance role (commerce.read + commerce.write) CAN read and approve manual receipts
    const [{ data: finRecRead }, { data: finRecUpd, error: finUpdErr }] =
      await Promise.all([
        financeUser.client
          .from("manual_payment_receipts")
          .select("id")
          .eq("id", receiptBId),
        financeUser.client
          .from("manual_payment_receipts")
          .update({ review_status: "approved" })
          .eq("id", receiptBId)
          .select("id"),
      ]);
    expect(finRecRead).toHaveLength(1);
    expect(finUpdErr).toBeNull();
    expect(finRecUpd).toHaveLength(1);
  });

  it("enforces Phase 3a security hardening: single open order index, published-course gate, and concurrent approval/webhook serialization", async () => {
    // 1. Partial unique index blocks duplicate open orders for (studentA, courseB)
    const { error: dupOpenErr } = await adminService.from("orders").insert({
      order_number: `ITQ-DUP-${runTag}`,
      user_id: studentA.id,
      course_id: courseBId,
      subtotal_cents: 20000,
      discount_cents: 0,
      total_cents: 20000,
      currency: "EGP",
      payment_provider: "manual",
      status: "pending",
    });
    expect(dupOpenErr?.code).toBe("23505");

    // 2. Non-published course (draftCourseId) CANNOT transition to paid/grant enrollment
    const { data: draftOrd } = await adminService
      .from("orders")
      .insert({
        order_number: `ITQ-DRAFT-${runTag}`,
        user_id: studentA.id,
        course_id: draftCourseId,
        subtotal_cents: 0,
        discount_cents: 0,
        total_cents: 0,
        currency: "EGP",
        payment_provider: "free",
        status: "created",
      })
      .select("id")
      .single();
    expect(draftOrd?.id).toBeTruthy();

    try {
      const { data: draftRes, error: draftRpcErr } = await adminService.rpc(
        "apply_order_transition_atomic",
        {
          p_order_id: draftOrd!.id,
          p_target_order_status: "paid",
          p_target_payment_status: "succeeded",
        }
      );
      expect(draftRpcErr).toBeNull();
      expect((draftRes as { ok: boolean; conflict?: boolean }).ok).toBe(false);
      expect((draftRes as { ok: boolean; conflict?: boolean }).conflict).toBe(
        true
      );
    } finally {
      await adminService.from("orders").delete().eq("id", draftOrd!.id);
    }

    // 3. Concurrency race: two simultaneous approvals / webhook vs manual approval on (studentB, courseA)
    const { data: raceCoupon } = await adminService
      .from("coupons")
      .insert({
        code: `RACE${runTag.slice(-6).toUpperCase()}`,
        discount_type: "percent",
        discount_value: 20,
        course_id: courseAId,
        is_active: true,
      })
      .select("id")
      .single();

    const { data: raceOrder } = await adminService
      .from("orders")
      .insert({
        order_number: `ITQ-RACE-${runTag}`,
        user_id: studentB.id,
        course_id: courseAId,
        coupon_id: raceCoupon!.id,
        subtotal_cents: 10000,
        discount_cents: 2000,
        total_cents: 8000,
        currency: "EGP",
        payment_provider: "manual",
        status: "pending_review",
      })
      .select("id")
      .single();

    const { data: raceReceipt } = await adminService
      .from("manual_payment_receipts")
      .insert({
        order_id: raceOrder!.id,
        user_id: studentB.id,
        bucket: "payment-receipts",
        storage_path: `receipts/race-${runTag}.png`,
        file_name: "race.png",
        mime_type: "image/png",
        size_bytes: 64,
        upload_status: "ready",
        review_status: "pending_review",
      })
      .select("id")
      .single();

    try {
      const [r1, r2] = await Promise.all([
        adminService.rpc("apply_order_transition_atomic", {
          p_order_id: raceOrder!.id,
          p_target_order_status: "paid",
          p_target_payment_status: "succeeded",
          p_actor_id: financeUser.id,
          p_receipt_id: raceReceipt!.id,
          p_receipt_review_status: "approved",
          p_reason: "Concurrent manual approval 1",
        }),
        adminService.rpc("apply_order_transition_atomic", {
          p_order_id: raceOrder!.id,
          p_target_order_status: "paid",
          p_target_payment_status: "succeeded",
          p_actor_id: adminUser.id,
          p_provider_payment_id: `race_wh_${runTag}`,
          p_reason: "Concurrent webhook / approval 2",
        }),
      ]);

      expect(r1.error).toBeNull();
      expect(r2.error).toBeNull();
      const outcomes = [
        r1.data as {
          ok: boolean;
          conflict?: boolean;
          enrollmentGranted?: boolean;
        },
        r2.data as {
          ok: boolean;
          conflict?: boolean;
          enrollmentGranted?: boolean;
        },
      ];
      const winners = outcomes.filter((o) => o.ok);
      const conflicts = outcomes.filter((o) => !o.ok && o.conflict);
      expect(winners).toHaveLength(1);
      expect(winners[0]?.enrollmentGranted).toBe(true);
      expect(conflicts).toHaveLength(1);

      const [{ data: enrRows }, { data: cpnAfter }] = await Promise.all([
        adminService
          .from("enrollments")
          .select("id, status")
          .eq("user_id", studentB.id)
          .eq("course_id", courseAId),
        adminService
          .from("coupons")
          .select("used_count")
          .eq("id", raceCoupon!.id)
          .single(),
      ]);
      expect(enrRows).toHaveLength(1);
      expect(enrRows?.[0]?.status).toBe("active");
      expect(cpnAfter?.used_count).toBe(1);
    } finally {
      await adminService
        .from("enrollments")
        .delete()
        .eq("user_id", studentB.id)
        .eq("course_id", courseAId);
      await adminService
        .from("manual_payment_receipts")
        .delete()
        .eq("id", raceReceipt!.id);
      await adminService.from("orders").delete().eq("id", raceOrder!.id);
      await adminService.from("coupons").delete().eq("id", raceCoupon!.id);
    }
  });

  it("enforces Phase 3b learning RLS: isolates student progress/notes/bookmarks/attempts/certificates, blocks unenrolled quiz submits & answer keys, and scopes teacher analytics to own students", async () => {
    const anonClient = makeClient();
    const certCode = `ITQ-RLS-CERT-${runTag.slice(-6).toUpperCase()}`;

    // Seed studentB learning data on courseB (studentB IS enrolled in courseB; studentA is NOT)
    const [
      { data: progB, error: progBErr },
      { data: noteB, error: noteBErr },
      { data: bmB, error: bmBErr },
      { data: attB, error: attBErr },
      { data: statB, error: statBErr },
      { data: certB, error: certBErr },
    ] = await Promise.all([
      adminService
        .from("progress")
        .upsert(
          {
            user_id: studentB.id,
            course_id: courseBId,
            lesson_id: lessonBPaidId,
            watched_seconds: 120,
            completed: true,
          },
          { onConflict: "user_id,lesson_id" }
        )
        .select("id")
        .single(),
      adminService
        .from("notes")
        .insert({
          user_id: studentB.id,
          lesson_id: lessonBPaidId,
          body_text: `Private study note ${runTag}`,
        })
        .select("id")
        .single(),
      adminService
        .from("bookmarks")
        .insert({
          user_id: studentB.id,
          target_type: "lesson",
          lesson_id: lessonBPaidId,
          course_id: courseBId,
          label_ar: "علامة خاصة بالطالب ب",
        })
        .select("id")
        .single(),
      adminService
        .from("attempts")
        .insert({
          quiz_id: pubQuizId,
          user_id: studentB.id,
          answers: {},
          score_percentage: 90,
          passed: true,
        })
        .select("id")
        .single(),
      adminService
        .from("learning_daily_stats")
        .upsert(
          {
            user_id: studentB.id,
            activity_date: new Date().toISOString().slice(0, 10),
            seconds_studied: 600,
            lessons_completed: 1,
            quizzes_submitted: 1,
          },
          { onConflict: "user_id,activity_date" }
        )
        .select("id")
        .single(),
      adminService
        .from("certificates")
        .insert({
          verification_code: certCode,
          user_id: studentB.id,
          course_id: courseBId,
          student_name_snapshot: "طالب ب الاختباري",
          course_title_snapshot: "دورة المعلم ب",
        })
        .select("id")
        .single(),
    ]);

    expect(progBErr).toBeNull();
    expect(noteBErr).toBeNull();
    expect(bmBErr).toBeNull();
    expect(attBErr).toBeNull();
    expect(statBErr).toBeNull();
    expect(certBErr).toBeNull();

    try {
      // 1. Non-enrolled studentA CANNOT read studentB's progress, notes, bookmarks, attempts, daily stats, or certificates
      const [
        { data: stuReadProgB },
        { data: stuReadNoteB },
        { data: stuReadBmB },
        { data: stuReadAttB },
        { data: stuReadStatB },
        { data: stuReadCertB },
        { data: stuReadPaidLessonB },
        { data: stuReadPaidMedia },
      ] = await Promise.all([
        studentA.client.from("progress").select("id").eq("id", progB!.id),
        studentA.client.from("notes").select("id").eq("id", noteB!.id),
        studentA.client.from("bookmarks").select("id").eq("id", bmB!.id),
        studentA.client.from("attempts").select("id").eq("id", attB!.id),
        studentA.client
          .from("learning_daily_stats")
          .select("id")
          .eq("id", statB!.id),
        studentA.client.from("certificates").select("id").eq("id", certB!.id),
        studentA.client
          .from("lessons")
          .select("id, content_html")
          .eq("id", lessonBPaidId),
        studentA.client
          .from("media_assets")
          .select("id")
          .eq("id", mediaAssetPaidId),
      ]);

      expect(stuReadProgB ?? []).toHaveLength(0);
      expect(stuReadNoteB ?? []).toHaveLength(0);
      expect(stuReadBmB ?? []).toHaveLength(0);
      expect(stuReadAttB ?? []).toHaveLength(0);
      expect(stuReadStatB ?? []).toHaveLength(0);
      expect(stuReadCertB ?? []).toHaveLength(0);
      expect(stuReadPaidLessonB ?? []).toHaveLength(0);
      expect(stuReadPaidMedia ?? []).toHaveLength(0);

      // 2. Non-enrolled studentA CANNOT insert quiz attempts on courseB's quiz even directly via SQL REST
      const { error: stuUnenrolledAttemptErr } = await studentA.client
        .from("attempts")
        .insert({
          quiz_id: pubQuizId,
          user_id: studentA.id,
          answers: {},
          score_percentage: 100,
          passed: true,
        });
      expect(stuUnenrolledAttemptErr).not.toBeNull();

      // 3. Enrolled studentB CANNOT see raw option answer keys before/during quiz, CAN read student_quiz_options_view,
      // and CANNOT tamper with their own attempt score
      const [
        { data: stuBRawOpts },
        { data: stuBViewOpts },
        { data: stuBUpdateAtt },
      ] = await Promise.all([
        studentB.client
          .from("options")
          .select("id, is_correct")
          .eq("question_id", pubQuestionId),
        studentB.client
          .from("student_quiz_options_view")
          .select("id, label_ar")
          .eq("question_id", pubQuestionId),
        studentB.client
          .from("attempts")
          .update({ score_percentage: 100 })
          .eq("id", attB!.id)
          .select("id"),
      ]);
      expect(stuBRawOpts ?? []).toHaveLength(0);
      expect((stuBViewOpts ?? []).length).toBeGreaterThanOrEqual(1);
      expect(stuBUpdateAtt ?? []).toHaveLength(0);

      // 4. Teacher isolation: teacherA sees ZERO of studentB's progress/attempts in teacherB's courseB; teacherB CAN read them
      const [
        { data: tchAReadProgB },
        { data: tchAReadAttB },
        { data: tchBReadProgB },
        { data: tchBReadAttB },
      ] = await Promise.all([
        teacherA.client.from("progress").select("id").eq("id", progB!.id),
        teacherA.client.from("attempts").select("id").eq("id", attB!.id),
        teacherB.client.from("progress").select("id").eq("id", progB!.id),
        teacherB.client.from("attempts").select("id").eq("id", attB!.id),
      ]);
      expect(tchAReadProgB ?? []).toHaveLength(0);
      expect(tchAReadAttB ?? []).toHaveLength(0);
      expect(tchBReadProgB).toHaveLength(1);
      expect(tchBReadAttB).toHaveLength(1);

      // 5. Public certificate verification RPC returns snapshot without PII (no user_id)
      const { data: verifyData, error: verifyErr } = await anonClient.rpc(
        "verify_certificate_by_code",
        { p_code: certCode }
      );
      expect(verifyErr).toBeNull();
      const certPayload = verifyData as Record<string, unknown>;
      expect(certPayload.found).toBe(true);
      expect(certPayload.verification_code).toBe(certCode);
      expect(certPayload.user_id).toBeUndefined();
    } finally {
      await adminService.from("certificates").delete().eq("id", certB!.id);
      await adminService
        .from("learning_daily_stats")
        .delete()
        .eq("id", statB!.id);
      await adminService.from("attempts").delete().eq("id", attB!.id);
      await adminService.from("bookmarks").delete().eq("id", bmB!.id);
      await adminService.from("notes").delete().eq("id", noteB!.id);
      await adminService.from("progress").delete().eq("id", progB!.id);
    }
  });

  it("blocks student client forgery on attempts/progress/streaks/certificates/enrollments, keeps notes/bookmarks owner-writable, enforces disabled manual methods & certificate privacy", async () => {
    const anonClient = makeClient();
    const privCode = `A7B9-C4D6-E8F2-G3H5`;

    const { data: privCert, error: privCertErr } = await adminService
      .from("certificates")
      .insert({
        verification_code: privCode,
        user_id: studentB.id,
        course_id: courseBId,
        student_name_snapshot: "اسم طالب مخفي",
        hide_student_name: true,
        course_title_snapshot: "دورة اختبار الخصوصية",
      })
      .select("id")
      .single();
    expect(privCertErr).toBeNull();

    try {
      // 1. Enrolled studentB CANNOT directly insert a passing quiz attempt via Supabase client
      const { error: forgedAttemptErr } = await studentB.client
        .from("attempts")
        .insert({
          quiz_id: pubQuizId,
          user_id: studentB.id,
          answers: {},
          score_percentage: 100,
          passed: true,
        });
      expect(forgedAttemptErr).not.toBeNull();

      // 2. Enrolled studentB CANNOT directly insert/update progress as completed
      const { error: forgedProgErr } = await studentB.client
        .from("progress")
        .upsert(
          {
            user_id: studentB.id,
            course_id: courseBId,
            lesson_id: lessonBPaidId,
            watched_seconds: 999,
            completed: true,
          },
          { onConflict: "user_id,lesson_id" }
        );
      expect(forgedProgErr).not.toBeNull();

      // 3. Enrolled studentB CANNOT directly write learning_daily_stats or streak_count on profiles
      const [
        { error: forgedDailyErr },
        { error: forgedStreakErr },
        { error: forgedCertErr },
        { error: forgedEnrollErr },
      ] = await Promise.all([
        studentB.client.from("learning_daily_stats").insert({
          user_id: studentB.id,
          seconds_studied: 9999,
          lessons_completed: 50,
          quizzes_submitted: 20,
        }),
        studentB.client
          .from("profiles")
          .update({ streak_count: 365 })
          .eq("id", studentB.id),
        studentB.client.from("certificates").insert({
          verification_code: "FORG-ED23-4567-89AB",
          user_id: studentB.id,
          course_id: courseAId,
          student_name_snapshot: "مزور",
          course_title_snapshot: "مزور",
        }),
        studentB.client.from("enrollments").insert({
          user_id: studentB.id,
          course_id: courseAId,
          source: "free",
          status: "active",
        }),
      ]);
      expect(forgedDailyErr).not.toBeNull();
      expect(forgedStreakErr).not.toBeNull();
      expect(forgedCertErr).not.toBeNull();
      expect(forgedEnrollErr).not.toBeNull();

      // 4. StudentB CAN directly write own note & bookmark, while studentA CANNOT overwrite them
      const [
        { data: ownNote, error: ownNoteErr },
        { data: ownBm, error: ownBmErr },
      ] = await Promise.all([
        studentB.client
          .from("notes")
          .insert({
            user_id: studentB.id,
            lesson_id: lessonBPaidId,
            body_text: `Own direct note ${runTag}`,
          })
          .select("id")
          .single(),
        studentB.client
          .from("bookmarks")
          .insert({
            user_id: studentB.id,
            target_type: "lesson",
            lesson_id: lessonBPaidId,
            course_id: courseBId,
            label_ar: "علامة مباشرة",
          })
          .select("id")
          .single(),
      ]);
      expect(ownNoteErr).toBeNull();
      expect(ownBmErr).toBeNull();

      const { data: crossNoteUpdate } = await studentA.client
        .from("notes")
        .update({ body_text: "tampered" })
        .eq("id", ownNote!.id)
        .select("id");
      expect(crossNoteUpdate ?? []).toHaveLength(0);

      await adminService.from("notes").delete().eq("id", ownNote!.id);
      await adminService.from("bookmarks").delete().eq("id", ownBm!.id);

      // 5. All 4 manual payment methods are disabled with empty instructions; enabling incomplete manual method fails DB constraint
      const { data: manualRows } = await adminService
        .from("payment_methods")
        .select("code, is_enabled, instructions_ar, account_identifier")
        .in("code", [
          "vodafone_cash",
          "instapay",
          "bank_transfer",
          "fawry_cash",
        ]);
      expect(manualRows ?? []).toHaveLength(4);
      for (const m of manualRows ?? []) {
        expect(m.is_enabled).toBe(false);
        expect(m.instructions_ar).toBe("");
        expect(m.account_identifier).toBeNull();
      }

      const { error: badManualEnableErr } = await adminService
        .from("payment_methods")
        .update({ is_enabled: true })
        .eq("code", "instapay");
      expect(badManualEnableErr).not.toBeNull();

      // 6. Certificate RPC enforces >=12 chars & hides student_name_snapshot when hide_student_name=true
      const [{ data: shortRes }, { data: hiddenRes }] = await Promise.all([
        anonClient.rpc("verify_certificate_by_code", { p_code: "SHORT-123" }),
        anonClient.rpc("verify_certificate_by_code", { p_code: privCode }),
      ]);
      expect((shortRes as Record<string, unknown>).found).toBe(false);
      const hiddenObj = hiddenRes as Record<string, unknown>;
      expect(hiddenObj.found).toBe(true);
      expect(hiddenObj.hide_student_name).toBe(true);
      expect(hiddenObj.student_name_snapshot).toBeNull();
      expect(hiddenObj.user_id).toBeUndefined();
    } finally {
      await adminService.from("certificates").delete().eq("id", privCert!.id);
    }
  });

  it("enforces Addendum B home reviewer guard and multi-riwaya / reciter RLS boundaries", async () => {
    const anonClient = makeClient();

    // Addendum B: no seeded home section is published without reviewed_by, and all 9 seeded tracks remain draft
    const [{ data: homeRows }, { data: seededTracks }] = await Promise.all([
      adminService
        .from("pages_content")
        .select("section_key, status, content")
        .eq("page_key", "home"),
      adminService
        .from("tracks")
        .select("slug, status")
        .in("slug", [
          "qaida-nooraniyah",
          "tajweed-makharij",
          "tilawah-tasheeh",
          "hifz-murajaah",
          "tafseer-muyassar",
          "uloom-alquran",
          "ijazah-sanad",
          "tadabbur-amal",
          "kids-tahfeez",
        ]),
    ]);

    for (const h of homeRows ?? []) {
      const rev = (h.content as Record<string, unknown> | null)?.reviewed_by;
      if (h.status === "published") {
        expect(
          typeof rev === "string" && rev.trim().length >= 2,
          `Home section ${h.section_key} published without reviewed_by`
        ).toBe(true);
      }
    }
    for (const t of seededTracks ?? []) {
      expect(t.status).toBe("draft");
    }

    // DB constraint rejects publishing home section without reviewed_by
    const { error: badHomePubErr } = await adminService
      .from("pages_content")
      .update({ status: "published" })
      .eq("page_key", "home")
      .eq("section_key", "about");
    expect(badHomePubErr).not.toBeNull();

    // Create throwaway draft riwaya, edition, edition_ayah, mapping, reciter, set, file, timing
    let draftRiwayaId: string | null = null;
    let draftEditionId: string | null = null;
    let draftReciterId: string | null = null;
    let draftSetId: string | null = null;
    let searchHistId: string | null = null;

    try {
      const { data: rRow, error: rErr } = await adminService
        .from("riwayat")
        .insert({
          slug: `${runTag}-riwaya`,
          name_ar: "رواية اختبار RLS",
          name_en: "RLS Test Riwaya",
          imam_ar: "إمام",
          rawi_ar: "راو",
          status: "draft",
        })
        .select("id")
        .single();
      if (rErr || !rRow) throw rErr;
      draftRiwayaId = rRow.id;

      const { data: edRow, error: edErr } = await adminService
        .from("mushaf_editions")
        .insert({
          riwaya_id: draftRiwayaId,
          slug: `${runTag}-edition`,
          name_ar: "طبعة اختبار RLS",
          publisher_source: "مصدر اختبار",
          layout_source: "طبعة اختبار ١٤٤٧هـ",
          pages_count: 10,
          expected_ayah_count: 1,
          current_import_version: 1,
          status: "draft",
        })
        .select("id")
        .single();
      if (edErr || !edRow) throw edErr;
      draftEditionId = edRow.id;

      // DB constraint rejects publishing edition without verified_by/verified_at
      const { error: badEdPubErr } = await adminService
        .from("mushaf_editions")
        .update({ status: "published" })
        .eq("id", draftEditionId);
      expect(badEdPubErr).not.toBeNull();

      await adminService.from("edition_ayahs").insert({
        edition_id: draftEditionId,
        import_version: 1,
        surah_number: 1,
        ayah_number: 1,
        verse_key: "1:1",
        text_script: "بسم الله الرحمن الرحيم",
        normalized_search: "بسم الله الرحمن الرحيم",
        page: 1,
      });

      const { data: recRow, error: recErr } = await adminService
        .from("reciters")
        .insert({
          slug: `${runTag}-reciter`,
          name_ar: "قارئ مسودة RLS",
          style_ar: "مرتل",
          source_provider: "platform",
          source_id: "rls-test",
          audio_base_url: "https://verses.quran.com",
          status: "draft",
          is_active: true,
        })
        .select("id")
        .single();
      if (recErr || !recRow) throw recErr;
      draftReciterId = recRow.id;

      const { data: setRow, error: setErr } = await adminService
        .from("recitation_sets")
        .insert({
          reciter_id: draftReciterId,
          riwaya_id: draftRiwayaId,
          edition_id: draftEditionId,
          title_ar: "مجموعة مسودة RLS",
          style: "murattal",
          granularity: "surah_files",
          storage_prefix: `${runTag}/audio`,
          rights_source_text: "",
          status: "draft",
        })
        .select("id")
        .single();
      if (setErr || !setRow) throw setErr;
      draftSetId = setRow.id;

      // DB constraint rejects publishing recitation_set without rights_source_text
      const { error: badSetPubErr } = await adminService
        .from("recitation_sets")
        .update({ status: "published" })
        .eq("id", draftSetId);
      expect(badSetPubErr).not.toBeNull();

      const { data: fileRow, error: fileErr } = await adminService
        .from("recitation_files")
        .insert({
          set_id: draftSetId,
          surah_number: 1,
          ayah_number: null,
          storage_path: `${runTag}/audio/001.mp3`,
        })
        .select("id")
        .single();
      if (fileErr || !fileRow) throw fileErr;

      await adminService.from("recitation_timings").insert({
        file_id: fileRow.id,
        ayah_number: 1,
        start_ms: 0,
        end_ms: 4000,
      });

      // Anon, studentA, and teacherA CANNOT read drafts OR write any multi-riwaya / audio table
      for (const actor of [
        { name: "anon", client: anonClient },
        { name: "student", client: studentA.client },
        { name: "teacher", client: teacherA.client },
      ]) {
        const [
          { data: dRiw },
          { data: dEd },
          { data: dAy },
          { data: dSet },
          { data: dFile },
          { data: dRec },
        ] = await Promise.all([
          actor.client.from("riwayat").select("id").eq("id", draftRiwayaId),
          actor.client
            .from("mushaf_editions")
            .select("id")
            .eq("id", draftEditionId),
          actor.client
            .from("edition_ayahs")
            .select("id")
            .eq("edition_id", draftEditionId),
          actor.client
            .from("recitation_sets")
            .select("id")
            .eq("id", draftSetId),
          actor.client
            .from("recitation_files")
            .select("id")
            .eq("set_id", draftSetId),
          actor.client.from("reciters").select("id").eq("id", draftReciterId),
        ]);
        expect(dRiw ?? [], `${actor.name} read draft riwaya`).toHaveLength(0);
        expect(dEd ?? [], `${actor.name} read draft edition`).toHaveLength(0);
        expect(
          dAy ?? [],
          `${actor.name} read draft edition_ayahs`
        ).toHaveLength(0);
        expect(
          dSet ?? [],
          `${actor.name} read draft recitation_set`
        ).toHaveLength(0);
        expect(
          dFile ?? [],
          `${actor.name} read draft recitation_file`
        ).toHaveLength(0);
        expect(dRec ?? [], `${actor.name} read draft reciter`).toHaveLength(0);

        const [
          { error: wRiwErr },
          { error: wEdErr },
          { error: wSetErr },
          { error: wFileErr },
        ] = await Promise.all([
          actor.client.from("riwayat").insert({
            slug: `${runTag}-${actor.name}-x`,
            name_ar: "اختراق",
            name_en: "x",
            imam_ar: "x",
            rawi_ar: "x",
          }),
          actor.client.from("mushaf_editions").insert({
            riwaya_id: draftRiwayaId,
            slug: `${runTag}-${actor.name}-e`,
            name_ar: "x",
            publisher_source: "x",
            layout_source: "x",
            pages_count: 1,
            expected_ayah_count: 1,
          }),
          actor.client.from("recitation_sets").insert({
            reciter_id: draftReciterId,
            riwaya_id: draftRiwayaId,
            title_ar: "x",
            style: "murattal",
            granularity: "ayah_files",
            storage_prefix: "x",
          }),
          actor.client.from("recitation_files").insert({
            set_id: draftSetId,
            surah_number: 2,
            storage_path: "x.mp3",
          }),
        ]);
        expect(wRiwErr, `${actor.name} write riwayat`).not.toBeNull();
        expect(wEdErr, `${actor.name} write mushaf_editions`).not.toBeNull();
        expect(wSetErr, `${actor.name} write recitation_sets`).not.toBeNull();
        expect(wFileErr, `${actor.name} write recitation_files`).not.toBeNull();
      }

      // Admin user WITH mushaf.write/reciters.write CAN inspect drafts via RLS
      const { data: adminCanReadDraft } = await adminUser.client
        .from("mushaf_editions")
        .select("id")
        .eq("id", draftEditionId);
      expect(adminCanReadDraft ?? []).toHaveLength(1);

      // user_search_history is isolated strictly per user
      const { data: histRow, error: histErr } = await studentB.client
        .from("user_search_history")
        .insert({
          user_id: studentB.id,
          query_text: "الرحمن",
          edition_slug: "hafs-default",
        })
        .select("id")
        .single();
      expect(histErr).toBeNull();
      searchHistId = histRow!.id;

      const { data: crossHist } = await studentA.client
        .from("user_search_history")
        .select("id")
        .eq("id", searchHistId);
      expect(crossHist ?? []).toHaveLength(0);
    } finally {
      if (searchHistId) {
        await adminService
          .from("user_search_history")
          .delete()
          .eq("id", searchHistId);
      }
      if (draftSetId) {
        await adminService
          .from("recitation_sets")
          .delete()
          .eq("id", draftSetId);
      }
      if (draftReciterId) {
        await adminService.from("reciters").delete().eq("id", draftReciterId);
      }
      if (draftEditionId) {
        await adminService
          .from("mushaf_editions")
          .delete()
          .eq("id", draftEditionId);
      }
      if (draftRiwayaId) {
        await adminService.from("riwayat").delete().eq("id", draftRiwayaId);
      }
    }
  });

  it("Launch Mode: paid lesson video ID hidden from anon/unenrolled, get_session_meeting_link refuses when live_sessions_enabled=false", async () => {
    let paidLessonId: string | null = null;
    let freeLessonId: string | null = null;
    let modId: string | null = null;
    let paidCourseId: string | null = null;
    let sessionId: string | null = null;
    let bookingId: string | null = null;

    const secretPaidYtId = "dQw4w9WgXcQ";
    const publicPreviewYtId = "M7lc1UVf-VE";

    try {
      const { data: pubTrack } = await adminService
        .from("tracks")
        .select("id")
        .is("deleted_at", null)
        .limit(1)
        .single();

      const { data: createdCourse, error: cErr } = await adminService
        .from("courses")
        .insert({
          track_id: pubTrack!.id,
          teacher_id: teacherA.id,
          slug: `${runTag}-launch-paid`,
          title_ar: "دورة تجريبية لوضع الإطلاق",
          price_cents: 50000,
          is_free: false,
          status: "published",
          video_open_mode: "embed",
        })
        .select("id")
        .single();
      expect(cErr).toBeNull();
      paidCourseId = createdCourse!.id;

      const { data: createdMod, error: mErr } = await adminService
        .from("modules")
        .insert({
          course_id: paidCourseId,
          title_ar: "الوحدة الأولى",
          sort_order: 1,
        })
        .select("id")
        .single();
      expect(mErr).toBeNull();
      modId = createdMod!.id;

      const { data: paidL, error: plErr } = await adminService
        .from("lessons")
        .insert({
          course_id: paidCourseId,
          module_id: modId,
          slug: "paid-video-1",
          title_ar: "درس مدفوع حصري",
          lesson_type: "video",
          external_video_url: `https://www.youtube.com/watch?v=${secretPaidYtId}`,
          is_free_preview: false,
          status: "published",
          sort_order: 1,
        })
        .select("id")
        .single();
      expect(plErr).toBeNull();
      paidLessonId = paidL!.id;

      const { data: freeL, error: flErr } = await adminService
        .from("lessons")
        .insert({
          course_id: paidCourseId,
          module_id: modId,
          slug: "free-preview-1",
          title_ar: "درس معاينة مجانية",
          lesson_type: "video",
          external_video_url: `https://www.youtube.com/watch?v=${publicPreviewYtId}`,
          is_free_preview: true,
          status: "published",
          sort_order: 2,
        })
        .select("id")
        .single();
      expect(flErr).toBeNull();
      freeLessonId = freeL!.id;

      // 1) Anon and unenrolled studentB MUST NOT see paid lesson video URL, while free preview IS readable
      const anonClient = makeClient();
      for (const actor of [
        { name: "anon", client: anonClient },
        { name: "studentB", client: studentB.client },
      ]) {
        const { data: paidRows } = await actor.client
          .from("lessons")
          .select("id, external_video_url")
          .eq("id", paidLessonId);
        expect(
          paidRows ?? [],
          `${actor.name} must NOT read paid non-free lesson row`
        ).toHaveLength(0);

        const { data: freeRows } = await actor.client
          .from("lessons")
          .select("id, external_video_url")
          .eq("id", freeLessonId);
        expect(freeRows ?? []).toHaveLength(1);
        expect(freeRows![0]?.external_video_url).toContain(publicPreviewYtId);
      }

      // 2) public_course_syllabus_view exposes ONLY safe metadata (no video URL)
      const { data: syllabusRows } = await anonClient
        .from("public_course_syllabus_view")
        .select("*")
        .eq("course_id", paidCourseId);
      expect(syllabusRows ?? []).toHaveLength(2);
      for (const row of syllabusRows ?? []) {
        expect(JSON.stringify(row)).not.toContain(secretPaidYtId);
      }

      // 3) get_session_meeting_link() MUST return NULL when live_sessions_enabled=false
      const now = Date.now();
      const { data: sess, error: sErr } = await adminService
        .from("live_sessions")
        .insert({
          course_id: paidCourseId,
          teacher_id: teacherA.id,
          title_ar: "حلقة تجريبية لإغلاق وضع الإطلاق",
          starts_at: new Date(now - 5 * 60 * 1000).toISOString(),
          ends_at: new Date(now + 45 * 60 * 1000).toISOString(),
          meeting_provider: "jitsi",
          meeting_url: "https://meet.jit.si/athar-launch-gate-test",
          status: "live",
        })
        .select("id")
        .single();
      expect(sErr).toBeNull();
      sessionId = sess!.id;

      const { data: bk, error: bErr } = await adminService
        .from("bookings")
        .insert({
          session_id: sessionId,
          user_id: studentA.id,
          status: "confirmed",
        })
        .select("id")
        .single();
      expect(bErr).toBeNull();
      bookingId = bk!.id;

      // With Launch Mode default (live_sessions_enabled = false), BOTH teacher & booked student get NULL
      const [{ data: linkTeacherOff }, { data: linkStudentOff }] =
        await Promise.all([
          teacherA.client.rpc("get_session_meeting_link", {
            p_session_id: sessionId,
          }),
          studentA.client.rpc("get_session_meeting_link", {
            p_session_id: sessionId,
          }),
        ]);
      expect(linkTeacherOff).toBeNull();
      expect(linkStudentOff).toBeNull();

      // Students/anon cannot modify site_settings.visibility_registry or whatsapp_number
      const { data: mutRows } = await studentA.client
        .from("site_settings")
        .update({ whatsapp_number: "201000000000" })
        .eq("id", 1)
        .select("id");
      expect(mutRows ?? []).toHaveLength(0);

      const { data: verifyView } = await adminService
        .from("public_site_settings_view")
        .select("whatsapp_number")
        .maybeSingle();
      expect(verifyView?.whatsapp_number).not.toBe("201000000000");
    } finally {
      if (bookingId) {
        await adminService.from("bookings").delete().eq("id", bookingId);
      }
      if (sessionId) {
        await adminService.from("live_sessions").delete().eq("id", sessionId);
      }
      if (paidLessonId) {
        await adminService.from("lessons").delete().eq("id", paidLessonId);
      }
      if (freeLessonId) {
        await adminService.from("lessons").delete().eq("id", freeLessonId);
      }
      if (modId) {
        await adminService.from("modules").delete().eq("id", modId);
      }
      if (paidCourseId) {
        await adminService.from("courses").delete().eq("id", paidCourseId);
      }
    }
  });

  it("Prompt 2 + Migration 0028/0029: backfilled Hafs recitation_sets, coverage view & multi-riwaya RLS gates", async () => {
    const anonClient = makeClient();

    // 1) On populated DBs (like itqan-dev after import-quran), all legacy Hafs sets reflect 6,236 files & 114 surahs
    const { count: legacyAudioCount } = await adminService
      .from("ayah_audio")
      .select("id", { count: "exact", head: true });

    if ((legacyAudioCount ?? 0) > 0) {
      const { data: covRows, error: covErr } = await adminService
        .from("recitation_set_coverage_view")
        .select("set_id, files_count, complete_surahs_count")
        .gte("files_count", 6236);
      expect(covErr).toBeNull();
      expect((covRows ?? []).length).toBeGreaterThanOrEqual(12);
      expect(covRows?.[0]?.complete_surahs_count).toBe(114);
    }

    // 1b) Always verify recitation_set_coverage_view works on fresh DBs (CI) AND hides draft sets from anon/student/teacher
    const { data: hafsRiwaya } = await adminService
      .from("riwayat")
      .select("id")
      .eq("slug", "hafs-an-asim")
      .single();
    expect(hafsRiwaya).not.toBeNull();

    let tmpReciterId = "";
    let tmpSetId = "";
    try {
      const { data: tmpRec, error: recErr } = await adminService
        .from("reciters")
        .insert({
          slug: `rls-cov-rec-${runTag}`,
          name_ar: "قارئ تغطية مؤقت",
          name_en: "RLS Coverage Reciter",
          style_ar: "مرتل",
          source_provider: "platform",
          source_id: "rls-cov",
          audio_base_url: "https://verses.quran.com/rls-test",
          status: "draft",
          is_active: false,
        })
        .select("id")
        .single();
      expect(recErr).toBeNull();
      tmpReciterId = tmpRec!.id;

      const { data: tmpSet, error: setErr } = await adminService
        .from("recitation_sets")
        .insert({
          reciter_id: tmpReciterId,
          riwaya_id: hafsRiwaya!.id,
          title_ar: "تلاوة مسودة لاختبار التغطية",
          style: "murattal",
          granularity: "ayah_files",
          storage_provider: "supabase",
          storage_prefix: `rls-cov/${runTag}`,
          rights_source_text: "",
          status: "draft",
        })
        .select("id")
        .single();
      expect(setErr).toBeNull();
      tmpSetId = tmpSet!.id;

      const { error: fileErr } = await adminService
        .from("recitation_files")
        .insert({
          set_id: tmpSetId,
          surah_number: 1,
          ayah_number: 1,
          storage_path: `rls-cov/${runTag}/001001.mp3`,
          sort_order: 1,
        });
      expect(fileErr).toBeNull();

      const [
        { data: svcCov },
        { data: adminCov },
        { data: anonCov },
        { data: stuCov },
        { data: teaCov },
      ] = await Promise.all([
        adminService
          .from("recitation_set_coverage_view")
          .select("set_id, files_count")
          .eq("set_id", tmpSetId),
        adminUser.client
          .from("recitation_set_coverage_view")
          .select("set_id, files_count")
          .eq("set_id", tmpSetId),
        anonClient
          .from("recitation_set_coverage_view")
          .select("set_id, files_count")
          .eq("set_id", tmpSetId),
        studentA.client
          .from("recitation_set_coverage_view")
          .select("set_id, files_count")
          .eq("set_id", tmpSetId),
        teacherA.client
          .from("recitation_set_coverage_view")
          .select("set_id, files_count")
          .eq("set_id", tmpSetId),
      ]);

      expect(svcCov ?? []).toHaveLength(1);
      expect(svcCov![0]?.files_count).toBe(1);
      expect(adminCov ?? []).toHaveLength(1);
      expect(anonCov ?? []).toHaveLength(0);
      expect(stuCov ?? []).toHaveLength(0);
      expect(teaCov ?? []).toHaveLength(0);

      // 1c) Launch Fix 0: sync_legacy_reciters_to_multi_riwaya() is service_role-only & idempotent
      const [{ error: stuSyncErr }, { data: sync1, error: sync1Err }] =
        await Promise.all([
          studentA.client.rpc("sync_legacy_reciters_to_multi_riwaya"),
          adminService.rpc("sync_legacy_reciters_to_multi_riwaya"),
        ]);
      expect(stuSyncErr).not.toBeNull();
      expect(sync1Err).toBeNull();
      expect(sync1).toBeTruthy();

      const { data: sync2, error: sync2Err } = await adminService.rpc(
        "sync_legacy_reciters_to_multi_riwaya"
      );
      expect(sync2Err).toBeNull();
      const s2Obj = sync2 as {
        sets_inserted?: number;
        files_inserted?: number;
        timings_inserted?: number;
      };
      expect(s2Obj.sets_inserted).toBe(0);
      expect(s2Obj.files_inserted).toBe(0);
      expect(s2Obj.timings_inserted).toBe(0);
    } finally {
      if (tmpSetId) {
        await adminService
          .from("recitation_files")
          .delete()
          .eq("set_id", tmpSetId);
        await adminService.from("recitation_sets").delete().eq("id", tmpSetId);
      }
      if (tmpReciterId) {
        await adminService
          .from("recitation_sets")
          .delete()
          .eq("reciter_id", tmpReciterId);
        await adminService.from("reciters").delete().eq("id", tmpReciterId);
      }
    }

    // 2) Draft riwayat (e.g. warsh seeded as draft) and draft recitation_sets stay hidden from anon/student/teacher
    const [
      { data: anonRiwayat },
      { data: studentRiwayat },
      { data: teacherSets },
    ] = await Promise.all([
      anonClient.from("riwayat").select("slug").eq("slug", "warsh"),
      studentA.client.from("riwayat").select("slug").eq("slug", "warsh"),
      teacherA.client.from("recitation_sets").select("id, status"),
    ]);
    expect(anonRiwayat ?? []).toHaveLength(0);
    expect(studentRiwayat ?? []).toHaveLength(0);
    expect((teacherSets ?? []).every((s) => s.status === "published")).toBe(
      true
    );

    // 3) Student, teacher, and anon CANNOT write to riwayat, mushaf_editions, recitation_sets, or recitation_files
    const [rWriteStudent, mWriteTeacher, sWriteStudent, fWriteAnon] =
      await Promise.all([
        studentA.client.from("riwayat").insert({
          slug: `bad-riwaya-${runTag}`,
          name_ar: "رواية مرفوضة",
          imam_ar: "إمام",
          rawi_ar: "راو",
        }),
        teacherA.client.from("mushaf_editions").insert({
          riwaya_id: "00000000-0000-0000-0000-000000000001",
          slug: `bad-edition-${runTag}`,
          name_ar: "طبعة مرفوضة",
          layout_source: "test",
        }),
        studentA.client
          .from("recitation_sets")
          .update({ rights_source_text: "tampered" })
          .eq("storage_prefix", "maher_almuaiqly/128kbps")
          .select("id"),
        anonClient.from("recitation_files").insert({
          set_id: "00000000-0000-0000-0000-000000000001",
          surah_number: 1,
          storage_path: "evil/001001.mp3",
        }),
      ]);

    expect(rWriteStudent.error).not.toBeNull();
    expect(mWriteTeacher.error).not.toBeNull();
    expect(sWriteStudent.data ?? []).toHaveLength(0);
    expect(fWriteAnon.error).not.toBeNull();

    // 4) Prompt 2.9: Custom-font edition verification gate, offline_allowed default FALSE, mushaf-fonts storage RLS, and PWA public view
    const [{ data: pubView, error: pubViewErr }, { data: siteWriteRows }] =
      await Promise.all([
        anonClient
          .from("public_site_settings_view")
          .select("pwa_enabled, pwa_kill_switch, pwa_offline_packs_enabled")
          .maybeSingle(),
        studentA.client
          .from("site_settings")
          .update({ pwa_kill_switch: true })
          .eq("id", 1)
          .select("id"),
      ]);
    expect(pubViewErr).toBeNull();
    expect(typeof pubView?.pwa_enabled).toBe("boolean");
    expect(siteWriteRows ?? []).toHaveLength(0);

    const dummyFontBytes = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0]);
    const [{ error: stuFontErr }, { error: tchFontErr }] = await Promise.all([
      studentA.client.storage
        .from("mushaf-fonts")
        .upload(`bad/${runTag}-s.woff2`, dummyFontBytes, {
          contentType: "font/woff2",
        }),
      teacherA.client.storage
        .from("mushaf-fonts")
        .upload(`bad/${runTag}-t.woff2`, dummyFontBytes, {
          contentType: "font/woff2",
        }),
    ]);
    expect(stuFontErr).not.toBeNull();
    expect(tchFontErr).not.toBeNull();

    // Custom edition without font/sample check cannot transition to published
    const { data: someRiwaya } = await adminService
      .from("riwayat")
      .select("id")
      .limit(1)
      .single();
    let tmpCustomEditionId: string | null = null;
    try {
      const { data: createdEd } = await adminService
        .from("mushaf_editions")
        .insert({
          riwaya_id: someRiwaya!.id,
          slug: `custom-font-rls-${runTag}`,
          name_ar: "طبعة خط مخصص اختبارية",
          publisher_source: "مصدر اختباري",
          layout_source: "اختبار ١٥ سطراً",
          pages_count: 604,
          lines_per_page: 15,
          expected_ayah_count: 6236,
          script_font_asset: "custom-font",
          status: "draft",
        })
        .select("id")
        .single();
      tmpCustomEditionId = createdEd?.id ?? null;
      expect(tmpCustomEditionId).toBeTruthy();

      const { error: badCustomPubErr } = await adminService
        .from("mushaf_editions")
        .update({
          status: "published",
          verified_by: "المراجع",
          verified_at: new Date().toISOString(),
        })
        .eq("id", tmpCustomEditionId!);
      expect(badCustomPubErr).not.toBeNull();
    } finally {
      if (tmpCustomEditionId) {
        await adminService
          .from("mushaf_editions")
          .delete()
          .eq("id", tmpCustomEditionId);
      }
    }
  });

  it("Prompt 3.0 Phase 1: enforces private user-avatars bucket, account_deletion_requests, contact_messages, pricing_plans, and 2-student export isolation", async () => {
    const anonClient = makeClient();
    const tinyPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
      0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);

    const avatarPathA = `${studentA.id}/rls-avatar-${runTag}.png`;
    const avatarPathB = `${studentB.id}/rls-avatar-${runTag}.png`;
    let deletionReqId: string | null = null;
    let draftPlanId: string | null = null;
    let pubPlanId: string | null = null;
    let contactMsgId: string | null = null;
    let bookmarkAId: string | null = null;
    let bookmarkBId: string | null = null;
    let notifAId: string | null = null;
    let notifBId: string | null = null;

    try {
      // 1) Direct client upload to child-safe private bucket user-avatars MUST fail for student & anon
      const [{ error: stuDirectUp }, { error: anonDirectUp }] =
        await Promise.all([
          studentA.client.storage
            .from("user-avatars")
            .upload(avatarPathA, tinyPng, { contentType: "image/png" }),
          anonClient.storage
            .from("user-avatars")
            .upload(`${studentA.id}/anon-${runTag}.png`, tinyPng, {
              contentType: "image/png",
            }),
        ]);
      expect(stuDirectUp).not.toBeNull();
      expect(anonDirectUp).not.toBeNull();

      // Upload via service_role and verify strict owner-only read isolation
      await adminService.storage
        .from("user-avatars")
        .upload(avatarPathA, tinyPng, {
          contentType: "image/png",
          upsert: true,
        });
      await adminService.storage
        .from("user-avatars")
        .upload(avatarPathB, tinyPng, {
          contentType: "image/png",
          upsert: true,
        });

      const [
        { data: aReadsOwn, error: aReadsOwnErr },
        { data: bReadsA, error: bReadsAErr },
        { data: anonReadsA, error: anonReadsAErr },
      ] = await Promise.all([
        studentA.client.storage.from("user-avatars").download(avatarPathA),
        studentB.client.storage.from("user-avatars").download(avatarPathA),
        anonClient.storage.from("user-avatars").download(avatarPathA),
      ]);
      expect(aReadsOwnErr).toBeNull();
      expect(aReadsOwn).not.toBeNull();
      expect(bReadsA).toBeNull();
      expect(bReadsAErr).not.toBeNull();
      expect(anonReadsA).toBeNull();
      expect(anonReadsAErr).not.toBeNull();

      // 2) account_deletion_requests RLS: self pending/cancel only; no cross-student access, no self-approval
      const { error: badSelfApprove } = await studentA.client
        .from("account_deletion_requests")
        .insert({
          user_id: studentA.id,
          reason: "self approve attempt",
          retention_acknowledged: true,
          status: "approved",
        });
      expect(badSelfApprove).not.toBeNull();

      const { data: createdDelReq, error: delInsErr } = await studentA.client
        .from("account_deletion_requests")
        .insert({
          user_id: studentA.id,
          reason: "RLS test deletion",
          retention_acknowledged: true,
        })
        .select("id, status")
        .single();
      expect(delInsErr).toBeNull();
      expect(createdDelReq?.status).toBe("pending");
      deletionReqId = createdDelReq?.id ?? null;

      const [{ data: bSeesDel }, { data: bCancelRows }] = await Promise.all([
        studentB.client
          .from("account_deletion_requests")
          .select("id")
          .eq("id", deletionReqId!),
        studentB.client
          .from("account_deletion_requests")
          .update({ status: "cancelled" })
          .eq("id", deletionReqId!)
          .select("id"),
      ]);
      expect(bSeesDel ?? []).toHaveLength(0);
      expect(bCancelRows ?? []).toHaveLength(0);

      // Student A cannot promote own request to approved
      const { data: aSelfApproveRows } = await studentA.client
        .from("account_deletion_requests")
        .update({ status: "approved" })
        .eq("id", deletionReqId!)
        .select("id");
      expect(aSelfApproveRows ?? []).toHaveLength(0);

      // Student A CAN cancel own request
      const { data: aCancelRows, error: aCancelErr } = await studentA.client
        .from("account_deletion_requests")
        .update({ status: "cancelled" })
        .eq("id", deletionReqId!)
        .select("status");
      expect(aCancelErr).toBeNull();
      expect(aCancelRows?.[0]?.status).toBe("cancelled");

      // 3) contact_messages: anon and students cannot read anyone's messages
      const { data: insertedContact } = await adminService
        .from("contact_messages")
        .insert({
          name: "زائر اختبار",
          email: `visitor-${runTag}@example.test`,
          subject: "استفسار تجريبي",
          message: "رسالة اختبار حماية الصندوق العام",
        })
        .select("id")
        .single();
      contactMsgId = insertedContact?.id ?? null;

      const [{ data: anonContacts }, { data: stuContacts }] = await Promise.all(
        [
          anonClient.from("contact_messages").select("id"),
          studentA.client.from("contact_messages").select("id"),
        ]
      );
      expect(anonContacts ?? []).toHaveLength(0);
      expect(stuContacts ?? []).toHaveLength(0);

      // 4) pricing_plans: draft plans invisible to anon/student, published visible, writes blocked
      const [{ data: draftPlan }, { data: pubPlan }] = await Promise.all([
        adminService
          .from("pricing_plans")
          .insert({
            slug: `rls-draft-plan-${runTag}`,
            name_ar: "باقة مسودة سرية",
            price_cents: 10000,
            status: "draft",
          })
          .select("id")
          .single(),
        adminService
          .from("pricing_plans")
          .insert({
            slug: `rls-pub-plan-${runTag}`,
            name_ar: "باقة منشورة اختبارية",
            price_cents: 25000,
            status: "published",
          })
          .select("id")
          .single(),
      ]);
      draftPlanId = draftPlan?.id ?? null;
      pubPlanId = pubPlan?.id ?? null;

      const [
        { data: anonSeeDraft },
        { data: stuSeeDraft },
        { data: anonSeePub },
        { error: stuInsertPlanErr },
      ] = await Promise.all([
        anonClient.from("pricing_plans").select("id").eq("id", draftPlanId!),
        studentA.client
          .from("pricing_plans")
          .select("id")
          .eq("id", draftPlanId!),
        anonClient.from("pricing_plans").select("id").eq("id", pubPlanId!),
        studentA.client.from("pricing_plans").insert({
          slug: `evil-plan-${runTag}`,
          name_ar: "باقة مزيفة",
          price_cents: 1,
        }),
      ]);
      expect(anonSeeDraft ?? []).toHaveLength(0);
      expect(stuSeeDraft ?? []).toHaveLength(0);
      expect(anonSeePub ?? []).toHaveLength(1);
      expect(stuInsertPlanErr).not.toBeNull();

      // 5) Two-student export data isolation proof on RLS client (independent of populated Quran rows so fresh CI DBs work too)
      const [bmA, bmB, nfA, nfB] = await Promise.all([
        adminService
          .from("bookmarks")
          .insert({
            user_id: studentA.id,
            target_type: "mushaf_page",
            mushaf_page: 1,
            label_ar: `A-${runTag}`,
          })
          .select("id")
          .single(),
        adminService
          .from("bookmarks")
          .insert({
            user_id: studentB.id,
            target_type: "mushaf_page",
            mushaf_page: 2,
            label_ar: `B-${runTag}`,
          })
          .select("id")
          .single(),
        adminService
          .from("notifications")
          .insert({
            user_id: studentA.id,
            title_ar: `Notif-A-${runTag}`,
            body_ar: "تنبيه للطالب أ",
          })
          .select("id")
          .single(),
        adminService
          .from("notifications")
          .insert({
            user_id: studentB.id,
            title_ar: `Notif-B-${runTag}`,
            body_ar: "تنبيه للطالب ب",
          })
          .select("id")
          .single(),
      ]);
      expect(bmA.error).toBeNull();
      expect(bmB.error).toBeNull();
      expect(nfA.error).toBeNull();
      expect(nfB.error).toBeNull();
      bookmarkAId = bmA.data?.id ?? null;
      bookmarkBId = bmB.data?.id ?? null;
      notifAId = nfA.data?.id ?? null;
      notifBId = nfB.data?.id ?? null;

      // Query all exported tables as Student A (strictly RLS-scoped)
      const [expProfilesA, expBookmarksA, expNotifsA, expDelA] =
        await Promise.all([
          studentA.client.from("profiles").select("id, full_name"),
          studentA.client.from("bookmarks").select("id, user_id, label_ar"),
          studentA.client.from("notifications").select("id, user_id, title_ar"),
          studentA.client
            .from("account_deletion_requests")
            .select("id, user_id"),
        ]);

      expect(expBookmarksA.data?.every((b) => b.user_id === studentA.id)).toBe(
        true
      );
      expect(expBookmarksA.data?.some((b) => b.id === bookmarkAId)).toBe(true);
      expect(expBookmarksA.data?.some((b) => b.id === bookmarkBId)).toBe(false);

      expect(expNotifsA.data?.every((n) => n.user_id === studentA.id)).toBe(
        true
      );
      expect(expNotifsA.data?.some((n) => n.id === notifAId)).toBe(true);
      expect(expNotifsA.data?.some((n) => n.id === notifBId)).toBe(false);

      expect(expDelA.data?.every((d) => d.user_id === studentA.id)).toBe(true);
      // Student A can read own profile and NOT Student B's private preferences
      expect(expProfilesA.data?.some((p) => p.id === studentB.id)).toBe(false);

      // 6) Prompt 3.0 Phase 1 Fix A: Direct student bookings writes blocked; book/cancel via row-locking SECURITY DEFINER RPCs
      const { data: settingsBefore } = await adminService
        .from("site_settings")
        .select("visibility_registry")
        .eq("id", 1)
        .single();
      const origVis =
        (settingsBefore?.visibility_registry as Record<string, boolean>) ?? {};
      let lockCourseId: string | null = null;
      let lockSessionId: string | null = null;
      let lockEnrollAId: string | null = null;
      let lockEnrollBId: string | null = null;

      try {
        await adminService
          .from("site_settings")
          .update({
            visibility_registry: { ...origVis, live_sessions_enabled: true },
          })
          .eq("id", 1);

        const { data: trackRow } = await adminService
          .from("tracks")
          .select("id")
          .limit(1)
          .single();
        const { data: createdCourse } = await adminService
          .from("courses")
          .insert({
            track_id: trackRow!.id,
            teacher_id: teacherA.id,
            slug: `rls-book-lock-${runTag}`,
            title_ar: "دورة اختبار قفل الحجز",
            status: "published",
            is_free: false,
            price_cents: 5000,
          })
          .select("id")
          .single();
        lockCourseId = createdCourse!.id;

        const nowMs = Date.now();
        const { data: createdSession } = await adminService
          .from("live_sessions")
          .insert({
            course_id: lockCourseId,
            teacher_id: teacherA.id,
            title_ar: `حلقة اختبار القفل ${runTag}`,
            starts_at: new Date(nowMs - 5 * 60_000).toISOString(),
            ends_at: new Date(nowMs + 55 * 60_000).toISOString(),
            max_capacity: 1,
            meeting_url: "https://meet.example.invalid/locked-room",
            status: "live",
          })
          .select("id")
          .single();
        lockSessionId = createdSession!.id;

        // Direct INSERT into bookings by unenrolled student MUST fail
        const { error: directBookInsErr } = await studentA.client
          .from("bookings")
          .insert({
            session_id: lockSessionId,
            user_id: studentA.id,
            status: "confirmed",
          });
        expect(directBookInsErr).not.toBeNull();

        // Book RPC as unenrolled student MUST fail and meeting link MUST stay null
        const { error: unenrolledRpcErr } = await studentA.client.rpc(
          "book_live_session",
          { p_session_id: lockSessionId }
        );
        expect(unenrolledRpcErr).not.toBeNull();
        const { data: deniedLink } = await studentA.client.rpc(
          "get_session_meeting_link",
          { p_session_id: lockSessionId }
        );
        expect(deniedLink).toBeNull();

        // Enroll both Student A and Student B; capacity is 1
        const [enA, enB] = await Promise.all([
          adminService
            .from("enrollments")
            .insert({
              user_id: studentA.id,
              course_id: lockCourseId,
              source: "manual_grant",
              status: "active",
            })
            .select("id")
            .single(),
          adminService
            .from("enrollments")
            .insert({
              user_id: studentB.id,
              course_id: lockCourseId,
              source: "manual_grant",
              status: "active",
            })
            .select("id")
            .single(),
        ]);
        expect(enA.error).toBeNull();
        expect(enB.error).toBeNull();
        lockEnrollAId = enA.data?.id ?? null;
        lockEnrollBId = enB.data?.id ?? null;

        // Student A books via RPC -> succeeds and unlocks meeting link
        const { error: bookAErr } = await studentA.client.rpc(
          "book_live_session",
          { p_session_id: lockSessionId }
        );
        expect(bookAErr).toBeNull();
        const { data: allowedLink } = await studentA.client.rpc(
          "get_session_meeting_link",
          { p_session_id: lockSessionId }
        );
        expect(allowedLink).toBe("https://meet.example.invalid/locked-room");

        // Capacity (1) reached -> Student B cannot book via RPC nor insert/update directly
        const [{ error: capErr }, { error: bDirectUpd }] = await Promise.all([
          studentB.client.rpc("book_live_session", {
            p_session_id: lockSessionId,
          }),
          studentB.client.from("bookings").insert({
            session_id: lockSessionId,
            user_id: studentB.id,
            status: "confirmed",
          }),
        ]);
        expect(capErr).not.toBeNull();
        expect(bDirectUpd).not.toBeNull();

        // Student A cancels via RPC; cannot re-confirm via direct UPDATE
        const { error: cancelAErr } = await studentA.client.rpc(
          "cancel_live_session_booking",
          { p_session_id: lockSessionId }
        );
        expect(cancelAErr).toBeNull();

        const { data: directReconfirm } = await studentA.client
          .from("bookings")
          .update({ status: "confirmed" })
          .eq("session_id", lockSessionId)
          .eq("user_id", studentA.id)
          .select("id");
        expect(directReconfirm ?? []).toHaveLength(0);

        // Now freed seat allows Student B via RPC
        const { error: bookBErr } = await studentB.client.rpc(
          "book_live_session",
          { p_session_id: lockSessionId }
        );
        expect(bookBErr).toBeNull();

        // Suspended student cannot book via RPC
        await adminService
          .from("profiles")
          .update({ is_suspended: true })
          .eq("id", studentA.id);
        const { error: suspendedBookErr } = await studentA.client.rpc(
          "book_live_session",
          { p_session_id: lockSessionId }
        );
        expect(suspendedBookErr).not.toBeNull();
        await adminService
          .from("profiles")
          .update({ is_suspended: false })
          .eq("id", studentA.id);
      } finally {
        await adminService
          .from("site_settings")
          .update({ visibility_registry: origVis })
          .eq("id", 1);
        if (lockSessionId) {
          await adminService
            .from("bookings")
            .delete()
            .eq("session_id", lockSessionId);
          await adminService
            .from("live_sessions")
            .delete()
            .eq("id", lockSessionId);
        }
        if (lockEnrollAId) {
          await adminService
            .from("enrollments")
            .delete()
            .eq("id", lockEnrollAId);
        }
        if (lockEnrollBId) {
          await adminService
            .from("enrollments")
            .delete()
            .eq("id", lockEnrollBId);
        }
        if (lockCourseId) {
          await adminService.from("courses").delete().eq("id", lockCourseId);
        }
      }
    } finally {
      await adminService.storage
        .from("user-avatars")
        .remove([avatarPathA, avatarPathB])
        .catch(() => {});
      if (deletionReqId) {
        await adminService
          .from("account_deletion_requests")
          .delete()
          .eq("id", deletionReqId);
      }
      if (contactMsgId) {
        await adminService
          .from("contact_messages")
          .delete()
          .eq("id", contactMsgId);
      }
      if (draftPlanId) {
        await adminService.from("pricing_plans").delete().eq("id", draftPlanId);
      }
      if (pubPlanId) {
        await adminService.from("pricing_plans").delete().eq("id", pubPlanId);
      }
      if (bookmarkAId) {
        await adminService.from("bookmarks").delete().eq("id", bookmarkAId);
      }
      if (bookmarkBId) {
        await adminService.from("bookmarks").delete().eq("id", bookmarkBId);
      }
      if (notifAId) {
        await adminService.from("notifications").delete().eq("id", notifAId);
      }
      if (notifBId) {
        await adminService.from("notifications").delete().eq("id", notifBId);
      }
    }
  });

  it("Phase 2: blocks direct recitations storage/DB writes, protects birth_year & guardian_consents, and isolates student/teacher audio access", async () => {
    const { data: settingsRow } = await adminService
      .from("site_settings")
      .select(
        "recitation_recording_legal_approved, recitation_retention_days_reviewed, recitation_retention_days_unreviewed"
      )
      .eq("id", 1)
      .single();
    expect(settingsRow?.recitation_recording_legal_approved).toBe(false);
    expect(settingsRow?.recitation_retention_days_reviewed).toBe(90);
    expect(settingsRow?.recitation_retention_days_unreviewed).toBe(180);

    let assignAId: string | null = null;
    let subAId: string | null = null;
    let mediaRecAId: string | null = null;
    const recPathA = `${studentA.id}/rls-recit-${Date.now()}.webm`;
    let consentAId: string | null = null;
    let tsaId: string | null = null;
    let createdSurah112Fixture = false;

    try {
      // Fresh CI local DBs run migrations on an empty surahs table; seed surah 112 fixture if absent
      const { data: existingSurah112 } = await adminService
        .from("surahs")
        .select("number")
        .eq("number", 112)
        .maybeSingle();
      if (!existingSurah112) {
        const { error: surahFixtureErr } = await adminService
          .from("surahs")
          .insert({
            number: 112,
            name_ar: "الإخلاص",
            name_uthmani: "سورة الإخلاص",
            name_en: "Al-Ikhlas",
            revelation_place: "makkah",
            ayah_count: 4,
            bismillah_pre: true,
            page_start: 604,
            page_end: 604,
          });
        expect(surahFixtureErr).toBeNull();
        createdSurah112Fixture = true;
      }

      const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);
      const { error: directBucketErr } = await studentA.client.storage
        .from("recitations")
        .upload(recPathA, webmBytes, { contentType: "audio/webm" });
      expect(directBucketErr).not.toBeNull();

      const { data: assignRow, error: assignErr } = await adminService
        .from("hifz_assignments")
        .insert({
          student_id: studentA.id,
          teacher_id: teacherA.id,
          assignment_type: "hifz",
          from_surah: 112,
          from_ayah: 1,
          to_surah: 112,
          to_ayah: 4,
          status: "assigned",
        })
        .select("id")
        .single();
      expect(assignErr).toBeNull();
      assignAId = assignRow!.id;

      const { error: directSubInsertErr } = await studentA.client
        .from("recitation_submissions")
        .insert({
          assignment_id: assignAId,
          student_id: studentA.id,
          teacher_id: teacherA.id,
          surah_number: 112,
          from_ayah: 1,
          to_ayah: 4,
          status: "pending",
        });
      expect(directSubInsertErr).not.toBeNull();

      const { error: svcUpErr } = await adminService.storage
        .from("recitations")
        .upload(recPathA, webmBytes, { contentType: "audio/webm" });
      expect(svcUpErr).toBeNull();

      const { data: mRow } = await adminService
        .from("media_assets")
        .insert({
          bucket: "recitations",
          storage_path: recPathA,
          file_name: "rls-test.webm",
          mime_type: "audio/webm",
          size_bytes: webmBytes.length,
          status: "ready",
          uploaded_by: studentA.id,
        })
        .select("id")
        .single();
      mediaRecAId = mRow!.id;

      const { data: subRow, error: subInsErr } = await adminService
        .from("recitation_submissions")
        .insert({
          assignment_id: assignAId,
          student_id: studentA.id,
          teacher_id: teacherA.id,
          surah_number: 112,
          from_ayah: 1,
          to_ayah: 4,
          audio_media_id: mediaRecAId,
          duration_seconds: 12,
          size_bytes: webmBytes.length,
          mime_type: "audio/webm",
          status: "pending",
        })
        .select("id")
        .single();
      expect(subInsErr).toBeNull();
      subAId = subRow!.id;

      const { data: bReadAssign } = await studentB.client
        .from("hifz_assignments")
        .select("id")
        .eq("id", assignAId);
      expect(bReadAssign ?? []).toHaveLength(0);

      const { data: bReadSub } = await studentB.client
        .from("recitation_submissions")
        .select("id")
        .eq("id", subAId);
      expect(bReadSub ?? []).toHaveLength(0);

      const { data: bDownloadRec } = await studentB.client.storage
        .from("recitations")
        .download(recPathA);
      expect(bDownloadRec).toBeNull();

      const { data: tBReadSub } = await teacherB.client
        .from("recitation_submissions")
        .select("id")
        .eq("id", subAId);
      expect(tBReadSub ?? []).toHaveLength(0);

      const { data: tBUpdSub } = await teacherB.client
        .from("recitation_submissions")
        .update({ grade: "excellent", status: "approved" })
        .eq("id", subAId)
        .select("id");
      expect(tBUpdSub ?? []).toHaveLength(0);

      const { data: tBDownloadRec } = await teacherB.client.storage
        .from("recitations")
        .download(recPathA);
      expect(tBDownloadRec).toBeNull();

      // Enrolled course teacher A can read Student A's submission
      const { data: tAReadSub } = await teacherA.client
        .from("recitation_submissions")
        .select("id")
        .eq("id", subAId);
      expect(tAReadSub).toHaveLength(1);

      // Teacher B has NO active enrollment with Student A & cannot self-assign in teacher_student_assignments
      const { error: selfAssignErr } = await teacherB.client
        .from("teacher_student_assignments")
        .insert({
          teacher_id: teacherB.id,
          student_id: studentA.id,
          status: "active",
        });
      expect(selfAssignErr).not.toBeNull();

      // Even if a submission references teacherB, without active enrollment or explicit link teacherB sees 0
      const { data: subBLink } = await adminService
        .from("recitation_submissions")
        .insert({
          assignment_id: assignAId,
          student_id: studentA.id,
          teacher_id: teacherB.id,
          surah_number: 112,
          from_ayah: 1,
          to_ayah: 4,
          audio_media_id: mediaRecAId,
          duration_seconds: 10,
          size_bytes: webmBytes.length,
          mime_type: "audio/webm",
          status: "pending",
        })
        .select("id")
        .single();

      try {
        const { data: tBReadBeforeLink } = await teacherB.client
          .from("recitation_submissions")
          .select("id")
          .eq("id", subBLink!.id);
        expect(tBReadBeforeLink ?? []).toHaveLength(0);

        // Admin grants explicit active teacher_student_assignments -> Teacher B gains access
        const { data: tsaRow, error: tsaErr } = await adminService
          .from("teacher_student_assignments")
          .insert({
            teacher_id: teacherB.id,
            student_id: studentA.id,
            status: "active",
            assigned_by: adminUser.id,
          })
          .select("id")
          .single();
        expect(tsaErr).toBeNull();
        tsaId = tsaRow!.id;

        const { data: tBReadAfterLink } = await teacherB.client
          .from("recitation_submissions")
          .select("id")
          .eq("id", subBLink!.id);
        expect(tBReadAfterLink).toHaveLength(1);

        // When explicit assignment ends -> Teacher B immediately loses read & storage access
        await adminService
          .from("teacher_student_assignments")
          .update({ status: "ended", ended_at: new Date().toISOString() })
          .eq("id", tsaId);

        const { data: tBReadAfterEnd } = await teacherB.client
          .from("recitation_submissions")
          .select("id")
          .eq("id", subBLink!.id);
        expect(tBReadAfterEnd ?? []).toHaveLength(0);

        const { data: tBDownloadAfterEnd } = await teacherB.client.storage
          .from("recitations")
          .download(recPathA);
        expect(tBDownloadAfterEnd).toBeNull();
      } finally {
        if (subBLink?.id) {
          await adminService
            .from("recitation_submissions")
            .delete()
            .eq("id", subBLink.id);
        }
      }

      const { data: selfGradeData } = await studentA.client
        .from("recitation_submissions")
        .update({ grade: "excellent", status: "approved" })
        .eq("id", subAId)
        .select("id");
      expect(selfGradeData ?? []).toHaveLength(0);

      const { error: setByErr } = await studentA.client
        .from("profiles")
        .update({ birth_year: 2015 })
        .eq("id", studentA.id);
      expect(setByErr).toBeNull();

      const { error: spoofByErr } = await studentA.client
        .from("profiles")
        .update({ birth_year: 1995 })
        .eq("id", studentA.id);
      expect(spoofByErr).not.toBeNull();

      const { error: selfApproveConsentErr } = await studentA.client
        .from("guardian_consents")
        .insert({
          student_id: studentA.id,
          guardian_name: "ولي أمر متطفل",
          guardian_relation: "الأب",
          guardian_contact: "201000000000",
          consent_text_version: "v1.0-ar-2026-12",
          consent_text_snapshot: "test",
          recorded_by_user_id: studentA.id,
          status: "approved",
          approved_by: studentA.id,
          approved_at: new Date().toISOString(),
        });
      expect(selfApproveConsentErr).not.toBeNull();

      const { data: insertedConsent, error: pendingConsentErr } =
        await studentA.client
          .from("guardian_consents")
          .insert({
            student_id: studentA.id,
            guardian_name: "ولي أمر حقيقي",
            guardian_relation: "الأب",
            guardian_contact: "201000000001",
            consent_text_version: "v1.0-ar-2026-12",
            consent_text_snapshot: "consent text",
            recorded_by_user_id: studentA.id,
            status: "pending",
          })
          .select("id")
          .single();
      expect(pendingConsentErr).toBeNull();
      consentAId = insertedConsent!.id;

      const { data: selfUpdConsent } = await studentA.client
        .from("guardian_consents")
        .update({ status: "approved", approved_by: studentA.id })
        .eq("id", consentAId)
        .select("id");
      expect(selfUpdConsent ?? []).toHaveLength(0);

      const { data: bReadConsent } = await studentB.client
        .from("guardian_consents")
        .select("id")
        .eq("id", consentAId);
      expect(bReadConsent ?? []).toHaveLength(0);
    } finally {
      await adminService
        .from("profiles")
        .update({ birth_year: null })
        .eq("id", studentA.id);
      if (consentAId) {
        await adminService
          .from("guardian_consents")
          .delete()
          .eq("id", consentAId);
      }
      if (subAId) {
        await adminService
          .from("recitation_submissions")
          .delete()
          .eq("id", subAId);
      }
      if (assignAId) {
        await adminService
          .from("hifz_assignments")
          .delete()
          .eq("id", assignAId);
      }
      await adminService.storage
        .from("recitations")
        .remove([recPathA])
        .catch(() => {});
      if (mediaRecAId) {
        await adminService.from("media_assets").delete().eq("id", mediaRecAId);
      }
      if (tsaId) {
        await adminService
          .from("teacher_student_assignments")
          .delete()
          .eq("id", tsaId);
      }
      if (createdSurah112Fixture) {
        await adminService.from("surahs").delete().eq("number", 112);
      }
    }
  });

  it("Phase 3: enforces teacher-only session notes, attendance marking, and scoped student visibility", async () => {
    let p3CourseAId = "";
    let p3CourseBId = "";
    let sessionAId = "";
    let bookingAId = "";
    let enrollmentAId = "";
    let enrollmentBId = "";

    try {
      const now = Date.now();
      const [{ data: cA, error: cAErr }, { data: cB, error: cBErr }] =
        await Promise.all([
          adminService
            .from("courses")
            .insert({
              track_id: trackId,
              teacher_id: teacherA.id,
              slug: `${runTag}_p3_course_a`,
              title_ar: "دورة معلم أ (Phase 3)",
              status: "published",
              is_free: true,
            })
            .select("id")
            .single(),
          adminService
            .from("courses")
            .insert({
              track_id: trackId,
              teacher_id: teacherB.id,
              slug: `${runTag}_p3_course_b`,
              title_ar: "دورة معلم ب (Phase 3)",
              status: "published",
              is_free: true,
            })
            .select("id")
            .single(),
        ]);
      expect(cAErr).toBeNull();
      expect(cBErr).toBeNull();
      p3CourseAId = cA!.id;
      p3CourseBId = cB!.id;

      const { data: sessA, error: sessAErr } = await adminService
        .from("live_sessions")
        .insert({
          title_ar: "حلقة معلم أ (Phase 3)",
          course_id: p3CourseAId,
          teacher_id: teacherA.id,
          starts_at: new Date(now + 3600_000).toISOString(),
          ends_at: new Date(now + 7200_000).toISOString(),
          max_capacity: 10,
          status: "scheduled",
        })
        .select("id")
        .single();
      expect(sessAErr).toBeNull();
      sessionAId = sessA!.id;

      const { data: enrA, error: enrAErr } = await adminService
        .from("enrollments")
        .insert({
          user_id: studentA.id,
          course_id: p3CourseAId,
          status: "active",
          grant_reason: "Phase 3 RLS scoped check A",
        })
        .select("id")
        .single();
      expect(enrAErr).toBeNull();
      enrollmentAId = enrA!.id;

      const { data: enrB, error: enrBErr } = await adminService
        .from("enrollments")
        .insert({
          user_id: studentB.id,
          course_id: p3CourseBId,
          status: "active",
          grant_reason: "Phase 3 RLS scoped check B",
        })
        .select("id")
        .single();
      expect(enrBErr).toBeNull();
      enrollmentBId = enrB!.id;

      const { data: bookA, error: bookAErr } = await adminService
        .from("bookings")
        .insert({
          session_id: sessionAId,
          user_id: studentA.id,
          status: "confirmed",
          attendance_status: "pending",
        })
        .select("id")
        .single();
      expect(bookAErr).toBeNull();
      bookingAId = bookA!.id;

      // 1. teacherB CANNOT update teacherA's session notes
      const { data: tBUpdateNotes } = await teacherB.client
        .from("live_sessions")
        .update({ teacher_session_notes: "محاولة تعديل من معلم آخر" })
        .eq("id", sessionAId)
        .select("id");
      expect(tBUpdateNotes ?? []).toHaveLength(0);

      // 2. teacherB CANNOT mark attendance on teacherA's session
      const { data: tBMarkAtt } = await teacherB.client
        .from("bookings")
        .update({
          attendance_status: "present",
          attendance_notes: "تعديل غير مصرح",
        })
        .eq("id", bookingAId)
        .select("id");
      expect(tBMarkAtt ?? []).toHaveLength(0);

      // 3. studentA CANNOT mark their own attendance status
      const { data: sAMarkSelf } = await studentA.client
        .from("bookings")
        .update({ attendance_status: "present" })
        .eq("id", bookingAId)
        .select("id");
      expect(sAMarkSelf ?? []).toHaveLength(0);

      // 4. teacherA CAN update session notes & mark studentA attendance on teacherA's session
      const { data: tAUpdateNotes, error: tANotesErr } = await teacherA.client
        .from("live_sessions")
        .update({ teacher_session_notes: "تم تسميع الوجه الأول" })
        .eq("id", sessionAId)
        .select("id, teacher_session_notes");
      expect(tANotesErr).toBeNull();
      expect(tAUpdateNotes).toHaveLength(1);
      expect(tAUpdateNotes?.[0]?.teacher_session_notes).toBe(
        "تم تسميع الوجه الأول"
      );

      const { data: tAMarkAtt, error: tAAttErr } = await teacherA.client
        .from("bookings")
        .update({
          attendance_status: "present",
          attendance_notes: "حاضر ومتقن",
          attendance_marked_by: teacherA.id,
          attendance_marked_at: new Date().toISOString(),
        })
        .eq("id", bookingAId)
        .select("id, attendance_status");
      expect(tAAttErr).toBeNull();
      expect(tAMarkAtt).toHaveLength(1);
      expect(tAMarkAtt?.[0]?.attendance_status).toBe("present");

      // 5. Teacher student scope via RPC returns only students enrolled in teacherA's course (not studentB)
      const { data: tAStudents, error: rpcErr } = await teacherA.client.rpc(
        "get_teacher_enrolled_students"
      );
      expect(rpcErr).toBeNull();
      const visibleIds = new Set(
        (tAStudents ?? []).map((r: { student_id: string }) => r.student_id)
      );
      expect(visibleIds.has(studentA.id)).toBe(true);
      expect(visibleIds.has(studentB.id)).toBe(false);
    } finally {
      if (bookingAId) {
        await adminService.from("bookings").delete().eq("id", bookingAId);
      }
      if (enrollmentAId) {
        await adminService.from("enrollments").delete().eq("id", enrollmentAId);
      }
      if (enrollmentBId) {
        await adminService.from("enrollments").delete().eq("id", enrollmentBId);
      }
      if (sessionAId) {
        await adminService.from("live_sessions").delete().eq("id", sessionAId);
      }
      if (p3CourseAId) {
        await adminService.from("courses").delete().eq("id", p3CourseAId);
      }
      if (p3CourseBId) {
        await adminService.from("courses").delete().eq("id", p3CourseBId);
      }
    }
  });

  it("Stage 2: isolates khatma_plans strictly by owner and enforces bookmarks.color constraint", async () => {
    const anonClient = makeClient();
    let planAId: string | null = null;
    let bmAId: string | null = null;

    try {
      // 1. studentA creates a khatma plan for self
      const { data: createdPlan, error: planErr } = await studentA.client
        .from("khatma_plans")
        .insert({
          user_id: studentA.id,
          title_ar: "ختمة رمضان الاختبارية",
          target_days: 30,
          start_page: 1,
          current_page: 12,
        })
        .select("id, user_id, current_page")
        .single();
      expect(planErr).toBeNull();
      expect(createdPlan?.current_page).toBe(12);
      planAId = createdPlan!.id;

      // 2. studentA CANNOT create a khatma plan for studentB
      const { error: spoofErr } = await studentA.client
        .from("khatma_plans")
        .insert({
          user_id: studentB.id,
          title_ar: "خطة منتحلة",
          target_days: 30,
        });
      expect(spoofErr).not.toBeNull();

      // 3. studentB & anon CANNOT read, update, or delete studentA's khatma plan
      const { data: sBRead } = await studentB.client
        .from("khatma_plans")
        .select("id")
        .eq("id", planAId);
      expect(sBRead ?? []).toHaveLength(0);

      const { data: anonRead } = await anonClient
        .from("khatma_plans")
        .select("id")
        .eq("id", planAId);
      expect(anonRead ?? []).toHaveLength(0);

      const { data: sBUpdate } = await studentB.client
        .from("khatma_plans")
        .update({ current_page: 500 })
        .eq("id", planAId)
        .select("id");
      expect(sBUpdate ?? []).toHaveLength(0);

      const { data: sBDelete } = await studentB.client
        .from("khatma_plans")
        .delete()
        .eq("id", planAId)
        .select("id");
      expect(sBDelete ?? []).toHaveLength(0);

      // 4. Bookmarks color check: rejects invalid color, accepts emerald, isolates owner update
      // Use target_type='mushaf_page' so the test works on an empty CI DB without seeded surahs.
      const { error: badColorErr } = await studentA.client
        .from("bookmarks")
        .insert({
          user_id: studentA.id,
          target_type: "mushaf_page",
          mushaf_page: 1,
          label_ar: "الصفحة 1",
          color: "neon" as unknown as "gold",
        });
      expect(badColorErr).not.toBeNull();

      const { data: goodBm, error: bmErr } = await studentA.client
        .from("bookmarks")
        .insert({
          user_id: studentA.id,
          target_type: "mushaf_page",
          mushaf_page: 1,
          label_ar: "الصفحة 1",
          color: "emerald",
        })
        .select("id, color")
        .single();
      expect(bmErr).toBeNull();
      expect(goodBm?.color).toBe("emerald");
      bmAId = goodBm!.id;

      const { data: sBBmUpdate } = await studentB.client
        .from("bookmarks")
        .update({ color: "ruby" })
        .eq("id", bmAId)
        .select("id");
      expect(sBBmUpdate ?? []).toHaveLength(0);
    } finally {
      if (bmAId) {
        await adminService.from("bookmarks").delete().eq("id", bmAId);
      }
      if (planAId) {
        await adminService.from("khatma_plans").delete().eq("id", planAId);
      }
    }
  });

  it("Stage 3: enforces read-only cleared study tables and hides unpublished tafsir sources", async () => {
    const anonClient = makeClient();
    const unpubId = `rls_unpub_tafsir_${Date.now()}`;

    try {
      // Seed an unpublished (contemporary/unconfirmed) source via service role
      const { error: insErr } = await adminService
        .from("tafsir_sources")
        .insert({
          id: unpubId,
          kind: "tafsir",
          title_ar: "تفسير غير منشور اختباري",
          author_ar: "اختبار",
          license_text: "not confirmed",
          attribution_ar: "test",
          source_url: "https://example.test",
          is_published: false,
        });
      expect(insErr).toBeNull();

      await adminService.from("ayah_study_entries").insert({
        source_id: unpubId,
        surah_number: 1,
        ayah_number: 1,
        verse_key: "1:1",
        body_text: "محتوى غير منشور",
        search_text: "محتوي غير منشور",
      });

      // 1. Anon & Student CANNOT see unpublished tafsir source or its study entries
      const { data: anonSrc } = await anonClient
        .from("tafsir_sources")
        .select("id")
        .eq("id", unpubId);
      expect(anonSrc ?? []).toHaveLength(0);

      const { data: stuEntry } = await studentA.client
        .from("ayah_study_entries")
        .select("id")
        .eq("source_id", unpubId);
      expect(stuEntry ?? []).toHaveLength(0);

      // 2. Anon, Student, Teacher, AND Admin CANNOT insert/update/delete any Stage 3 study table
      for (const actorClient of [
        anonClient,
        studentA.client,
        teacherA.client,
        adminUser.client,
      ]) {
        const { error: wSrc } = await actorClient
          .from("tafsir_sources")
          .insert({
            id: `hack_${Date.now()}`,
            kind: "tafsir",
            title_ar: "اختراق",
            author_ar: "اختراق",
            license_text: "x",
            attribution_ar: "x",
            source_url: "https://x.test",
          });
        expect(wSrc).not.toBeNull();

        const { error: wMorph } = await actorClient
          .from("ayah_morphology_words")
          .insert({
            surah_number: 1,
            ayah_number: 1,
            verse_key: "1:1",
            word_number: 99,
            db_word_index: 99,
            word_text: "اختراق",
            normalized_word: "اختراق",
          });
        expect(wMorph).not.toBeNull();

        const { error: wQiraat } = await actorClient
          .from("ayah_qiraat_differences")
          .insert({
            surah_number: 1,
            ayah_number: 1,
            verse_key: "1:1",
            ayah_word: "اختراق",
            qiraa_text: "اختراق",
          });
        expect(wQiraat).not.toBeNull();

        const { data: wSurah, error: wSurahErr } = await actorClient
          .from("surah_info")
          .update({ introduction_ar: "تعديل غير مصرح" })
          .eq("surah_number", 1)
          .select("surah_number");
        expect(wSurahErr === null ? (wSurah ?? []).length : 0).toBe(0);
      }
    } finally {
      await adminService
        .from("ayah_study_entries")
        .delete()
        .eq("source_id", unpubId);
      await adminService.from("tafsir_sources").delete().eq("id", unpubId);
    }
  });

  it("Stage 5: isolates email_logs strictly per user/admin and blocks client writes", async () => {
    const anonClient = makeClient();
    let logAId: string | null = null;
    let logBId: string | null = null;

    try {
      const { data: insA, error: eA } = await adminService
        .from("email_logs")
        .insert({
          user_id: studentA.id,
          recipient_email: "studenta@example.test",
          template_key: "welcome",
          subject_ar: "ترحيب أ",
          status: "skipped",
        })
        .select("id")
        .single();
      expect(eA).toBeNull();
      logAId = insA!.id;

      const { data: insB, error: eB } = await adminService
        .from("email_logs")
        .insert({
          user_id: studentB.id,
          recipient_email: "studentb@example.test",
          template_key: "welcome",
          subject_ar: "ترحيب ب",
          status: "skipped",
        })
        .select("id")
        .single();
      expect(eB).toBeNull();
      logBId = insB!.id;

      // studentA sees own log, NEVER studentB's log
      const { data: sAReadOwn } = await studentA.client
        .from("email_logs")
        .select("id")
        .eq("id", logAId);
      expect(sAReadOwn).toHaveLength(1);

      const { data: sAReadB } = await studentA.client
        .from("email_logs")
        .select("id")
        .eq("id", logBId);
      expect(sAReadB ?? []).toHaveLength(0);

      // anon sees 0 logs
      const { data: anonRead } = await anonClient
        .from("email_logs")
        .select("id")
        .in("id", [logAId, logBId]);
      expect(anonRead ?? []).toHaveLength(0);

      // admin sees both logs
      const { data: admRead } = await adminUser.client
        .from("email_logs")
        .select("id")
        .in("id", [logAId, logBId]);
      expect(admRead).toHaveLength(2);

      // No student/anon/admin can insert/delete email_logs directly
      for (const actor of [anonClient, studentA.client, adminUser.client]) {
        const { error: wErr } = await actor.from("email_logs").insert({
          user_id: studentA.id,
          recipient_email: "spoof@example.test",
          template_key: "welcome",
          subject_ar: "تزوير",
          status: "sent",
        });
        expect(wErr).not.toBeNull();
      }
    } finally {
      const ids = [logAId, logBId].filter(Boolean) as string[];
      if (ids.length > 0) {
        await adminService.from("email_logs").delete().in("id", ids);
      }
    }
  });

  it("Stage 6: enforces enrolled-only course_reviews (blocks unenrolled & self-approval) and restricts error_events to audit admins", async () => {
    const anonClient = makeClient();
    let trackIdCreated: string | null = null;
    let courseId: string | null = null;
    let enrollmentId: string | null = null;
    let reviewId: string | null = null;
    let errEventId: string | null = null;

    try {
      // Create a published course + enroll ONLY studentA (leave studentB unenrolled)
      let { data: trackRow } = await adminService
        .from("tracks")
        .select("id")
        .limit(1)
        .maybeSingle();
      if (!trackRow) {
        const { data: createdTrack } = await adminService
          .from("tracks")
          .insert({
            slug: `stage6-track-${Date.now()}`,
            title_ar: "مسار اختبار Stage 6",
            status: "published",
          })
          .select("id")
          .single();
        trackRow = createdTrack;
        trackIdCreated = createdTrack?.id ?? null;
      }
      const { data: crs, error: cErr } = await adminService
        .from("courses")
        .insert({
          track_id: trackRow!.id,
          slug: `stage6-rls-${Date.now()}`,
          title_ar: "دورة اختبار مراجعات Stage 6",
          status: "published",
          is_free: true,
          teacher_id: teacherA.id,
        })
        .select("id")
        .single();
      expect(cErr).toBeNull();
      courseId = crs!.id;

      const { data: enr, error: enrErr } = await adminService
        .from("enrollments")
        .insert({
          user_id: studentA.id,
          course_id: courseId,
          status: "active",
        })
        .select("id")
        .single();
      expect(enrErr).toBeNull();
      enrollmentId = enr!.id;

      // Unenrolled studentB CANNOT submit a review
      const { error: unEnrErr } = await studentB.client
        .from("course_reviews")
        .insert({
          course_id: courseId,
          user_id: studentB.id,
          rating: 5,
          comment_ar: "تقييم من طالب غير مسجل يجب منعه.",
          status: "pending",
        });
      expect(unEnrErr).not.toBeNull();

      // Enrolled studentA CANNOT self-approve on insert
      const { error: spoofErr } = await studentA.client
        .from("course_reviews")
        .insert({
          course_id: courseId,
          user_id: studentA.id,
          rating: 5,
          comment_ar: "محاولة اعتماد التقييم ذاتياً من الطالب.",
          status: "approved",
        });
      expect(spoofErr).not.toBeNull();

      // Enrolled studentA CAN insert as pending
      const { data: createdRev, error: revErr } = await studentA.client
        .from("course_reviews")
        .insert({
          course_id: courseId,
          user_id: studentA.id,
          rating: 4,
          comment_ar: "تجربة طيبة ومنظمة جداً في هذه الدورة.",
          status: "pending",
        })
        .select("id, status")
        .single();
      expect(revErr).toBeNull();
      reviewId = createdRev!.id;
      expect(createdRev!.status).toBe("pending");

      // Pending review is hidden from anon and studentB, visible to owner studentA & admin
      const { data: anonPending } = await anonClient
        .from("course_reviews")
        .select("id")
        .eq("id", reviewId);
      expect(anonPending ?? []).toHaveLength(0);

      const { data: sBPending } = await studentB.client
        .from("course_reviews")
        .select("id")
        .eq("id", reviewId);
      expect(sBPending ?? []).toHaveLength(0);

      const { data: sAOwn } = await studentA.client
        .from("course_reviews")
        .select("id")
        .eq("id", reviewId);
      expect(sAOwn).toHaveLength(1);

      // StudentA cannot update status to approved
      await studentA.client
        .from("course_reviews")
        .update({ status: "approved" })
        .eq("id", reviewId);
      const { data: afterAttempt } = await adminService
        .from("course_reviews")
        .select("status")
        .eq("id", reviewId)
        .single();
      expect(afterAttempt!.status).toBe("pending");

      // Admin approves -> becomes visible to anon and studentB
      const { error: modErr } = await adminUser.client
        .from("course_reviews")
        .update({
          status: "approved",
          moderated_by: adminUser.id,
          moderated_at: new Date().toISOString(),
        })
        .eq("id", reviewId);
      expect(modErr).toBeNull();

      const { data: anonApproved } = await anonClient
        .from("course_reviews")
        .select("id")
        .eq("id", reviewId);
      expect(anonApproved).toHaveLength(1);

      // error_events: only audit.read admins can read; no client can insert/delete
      const { data: errRow, error: errIns } = await adminService
        .from("error_events")
        .insert({
          source: "server",
          route_path: "/rls-check",
          error_name: "TestError",
          error_message: "Synthetic non-PII diagnostic",
          severity: "warn",
        })
        .select("id")
        .single();
      expect(errIns).toBeNull();
      errEventId = errRow!.id;

      for (const actor of [anonClient, studentA.client, teacherA.client]) {
        const { data: leaked } = await actor
          .from("error_events")
          .select("id")
          .eq("id", errEventId);
        expect(leaked ?? []).toHaveLength(0);

        const { error: writeBlocked } = await actor
          .from("error_events")
          .insert({
            source: "client",
            route_path: "/spoof",
            error_name: "Spoof",
            error_message: "Should fail",
          });
        expect(writeBlocked).not.toBeNull();
      }

      const { data: admErrRead } = await adminUser.client
        .from("error_events")
        .select("id")
        .eq("id", errEventId);
      expect(admErrRead).toHaveLength(1);
    } finally {
      if (errEventId) {
        await adminService.from("error_events").delete().eq("id", errEventId);
      }
      if (reviewId) {
        await adminService.from("course_reviews").delete().eq("id", reviewId);
      }
      if (enrollmentId) {
        await adminService.from("enrollments").delete().eq("id", enrollmentId);
      }
      if (courseId) {
        await adminService.from("courses").delete().eq("id", courseId);
      }
      if (trackIdCreated) {
        await adminService.from("tracks").delete().eq("id", trackIdCreated);
      }
    }
  });

  it("Stage 2 (links-only): isolates broken_link_checks to admins and gates external lesson_resources behind enrollment", async () => {
    const anonClient = makeClient();
    let checkId = "";
    let tmpTrackId = "";
    let tmpCourseId = "";
    let tmpModuleId = "";
    let tmpLessonId = "";
    let tmpResId = "";

    try {
      const { data: chk, error: chkErr } = await adminService
        .from("broken_link_checks")
        .insert({
          source_table: "lessons",
          source_id: "00000000-0000-0000-0000-000000000001",
          source_title_ar: "درس اختباري",
          field_name: "external_video_url",
          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          provider: "youtube",
          http_status: 404,
          ok: false,
          error_message: "404",
        })
        .select("id")
        .single();
      expect(chkErr).toBeNull();
      checkId = chk!.id;

      for (const actor of [anonClient, studentA.client, teacherA.client]) {
        const { data: rows } = await actor
          .from("broken_link_checks")
          .select("id")
          .eq("id", checkId);
        expect(rows ?? []).toHaveLength(0);

        const { error: writeErr } = await actor
          .from("broken_link_checks")
          .insert({
            source_table: "lessons",
            source_id: "00000000-0000-0000-0000-000000000002",
            source_title_ar: "اختراق",
            field_name: "external_video_url",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          });
        expect(writeErr).not.toBeNull();
      }

      const { data: admRows } = await adminUser.client
        .from("broken_link_checks")
        .select("id")
        .eq("id", checkId);
      expect(admRows ?? []).toHaveLength(1);

      const { data: trk } = await adminService
        .from("tracks")
        .insert({
          slug: `s2-links-${runTag}`,
          title_ar: "مسار اختبار الروابط",
          status: "published",
        })
        .select("id")
        .single();
      tmpTrackId = trk!.id;

      const { data: crs } = await adminService
        .from("courses")
        .insert({
          track_id: tmpTrackId,
          teacher_id: teacherA.id,
          slug: `s2-course-${runTag}`,
          title_ar: "دورة اختبار الروابط",
          status: "published",
          is_free: false,
          price_cents: 10000,
        })
        .select("id")
        .single();
      tmpCourseId = crs!.id;

      const { data: mod } = await adminService
        .from("modules")
        .insert({
          course_id: tmpCourseId,
          title_ar: "وحدة ١",
          sort_order: 1,
        })
        .select("id")
        .single();
      tmpModuleId = mod!.id;

      const { data: les } = await adminService
        .from("lessons")
        .insert({
          course_id: tmpCourseId,
          module_id: tmpModuleId,
          slug: `s2-lesson-${runTag}`,
          title_ar: "درس محمي بروابط خارجية",
          status: "published",
          is_free_preview: false,
          external_video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          external_audio_url: "https://soundcloud.com/test/protected-track",
        })
        .select("id")
        .single();
      tmpLessonId = les!.id;

      const { data: extRes, error: extResErr } = await adminService
        .from("lesson_resources")
        .insert({
          lesson_id: tmpLessonId,
          title_ar: "مذكرة محمية على Google Drive",
          external_url:
            "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view",
          provider: "google_drive",
          resource_kind: "document",
        })
        .select("id")
        .single();
      expect(extResErr).toBeNull();
      tmpResId = extRes!.id;

      // Unenrolled student A and anon must NOT see external protected resource link
      const [{ data: stuRes }, { data: anonRes }] = await Promise.all([
        studentA.client
          .from("lesson_resources")
          .select("id, external_url")
          .eq("id", tmpResId),
        anonClient
          .from("lesson_resources")
          .select("id, external_url")
          .eq("id", tmpResId),
      ]);
      expect(stuRes ?? []).toHaveLength(0);
      expect(anonRes ?? []).toHaveLength(0);
    } finally {
      if (tmpResId) {
        await adminService.from("lesson_resources").delete().eq("id", tmpResId);
      }
      if (tmpLessonId) {
        await adminService.from("lessons").delete().eq("id", tmpLessonId);
      }
      if (tmpModuleId) {
        await adminService.from("modules").delete().eq("id", tmpModuleId);
      }
      if (tmpCourseId) {
        await adminService.from("courses").delete().eq("id", tmpCourseId);
      }
      if (tmpTrackId) {
        await adminService.from("tracks").delete().eq("id", tmpTrackId);
      }
      if (checkId) {
        await adminService
          .from("broken_link_checks")
          .delete()
          .eq("id", checkId);
      }
    }
  });

  it("Stage 3 (Academy Hub): enforces admissions privacy, halaqa link protection, assignment grading integrity, library drafts, and support ticket isolation", async () => {
    const anonClient = makeClient();
    let appId = "";
    let halaqaId = "";
    let assignId = "";
    let subId = "";
    let libDraftId = "";
    let libPubId = "";
    let ticketId = "";
    let ijazahReqId = "";

    try {
      // 1) admission_applications hidden from anon and studentA
      const { data: app } = await adminService
        .from("admission_applications")
        .insert({
          full_name: "متقدم اختباري",
          email: `adm-${runTag}@example.com`,
          birth_year: 2012,
          is_minor: true,
          guardian_name: "ولي الأمر",
          guardian_phone: "+201000000000",
          guardian_consent: true,
        })
        .select("id")
        .single();
      appId = app!.id;

      for (const actor of [anonClient, studentA.client]) {
        const { data: leaked } = await actor
          .from("admission_applications")
          .select("id")
          .eq("id", appId);
        expect(leaked ?? []).toHaveLength(0);
      }

      // 2) halaqat meeting_url/group_url hidden from non-member studentA
      const { data: hal } = await adminService
        .from("halaqat")
        .insert({
          slug: `hal-${runTag}`,
          title_ar: "حلقة اختبارية",
          teacher_id: teacherA.id,
          meeting_url: "https://meet.google.com/secret-room-xyz",
          group_url: "https://t.me/secret_halaqa",
          status: "published",
        })
        .select("id")
        .single();
      halaqaId = hal!.id;

      const { data: nonMemberRead } = await studentA.client
        .from("halaqat")
        .select("id, meeting_url, group_url")
        .eq("id", halaqaId);
      expect(nonMemberRead ?? []).toHaveLength(0);

      const { data: pubView } = await anonClient
        .from("public_halaqat_view")
        .select("id, title_ar")
        .eq("id", halaqaId);
      expect(pubView ?? []).toHaveLength(1);

      // 3) assignments & submissions: studentA cannot forge grade or read studentB submission
      const { data: asg } = await adminService
        .from("assignments")
        .insert({
          title_ar: "واجب اختباري",
          teacher_id: teacherA.id,
          status: "published",
          max_score: 100,
        })
        .select("id")
        .single();
      assignId = asg!.id;

      const { data: subB } = await adminService
        .from("assignment_submissions")
        .insert({
          assignment_id: assignId,
          user_id: studentB.id,
          submission_text: "حل خاص بالطالب ب",
        })
        .select("id")
        .single();
      subId = subB!.id;

      const { data: leakSub } = await studentA.client
        .from("assignment_submissions")
        .select("id")
        .eq("id", subId);
      expect(leakSub ?? []).toHaveLength(0);

      const { error: forgeSubErr } = await studentA.client
        .from("assignment_submissions")
        .insert({
          assignment_id: assignId,
          user_id: studentA.id,
          submission_text: "تزوير درجة",
          status: "graded",
          score: 100,
        });
      expect(forgeSubErr).not.toBeNull();

      // 4) library_items: draft hidden from anon/studentA; published visible
      const [{ data: libDraft }, { data: libPub }] = await Promise.all([
        adminService
          .from("library_items")
          .insert({
            title_ar: "كتاب مسودة",
            external_url:
              "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view",
            provider: "google_drive",
            status: "draft",
          })
          .select("id")
          .single(),
        adminService
          .from("library_items")
          .insert({
            title_ar: "كتاب منشور",
            external_url:
              "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view",
            provider: "google_drive",
            status: "published",
          })
          .select("id")
          .single(),
      ]);
      libDraftId = libDraft!.id;
      libPubId = libPub!.id;

      const { data: draftLeak } = await anonClient
        .from("library_items")
        .select("id")
        .eq("id", libDraftId);
      expect(draftLeak ?? []).toHaveLength(0);

      const { data: pubSeen } = await anonClient
        .from("library_items")
        .select("id")
        .eq("id", libPubId);
      expect(pubSeen ?? []).toHaveLength(1);

      // 5) support_tickets isolated strictly between owner and admin (teacherA CANNOT read!)
      const { data: tk } = await adminService
        .from("support_tickets")
        .insert({
          user_id: studentB.id,
          subject: "تذكرة خاصة",
          message: "تفاصيل إدارية خاصة",
        })
        .select("id")
        .single();
      ticketId = tk!.id;

      for (const actor of [anonClient, studentA.client, teacherA.client]) {
        const { data: tkLeak } = await actor
          .from("support_tickets")
          .select("id")
          .eq("id", ticketId);
        expect(tkLeak ?? []).toHaveLength(0);
      }

      // 6) ijazah_requests isolated from other students
      const { data: ijReq } = await adminService
        .from("ijazah_requests")
        .insert({
          user_id: studentB.id,
          riwaya_label_ar: "حفص عن عاصم",
        })
        .select("id")
        .single();
      ijazahReqId = ijReq!.id;

      const { data: ijLeak } = await studentA.client
        .from("ijazah_requests")
        .select("id")
        .eq("id", ijazahReqId);
      expect(ijLeak ?? []).toHaveLength(0);
    } finally {
      if (ijazahReqId) {
        await adminService
          .from("ijazah_requests")
          .delete()
          .eq("id", ijazahReqId);
      }
      if (ticketId) {
        await adminService.from("support_tickets").delete().eq("id", ticketId);
      }
      if (libDraftId || libPubId) {
        await adminService
          .from("library_items")
          .delete()
          .in("id", [libDraftId, libPubId].filter(Boolean));
      }
      if (subId) {
        await adminService
          .from("assignment_submissions")
          .delete()
          .eq("id", subId);
      }
      if (assignId) {
        await adminService.from("assignments").delete().eq("id", assignId);
      }
      if (halaqaId) {
        await adminService.from("halaqat").delete().eq("id", halaqaId);
      }
      if (appId) {
        await adminService
          .from("admission_applications")
          .delete()
          .eq("id", appId);
      }
    }
  });

  it("Parent Account (0046): blocks self-claim, isolates child data strictly to approved linked parents, and revokes access immediately", async () => {
    let linkId = "";
    let attId = "";
    let halaqaId = "";

    try {
      // 1) Parent (teacherA used as throwaway non-child user) CANNOT self-claim link to studentB
      const { error: selfClaimErr } = await teacherA.client
        .from("parent_child_links")
        .insert({
          parent_id: teacherA.id,
          child_id: studentB.id,
          status: "approved",
        });
      expect(selfClaimErr).not.toBeNull();

      // Create private child data for studentB
      const { data: hal } = await adminService
        .from("halaqat")
        .insert({
          slug: `par-hal-${runTag}`,
          title_ar: "حلقة اختبار ولي الأمر",
          status: "published",
        })
        .select("id")
        .single();
      halaqaId = hal!.id;

      const { data: att } = await adminService
        .from("halaqa_attendance")
        .insert({
          halaqa_id: halaqaId,
          session_date: "2026-12-27",
          user_id: studentB.id,
          status: "present",
        })
        .select("id")
        .single();
      attId = att!.id;

      // 2) Before approval: studentA (unlinked parent) CANNOT read studentB attendance
      const { data: beforeRead } = await studentA.client
        .from("halaqa_attendance")
        .select("id")
        .eq("id", attId);
      expect(beforeRead ?? []).toHaveLength(0);

      // 3) Admin approves link studentA -> studentB
      const { data: link } = await adminService
        .from("parent_child_links")
        .insert({
          parent_id: studentA.id,
          child_id: studentB.id,
          status: "approved",
          approved_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      linkId = link!.id;

      const { data: approvedRead } = await studentA.client
        .from("halaqa_attendance")
        .select("id")
        .eq("id", attId);
      expect(approvedRead ?? []).toHaveLength(1);

      // 4) After revoke: studentA immediately loses read access
      await adminService
        .from("parent_child_links")
        .update({ status: "revoked", revoked_at: new Date().toISOString() })
        .eq("id", linkId);

      const { data: revokedRead } = await studentA.client
        .from("halaqa_attendance")
        .select("id")
        .eq("id", attId);
      expect(revokedRead ?? []).toHaveLength(0);
    } finally {
      if (attId) {
        await adminService.from("halaqa_attendance").delete().eq("id", attId);
      }
      if (halaqaId) {
        await adminService.from("halaqat").delete().eq("id", halaqaId);
      }
      if (linkId) {
        await adminService.from("parent_child_links").delete().eq("id", linkId);
      }
    }
  });

  it("Extensions (0047-0050): enforces private competition results, teacher application protection, kids drafts, memorisation plan ownership, and fee invoice isolation", async () => {
    const anonClient = makeClient();
    let compId = "";
    let compResId = "";
    let tAppId = "";
    let kidDraftId = "";
    let kidPubId = "";
    let planId = "";
    let invId = "";

    try {
      const { data: comp } = await adminService
        .from("competitions")
        .insert({
          slug: `comp-${runTag}`,
          title_ar: "مسابقة اختبارية",
          starts_at: new Date().toISOString(),
          status: "published",
        })
        .select("id")
        .single();
      compId = comp!.id;

      const { data: cr } = await adminService
        .from("competition_results")
        .insert({
          competition_id: compId,
          user_id: studentB.id,
          result_label_ar: "متميز",
          score: 95,
        })
        .select("id")
        .single();
      compResId = cr!.id;

      for (const actor of [anonClient, studentA.client, teacherA.client]) {
        const { data: leaked } = await actor
          .from("competition_results")
          .select("id")
          .eq("id", compResId);
        expect(leaked ?? []).toHaveLength(0);
      }
      const { data: ownerSeen } = await studentB.client
        .from("competition_results")
        .select("id")
        .eq("id", compResId);
      expect(ownerSeen ?? []).toHaveLength(1);

      const { data: ta } = await adminService
        .from("teacher_applications")
        .insert({
          full_name: "معلم متقدم",
          email: `ta-${runTag}@example.com`,
          specialties_ar: "تجويد",
          bio_ar: "نبذة اختبارية طويلة بما يكفي",
        })
        .select("id")
        .single();
      tAppId = ta!.id;

      for (const actor of [anonClient, studentA.client, teacherA.client]) {
        const { data: leaked } = await actor
          .from("teacher_applications")
          .select("id")
          .eq("id", tAppId);
        expect(leaked ?? []).toHaveLength(0);
      }

      const [{ data: kd }, { data: kp }] = await Promise.all([
        adminService
          .from("kids_resources")
          .insert({
            title_ar: "مسودة أطفال",
            external_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            status: "draft",
          })
          .select("id")
          .single(),
        adminService
          .from("kids_resources")
          .insert({
            title_ar: "منشور أطفال",
            external_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            status: "published",
          })
          .select("id")
          .single(),
      ]);
      kidDraftId = kd!.id;
      kidPubId = kp!.id;

      const { data: kdLeak } = await anonClient
        .from("kids_resources")
        .select("id")
        .eq("id", kidDraftId);
      expect(kdLeak ?? []).toHaveLength(0);
      const { data: kpSeen } = await anonClient
        .from("kids_resources")
        .select("id")
        .eq("id", kidPubId);
      expect(kpSeen ?? []).toHaveLength(1);

      const { data: pl } = await adminService
        .from("student_memorisation_plans")
        .insert({
          student_id: studentB.id,
          plan_date: "2026-12-27",
          new_hifz_target: "نصف وجه",
        })
        .select("id")
        .single();
      planId = pl!.id;

      const { data: plLeak } = await studentA.client
        .from("student_memorisation_plans")
        .select("id")
        .eq("id", planId);
      expect(plLeak ?? []).toHaveLength(0);

      const { data: inv } = await adminService
        .from("student_fee_invoices")
        .insert({
          invoice_number: `INV-RLS-${runTag}`,
          user_id: studentB.id,
          label_ar: "اشتراك شهري",
          amount_cents: 20000,
          due_date: "2026-12-30",
        })
        .select("id")
        .single();
      invId = inv!.id;

      const { data: invLeak } = await studentA.client
        .from("student_fee_invoices")
        .select("id")
        .eq("id", invId);
      expect(invLeak ?? []).toHaveLength(0);
      const { data: invOwn } = await studentB.client
        .from("student_fee_invoices")
        .select("id")
        .eq("id", invId);
      expect(invOwn ?? []).toHaveLength(1);
    } finally {
      if (invId) {
        await adminService
          .from("student_fee_invoices")
          .delete()
          .eq("id", invId);
      }
      if (planId) {
        await adminService
          .from("student_memorisation_plans")
          .delete()
          .eq("id", planId);
      }
      if (kidDraftId || kidPubId) {
        await adminService
          .from("kids_resources")
          .delete()
          .in("id", [kidDraftId, kidPubId].filter(Boolean));
      }
      if (tAppId) {
        await adminService
          .from("teacher_applications")
          .delete()
          .eq("id", tAppId);
      }
      if (compResId) {
        await adminService
          .from("competition_results")
          .delete()
          .eq("id", compResId);
      }
      if (compId) {
        await adminService.from("competitions").delete().eq("id", compId);
      }
    }
  });

  it("Code review (0055): enforces teacher-student assignment on memorisation plans and atomic event capacity", async () => {
    let assignId = "";
    let createdPlanId = "";
    let eventId = "";

    try {
      // 1) Student A CANNOT insert a memorisation plan for Student B even setting teacher_id = studentA.id
      const { error: stuSpoofErr } = await studentA.client
        .from("student_memorisation_plans")
        .insert({
          student_id: studentB.id,
          teacher_id: studentA.id,
          plan_date: "2026-12-28",
          new_hifz_target: "تزوير طالب",
        });
      expect(stuSpoofErr).not.toBeNull();

      // 2) Unassigned Teacher A CANNOT insert a memorisation plan for Student B
      const { error: unassignedErr } = await teacherA.client
        .from("student_memorisation_plans")
        .insert({
          student_id: studentB.id,
          teacher_id: teacherA.id,
          plan_date: "2026-12-28",
          new_hifz_target: "معلم غير مسند",
        });
      expect(unassignedErr).not.toBeNull();

      // 3) Admin explicitly assigns Teacher A -> Student B
      const { data: assignRow, error: assignErr } = await adminService
        .from("teacher_student_assignments")
        .insert({
          teacher_id: teacherA.id,
          student_id: studentB.id,
          status: "active",
        })
        .select("id")
        .single();
      expect(assignErr).toBeNull();
      assignId = assignRow!.id;

      // Now Teacher A CAN insert & read the plan for Student B
      const { data: planRow, error: teacherInsErr } = await teacherA.client
        .from("student_memorisation_plans")
        .insert({
          student_id: studentB.id,
          teacher_id: teacherA.id,
          plan_date: "2026-12-28",
          new_hifz_target: "نصف وجه",
        })
        .select("id")
        .single();
      expect(teacherInsErr).toBeNull();
      createdPlanId = planRow!.id;

      const { data: teacherRead } = await teacherA.client
        .from("student_memorisation_plans")
        .select("id")
        .eq("id", createdPlanId);
      expect(teacherRead).toHaveLength(1);

      // Revoke assignment -> Teacher A immediately loses read AND update access
      await adminService
        .from("teacher_student_assignments")
        .update({ status: "ended" })
        .eq("id", assignId);

      const { data: revokedRead } = await teacherA.client
        .from("student_memorisation_plans")
        .select("id")
        .eq("id", createdPlanId);
      expect(revokedRead ?? []).toHaveLength(0);

      const { data: revokedUpd } = await teacherA.client
        .from("student_memorisation_plans")
        .update({ new_hifz_target: "تعديل بعد الإلغاء" })
        .eq("id", createdPlanId)
        .select("id");
      expect(revokedUpd ?? []).toHaveLength(0);

      // 4) Atomic event capacity: capacity = 1, two simultaneous registrations -> EXACTLY 1 succeeds
      const { data: ev, error: evErr } = await adminService
        .from("events")
        .insert({
          slug: `atomic-ev-${runTag}`,
          title_ar: "فعالية تزامن",
          starts_at: new Date(Date.now() + 86400000).toISOString(),
          capacity: 1,
          status: "published",
        })
        .select("id")
        .single();
      expect(evErr).toBeNull();
      eventId = ev!.id;

      // Authenticated user CANNOT call register_for_event_atomic directly
      const { error: rpcBlock } = await studentA.client.rpc(
        "register_for_event_atomic",
        {
          p_event_id: eventId,
          p_user_id: studentA.id,
        }
      );
      expect(rpcBlock).not.toBeNull();

      // Fire two simultaneous service-role calls for capacity=1 event
      const [r1, r2] = await Promise.all([
        adminService.rpc("register_for_event_atomic", {
          p_event_id: eventId,
          p_user_id: studentA.id,
        }),
        adminService.rpc("register_for_event_atomic", {
          p_event_id: eventId,
          p_user_id: studentB.id,
        }),
      ]);

      const okCount = [r1.data, r2.data].filter(
        (res) =>
          res &&
          typeof res === "object" &&
          (res as { ok?: boolean }).ok === true
      ).length;
      expect(okCount).toBe(1);

      const { count: regCount } = await adminService
        .from("event_registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", eventId)
        .eq("status", "registered");
      expect(regCount).toBe(1);
    } finally {
      if (eventId) {
        await adminService.from("events").delete().eq("id", eventId);
      }
      if (createdPlanId) {
        await adminService
          .from("student_memorisation_plans")
          .delete()
          .eq("id", createdPlanId);
      }
      if (assignId) {
        await adminService
          .from("teacher_student_assignments")
          .delete()
          .eq("id", assignId);
      }
    }
  });

  it("0057: pending teacher application is readable only by owner/admin and cannot self-approve or escalate role", async () => {
    const { data: appRow, error: insErr } = await adminService
      .from("teacher_applications")
      .insert({
        user_id: studentA.id,
        full_name: "Pending Teacher RLS Test",
        email: studentA.email,
        specialties_ar: "تجويد",
        qualifications_ar: "إجازة اختبار",
        bio_ar: "طلب اختبار أمان",
        status: "pending",
      })
      .select("id")
      .single();
    expect(insErr).toBeNull();
    expect(appRow?.id).toBeTruthy();

    try {
      // Owner (studentA) can read ONLY own application status
      const { data: ownRead } = await studentA.client
        .from("teacher_applications")
        .select("id, status")
        .eq("id", appRow!.id);
      expect(ownRead?.length).toBe(1);
      expect(ownRead?.[0]?.status).toBe("pending");

      // Another student (studentB) CANNOT read studentA's application
      const { data: crossRead } = await studentB.client
        .from("teacher_applications")
        .select("id")
        .eq("id", appRow!.id);
      expect(crossRead?.length ?? 0).toBe(0);

      // Applicant CANNOT self-approve their own teacher_applications row
      await studentA.client
        .from("teacher_applications")
        .update({ status: "approved" })
        .eq("id", appRow!.id);
      const { data: stillPending } = await adminService
        .from("teacher_applications")
        .select("status")
        .eq("id", appRow!.id)
        .single();
      expect(stillPending?.status).toBe("pending");

      // Applicant CANNOT self-escalate profiles.is_teacher = true
      await studentA.client
        .from("profiles")
        .update({ is_teacher: true })
        .eq("id", studentA.id);
      const { data: prof } = await adminService
        .from("profiles")
        .select("is_teacher")
        .eq("id", studentA.id)
        .single();
      expect(prof?.is_teacher).toBe(false);
    } finally {
      if (appRow?.id) {
        await adminService
          .from("teacher_applications")
          .delete()
          .eq("id", appRow.id);
      }
    }
  });
});
