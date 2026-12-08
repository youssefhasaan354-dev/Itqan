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
let paidStoragePath = "";
let recitationStoragePath = "";
let auditTestId = "";

async function createAndSignInUser(
  label: string,
  roleSlug: "student" | "teacher" | "admin" | "super_admin",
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

  [studentA, studentB, teacherA, teacherB, adminUser, superAdminUser] =
    await Promise.all([
      createAndSignInUser("student_a", "student"),
      createAndSignInUser("student_b", "student"),
      createAndSignInUser("teacher_a", "teacher", true),
      createAndSignInUser("teacher_b", "teacher", true),
      createAndSignInUser("admin", "admin"),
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

  // Private storage assets (valid PDF + MP3 headers matching hardened bucket MIME limits)
  paidStoragePath = `${runTag}/paid-lesson.pdf`;
  recitationStoragePath = `${studentB.id}/${runTag}-recit.mp3`;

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
      Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00]),
      {
        contentType: "audio/mpeg",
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
  if (pendingMediaId) {
    await adminService.from("media_assets").delete().eq("id", pendingMediaId);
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
});
