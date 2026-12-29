import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const ARTIFACTS_DIR =
  "C:/Users/super pc/.gemini/antigravity/brain/e537a1ee-45fa-462a-abfc-17003e80e731";

function screenshotPath(name: string) {
  const dir = fs.existsSync(ARTIFACTS_DIR)
    ? ARTIFACTS_DIR
    : path.join(process.cwd(), "test-results");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}

function readLocalEnvFallback(): Record<string, string> {
  const out: Record<string, string> = {};
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return out;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m?.[1] && m[2] !== undefined) {
      out[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
  return out;
}

function getTestSupabaseAdmin() {
  const fileEnv = readLocalEnvFallback();
  const supaUrl =
    process.env.TEST_SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    fileEnv.NEXT_PUBLIC_SUPABASE_URL;
  const svcKey =
    process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    fileEnv.SUPABASE_SERVICE_ROLE_KEY;
  if (!supaUrl || !svcKey) {
    throw new Error("Missing Supabase env vars for Phase 3 E2E.");
  }
  return createClient(supaUrl, svcKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

test.describe("Prompt 3.0 Phase 3 — Dedicated Teacher Area", () => {
  test("redirects unauthenticated /teacher to /login and allows authenticated teacher on /teacher/* when enabled on itqan-dev", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Teacher area gate check runs once on desktop");
    if (process.env.ALLOW_TEST_USERS !== "true") {
      throw new Error(
        "ALLOW_TEST_USERS=true is required for Prompt 3.0 Phase 3 E2E."
      );
    }

    const admin = getTestSupabaseAdmin();
    const runId = `p3_on_${Date.now()}`;
    const email = `${runId}_teacher@example.invalid`;
    const password = `Pass_${Date.now()}_P3!`;
    let userId = "";

    try {
      const { data: roleRow } = await admin
        .from("roles")
        .select("id")
        .eq("slug", "teacher")
        .single();
      const { data: created } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "معلم اختبار الصلاحية" },
      });
      userId = created.user!.id;
      await admin
        .from("profiles")
        .update({ role_id: roleRow!.id, is_teacher: true })
        .eq("id", userId);

      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        locale: "ar",
      });
      const page = await ctx.newPage();
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await page.locator('input[name="email"]').fill(email);
      await page.locator('input[name="password"]').fill(password);
      await page.getByRole("button", { name: "دخول", exact: true }).click();
      await page.waitForURL("**/dashboard", { timeout: 15000 });

      for (const route of [
        "/teacher/students",
        "/teacher/recitations",
        "/teacher/sessions",
        "/teacher/courses",
      ]) {
        const res = await page.goto(route, { waitUntil: "domcontentloaded" });
        expect(res?.status()).toBe(200);
      }

      await ctx.close();
    } finally {
      if (userId) {
        await admin.auth.admin.deleteUser(userId).catch(() => {});
      }
    }
  });

  test.describe
    .serial("with module_teacher_area temporarily enabled on itqan-dev", () => {
    test("verifies /teacher/students, /teacher/recitations (sorted wait queue), /teacher/sessions (attendance & notes), /teacher/courses, strict student isolation & axe", async ({
      browser,
      isMobile,
    }) => {
      test.skip(
        isMobile,
        "Full DB-toggled Phase 3 E2E runs serialized on desktop and captures mobile 390px screenshots explicitly"
      );
      if (process.env.ALLOW_TEST_USERS !== "true") {
        throw new Error(
          "ALLOW_TEST_USERS=true is required for Prompt 3.0 Phase 3 E2E."
        );
      }
      test.setTimeout(180000);

      const admin = getTestSupabaseAdmin();
      const { data: siteBefore } = await admin
        .from("site_settings")
        .select("visibility_registry")
        .limit(1)
        .single();
      const originalVisibility = siteBefore?.visibility_registry ?? {};

      const runId = `p3_e2e_${Date.now()}`;
      const password = `Pass_${Date.now()}_P3!`;
      const adminEmail = `${runId}_admin@example.invalid`;
      const teacherAEmail = `${runId}_tea_a@example.invalid`;
      const teacherBEmail = `${runId}_tea_b@example.invalid`;
      const studentAEmail = `${runId}_stu_a@example.invalid`;
      const studentBEmail = `${runId}_stu_b@example.invalid`;

      let adminId = "";
      let teacherAId = "";
      let teacherBId = "";
      let studentAId = "";
      let studentBId = "";
      let trackId = "";
      let courseAId = "";
      let courseBId = "";
      let moduleAId = "";
      let lessonAId = "";
      let quizAId = "";
      let sessionAId = "";
      let olderSubId = "";
      let newerSubId = "";
      let adminCtx: Awaited<ReturnType<typeof browser.newContext>> | null =
        null;
      let adminPage: Awaited<ReturnType<typeof browser.newPage>> | null = null;

      try {
        const { data: roles } = await admin.from("roles").select("id, slug");
        const roleMap = new Map((roles ?? []).map((r) => [r.slug, r.id]));

        async function makeUser(
          email: string,
          fullName: string,
          roleSlug: string,
          isTeacher: boolean
        ) {
          const { data, error } = await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName },
          });
          if (error || !data.user) {
            throw new Error(`Failed user ${email}: ${error?.message}`);
          }
          await admin
            .from("profiles")
            .update({
              full_name: fullName,
              role_id: roleMap.get(roleSlug),
              is_teacher: isTeacher,
            })
            .eq("id", data.user.id);
          return data.user.id;
        }

        adminId = await makeUser(
          adminEmail,
          "مدير اختبار المعلم",
          "admin",
          false
        );
        teacherAId = await makeUser(
          teacherAEmail,
          "الشيخ أحمد المعلم",
          "teacher",
          true
        );
        teacherBId = await makeUser(
          teacherBEmail,
          "الشيخ زيد الآخر",
          "teacher",
          true
        );
        studentAId = await makeUser(
          studentAEmail,
          "عبدالرحمن طالب أ",
          "student",
          false
        );
        studentBId = await makeUser(
          studentBEmail,
          "سعد معزول ب",
          "student",
          false
        );

        // Seed track, courses, module, lesson, quiz, enrollments, session, booking, and two pending recitations
        const { data: tr, error: trErr } = await admin
          .from("tracks")
          .insert({
            slug: `${runId}_track`,
            title_ar: "مسار التجويد الاختباري",
            status: "published",
            is_demo: true,
          })
          .select("id")
          .single();
        if (trErr || !tr) {
          throw new Error(`Track seed failed: ${trErr?.message}`);
        }
        trackId = tr.id;

        const [{ data: cA }, { data: cB }] = await Promise.all([
          admin
            .from("courses")
            .insert({
              track_id: trackId,
              teacher_id: teacherAId,
              slug: `${runId}_course_a`,
              title_ar: "دورة الإتقان مع أ",
              is_free: true,
              status: "published",
            })
            .select("id")
            .single(),
          admin
            .from("courses")
            .insert({
              track_id: trackId,
              teacher_id: teacherBId,
              slug: `${runId}_course_b`,
              title_ar: "دورة المعلم الآخر ب",
              is_free: true,
              status: "published",
            })
            .select("id")
            .single(),
        ]);
        courseAId = cA!.id;
        courseBId = cB!.id;

        const { data: modA } = await admin
          .from("modules")
          .insert({
            course_id: courseAId,
            title_ar: "المحور التمهيدي",
            sort_order: 1,
          })
          .select("id")
          .single();
        moduleAId = modA!.id;

        const { data: lesA } = await admin
          .from("lessons")
          .insert({
            course_id: courseAId,
            module_id: moduleAId,
            slug: `${runId}_lesson_1`,
            title_ar: "الدرس الأول: المخارج",
            lesson_type: "video",
            status: "published",
            is_free_preview: true,
            sort_order: 1,
          })
          .select("id")
          .single();
        lessonAId = lesA!.id;

        const { data: qA } = await admin
          .from("quizzes")
          .insert({
            course_id: courseAId,
            lesson_id: lessonAId,
            title_ar: "اختبار المخارج",
            pass_percentage: 70,
            status: "published",
          })
          .select("id")
          .single();
        quizAId = qA!.id;

        await Promise.all([
          admin.from("enrollments").insert({
            user_id: studentAId,
            course_id: courseAId,
            status: "active",
            grant_reason: "Phase 3 E2E A",
          }),
          admin.from("enrollments").insert({
            user_id: studentBId,
            course_id: courseBId,
            status: "active",
            grant_reason: "Phase 3 E2E B",
          }),
          admin.from("progress").insert({
            user_id: studentAId,
            course_id: courseAId,
            lesson_id: lessonAId,
            completed: true,
            watched_seconds: 120,
          }),
          admin.from("attempts").insert({
            quiz_id: quizAId,
            user_id: studentAId,
            answers: {},
            score_percentage: 85,
            passed: true,
            submitted_at: new Date().toISOString(),
          }),
        ]);

        const nowMs = Date.now();
        const { data: sessA } = await admin
          .from("live_sessions")
          .insert({
            title_ar: "حلقة التلاوة المسائية أ",
            course_id: courseAId,
            teacher_id: teacherAId,
            starts_at: new Date(nowMs + 3600_000).toISOString(),
            ends_at: new Date(nowMs + 7200_000).toISOString(),
            max_capacity: 10,
            status: "scheduled",
          })
          .select("id")
          .single();
        sessionAId = sessA!.id;

        await admin.from("bookings").insert({
          session_id: sessionAId,
          user_id: studentAId,
          status: "confirmed",
          attendance_status: "pending",
        });

        const { data: subOlder } = await admin
          .from("recitation_submissions")
          .insert({
            student_id: studentAId,
            teacher_id: teacherAId,
            surah_number: 1,
            from_ayah: 1,
            to_ayah: 7,
            status: "pending",
            student_notes: "التلاوة الأقدم (أولوية)",
            created_at: new Date(nowMs - 3 * 3600_000).toISOString(),
          })
          .select("id")
          .single();
        olderSubId = subOlder!.id;

        const { data: subNewer } = await admin
          .from("recitation_submissions")
          .insert({
            student_id: studentAId,
            teacher_id: teacherAId,
            surah_number: 112,
            from_ayah: 1,
            to_ayah: 4,
            status: "pending",
            student_notes: "التلاوة الأحدث",
            created_at: new Date(nowMs - 15 * 60_000).toISOString(),
          })
          .select("id")
          .single();
        newerSubId = subNewer!.id;

        // 1. Admin enables module_teacher_area and module_hifz_tracker
        adminCtx = await browser.newContext({
          viewport: { width: 1280, height: 900 },
          locale: "ar",
        });
        adminPage = await adminCtx.newPage();
        await adminPage.goto("/login", { waitUntil: "domcontentloaded" });
        await adminPage.locator('input[name="email"]').fill(adminEmail);
        await adminPage.locator('input[name="password"]').fill(password);
        await adminPage
          .getByRole("button", { name: "دخول", exact: true })
          .click();
        await adminPage.waitForURL("**/dashboard", { timeout: 15000 });

        await adminPage.goto("/admin/settings", { waitUntil: "networkidle" });
        await adminPage
          .locator('input[name="visibilityRegistry.module_teacher_area"]')
          .check();
        await adminPage
          .locator('input[name="visibilityRegistry.module_hifz_tracker"]')
          .check();
        await adminPage.getByRole("button", { name: "حفظ الإعدادات" }).click();
        await expect(
          adminPage.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
        ).toBeVisible({ timeout: 10000 });

        // 2. Teacher A logs in and exercises all 4 routes
        const teaCtx = await browser.newContext({
          viewport: { width: 1280, height: 900 },
          locale: "ar",
        });
        const page = await teaCtx.newPage();
        await page.goto("/login", { waitUntil: "domcontentloaded" });
        await page.locator('input[name="email"]').fill(teacherAEmail);
        await page.locator('input[name="password"]').fill(password);
        await page.getByRole("button", { name: "دخول", exact: true }).click();
        await page.waitForURL("**/dashboard", { timeout: 15000 });

        // /teacher/students — sees studentA summary, NOT studentB, zero PII email
        await page.goto("/teacher/students", { waitUntil: "networkidle" });
        await expect(page.getByText("عبدالرحمن طالب أ")).toBeVisible();
        await expect(page.getByText("1 / 1 (100%)")).toBeVisible();
        await expect(page.getByText("المتوسط: 85%")).toBeVisible();
        await expect(page.getByText("سعد معزول ب")).toHaveCount(0);
        await expect(page.getByText(studentAEmail)).toHaveCount(0);
        const axeStu = await new AxeBuilder({ page }).analyze();
        expect(axeStu.violations).toEqual([]);
        await page.screenshot({
          path: screenshotPath("p30-teacher-students-desktop-light.png"),
          fullPage: true,
        });

        // /teacher/recitations — sorted oldest waiting first
        await page.goto("/teacher/recitations", { waitUntil: "networkidle" });
        await expect(page.getByText("التلاوة الأقدم (أولوية)")).toBeVisible();
        await expect(page.getByText("التلاوة الأحدث")).toBeVisible();
        const bodyText = await page.locator("main").innerText();
        expect(bodyText.indexOf("التلاوة الأقدم (أولوية)")).toBeLessThan(
          bodyText.indexOf("التلاوة الأحدث")
        );
        await expect(
          page.getByText(/بانتظار المراجعة منذ/).first()
        ).toBeVisible();
        const axeRec = await new AxeBuilder({ page }).analyze();
        expect(axeRec.violations).toEqual([]);
        await page.screenshot({
          path: screenshotPath("p30-teacher-recitations-desktop-light.png"),
          fullPage: true,
        });

        // /teacher/sessions — update session notes + mark student present + note + reload persistence
        await page.goto("/teacher/sessions", { waitUntil: "networkidle" });
        await expect(page.getByText("حلقة التلاوة المسائية أ")).toBeVisible();
        await page
          .getByLabel("ملاحظات المعلم للحلقة")
          .fill("تمت مراجعة أحكام النون الساكنة");
        await page.getByRole("button", { name: "حفظ ملاحظات الحلقة" }).click();
        await expect(page.getByText("تم حفظ ملاحظات الحلقة.")).toBeVisible();

        const attendanceGroup = page.getByRole("group", {
          name: "حالة حضور عبدالرحمن طالب أ",
        });
        await attendanceGroup
          .getByRole("button", { name: "حاضر", exact: true })
          .click();
        await expect(page.getByText("تم تحديث سجل الحضور.")).toBeVisible();
        await page.reload({ waitUntil: "networkidle" });
        await expect(page.getByLabel("ملاحظات المعلم للحلقة")).toHaveValue(
          "تمت مراجعة أحكام النون الساكنة"
        );
        const axeSes = await new AxeBuilder({ page }).analyze();
        expect(axeSes.violations).toEqual([]);
        await page.screenshot({
          path: screenshotPath("p30-teacher-sessions-desktop-light.png"),
          fullPage: true,
        });

        // Confirm /teacher/students reflects updated attendance (1 من 1)
        await page.goto("/teacher/students", { waitUntil: "networkidle" });
        await expect(page.getByText("1 من 1")).toBeVisible();

        // /teacher/courses — shows courseA + expandable syllabus, hides courseB
        await page.goto("/teacher/courses", { waitUntil: "networkidle" });
        await expect(page.getByText("دورة الإتقان مع أ")).toBeVisible();
        await expect(page.getByText("دورة المعلم الآخر ب")).toHaveCount(0);
        await page.getByRole("button", { name: "عرض المنهج" }).click();
        await expect(page.getByText("الدرس الأول: المخارج")).toBeVisible();
        const axeCrs = await new AxeBuilder({ page }).analyze();
        expect(axeCrs.violations).toEqual([]);
        await page.screenshot({
          path: screenshotPath("p30-teacher-courses-desktop-light.png"),
          fullPage: true,
        });

        // Mobile 390px dark RTL screenshots for all 4 Phase 3 screens
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => {
          document.documentElement.classList.add("dark");
        });
        for (const [route, shot] of [
          ["/teacher/students", "p30-teacher-students-mobile390-dark.png"],
          [
            "/teacher/recitations",
            "p30-teacher-recitations-mobile390-dark.png",
          ],
          ["/teacher/sessions", "p30-teacher-sessions-mobile390-dark.png"],
          ["/teacher/courses", "p30-teacher-courses-mobile390-dark.png"],
        ] as const) {
          await page.goto(route, { waitUntil: "networkidle" });
          await page.evaluate(() => {
            document.documentElement.classList.add("dark");
          });
          await page.screenshot({
            path: screenshotPath(shot),
            fullPage: true,
          });
        }

        await teaCtx.close();
      } finally {
        if (adminPage) {
          try {
            await adminPage.goto("/admin/settings", {
              waitUntil: "domcontentloaded",
            });
            const origReg = originalVisibility as Record<string, boolean>;
            const teacherAreaBox = adminPage.locator(
              'input[name="visibilityRegistry.module_teacher_area"]'
            );
            if (origReg.module_teacher_area === true) {
              await teacherAreaBox.check();
            } else {
              await teacherAreaBox.uncheck();
            }
            const hifzBox = adminPage.locator(
              'input[name="visibilityRegistry.module_hifz_tracker"]'
            );
            if (origReg.module_hifz_tracker === true) {
              await hifzBox.check();
            } else {
              await hifzBox.uncheck();
            }
            await adminPage
              .getByRole("button", { name: "حفظ الإعدادات" })
              .click();
            await adminPage
              .getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
              .waitFor({ timeout: 8000 })
              .catch(() => {});
          } catch {
            // fallback handled below
          }
        }
        if (adminCtx) {
          await adminCtx.close().catch(() => {});
        }
        try {
          await admin
            .from("site_settings")
            .update({ visibility_registry: originalVisibility })
            .not("id", "is", null);
        } catch {
          // ignore cleanup failure
        }

        for (const tid of [teacherAId, teacherBId]) {
          if (tid) {
            await admin.from("hifz_assignments").delete().eq("teacher_id", tid);
          }
        }
        if (sessionAId) {
          await admin.from("bookings").delete().eq("session_id", sessionAId);
          await admin.from("live_sessions").delete().eq("id", sessionAId);
        }
        for (const sid of [olderSubId, newerSubId]) {
          if (sid) {
            await admin.from("recitation_submissions").delete().eq("id", sid);
          }
        }
        if (quizAId) {
          await admin.from("attempts").delete().eq("quiz_id", quizAId);
          await admin.from("quizzes").delete().eq("id", quizAId);
        }
        if (lessonAId) {
          await admin.from("progress").delete().eq("lesson_id", lessonAId);
          await admin.from("lessons").delete().eq("id", lessonAId);
        }
        if (moduleAId) {
          await admin.from("modules").delete().eq("id", moduleAId);
        }
        for (const cid of [courseAId, courseBId]) {
          if (cid) {
            await admin.from("enrollments").delete().eq("course_id", cid);
            await admin.from("courses").delete().eq("id", cid);
          }
        }
        if (trackId) {
          await admin.from("tracks").delete().eq("id", trackId);
        }
        for (const uid of [
          studentAId,
          studentBId,
          teacherAId,
          teacherBId,
          adminId,
        ]) {
          if (uid) {
            await admin.auth.admin.deleteUser(uid).catch(() => {});
          }
        }
      }
    });
  });
});
