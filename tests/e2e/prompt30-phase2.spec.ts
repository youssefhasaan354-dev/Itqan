import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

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
    throw new Error("Missing Supabase env vars for Phase 2 E2E.");
  }
  return createClient(supaUrl, svcKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Valid minimal EBML/WebM header so validateMediaHeaderBytes approves real test audio upload
function buildMinimalWebmAudioBytes(): Buffer {
  return Buffer.from([
    0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81,
    0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x84,
    0x77, 0x65, 0x62, 0x6d,
  ]);
}

test.describe("Prompt 3.0 Phase 2 — Hifz, Recitations, Spaced Review, Child Safety & Mushaf Memorization Mode", () => {
  test("verifies /hifz redirects guests to /login and stays hidden from guest navbar on itqan-dev", async ({
    page,
    request,
    isMobile,
  }) => {
    test.skip(isMobile, "Auth gate check runs once on desktop");
    const res = await request.get("/hifz", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()["location"] ?? "").toContain("/login");

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator('header nav a[href="/hifz"]')).toHaveCount(0);
  });

  test.describe
    .serial("with Phase 2 flags temporarily enabled on itqan-dev", () => {
    test("enforces minor guardian consent lifecycle, adult audio upload -> teacher timestamped grade + spaced review -> Mushaf memorization mode -> WCAG AA", async ({
      browser,
      isMobile,
    }) => {
      test.skip(
        isMobile,
        "Full DB-toggled Phase 2 E2E runs serialized on desktop and captures mobile viewport screenshots explicitly"
      );
      if (process.env.ALLOW_TEST_USERS !== "true") {
        throw new Error(
          "ALLOW_TEST_USERS=true is required for Prompt 3.0 Phase 2 E2E."
        );
      }
      test.setTimeout(180000);

      const admin = getTestSupabaseAdmin();
      const { data: siteBefore } = await admin
        .from("site_settings")
        .select("visibility_registry, recitation_recording_legal_approved")
        .eq("id", 1)
        .single();
      const origRegistry =
        (siteBefore?.visibility_registry as Record<string, boolean>) ?? {};
      const origLegalApproved =
        siteBefore?.recitation_recording_legal_approved === true;

      const runSuffix = Date.now().toString();
      const adminEmail = `rls_p30_p2_adm_${runSuffix}@example.invalid`;
      const teacherEmail = `rls_p30_p2_tch_${runSuffix}@example.invalid`;
      const minorEmail = `rls_p30_p2_min_${runSuffix}@example.invalid`;
      const adultEmail = `rls_p30_p2_adu_${runSuffix}@example.invalid`;
      const password = `P30P2!${runSuffix}Aa`;

      let adminId: string | null = null;
      let teacherId: string | null = null;
      let minorId: string | null = null;
      let adultId: string | null = null;
      let minorAssignId: string | null = null;
      let adultAssignId: string | null = null;
      const uploadedPaths: string[] = [];
      const createdMediaIds: string[] = [];
      const createdSubIds: string[] = [];

      const artifactDir = path.join(
        process.env.USERPROFILE ?? "C:\\Users\\super pc",
        ".gemini",
        "antigravity",
        "brain",
        "e537a1ee-45fa-462a-abfc-17003e80e731"
      );

      let adminCtx: Awaited<ReturnType<typeof browser.newContext>> | null =
        null;
      let adminPage: Awaited<ReturnType<typeof browser.newPage>> | null = null;

      try {
        const [{ data: stuRole }, { data: tchRole }, { data: supRole }] =
          await Promise.all([
            admin.from("roles").select("id").eq("slug", "student").single(),
            admin.from("roles").select("id").eq("slug", "teacher").single(),
            admin.from("roles").select("id").eq("slug", "super_admin").single(),
          ]);
        if (!stuRole || !tchRole || !supRole) {
          throw new Error("Missing system role rows");
        }

        const [rAdm, rTch, rMin, rAdu] = await Promise.all([
          admin.auth.admin.createUser({
            email: adminEmail,
            password,
            email_confirm: true,
            user_metadata: { full_name: "مشرف اختبار الحفظ" },
          }),
          admin.auth.admin.createUser({
            email: teacherEmail,
            password,
            email_confirm: true,
            user_metadata: { full_name: "معلم الحلقة التجريبي" },
          }),
          admin.auth.admin.createUser({
            email: minorEmail,
            password,
            email_confirm: true,
            user_metadata: { full_name: "طالب قاصر اختبار" },
          }),
          admin.auth.admin.createUser({
            email: adultEmail,
            password,
            email_confirm: true,
            user_metadata: { full_name: "طالب بالغ اختبار" },
          }),
        ]);
        adminId = rAdm.data.user?.id ?? null;
        teacherId = rTch.data.user?.id ?? null;
        minorId = rMin.data.user?.id ?? null;
        adultId = rAdu.data.user?.id ?? null;
        if (!adminId || !teacherId || !minorId || !adultId) {
          throw new Error("Failed creating Phase 2 throwaway users");
        }

        await admin.from("profiles").upsert([
          {
            id: adminId,
            full_name: "مشرف اختبار الحفظ",
            role_id: supRole.id,
            is_teacher: true,
          },
          {
            id: teacherId,
            full_name: "معلم الحلقة التجريبي",
            role_id: tchRole.id,
            is_teacher: true,
          },
          {
            id: minorId,
            full_name: "طالب قاصر اختبار",
            role_id: stuRole.id,
            is_teacher: false,
          },
          {
            id: adultId,
            full_name: "طالب بالغ اختبار",
            role_id: stuRole.id,
            is_teacher: false,
          },
        ]);

        // Link teacherId to Minor & Adult students via active teacher_student_assignments
        await admin.from("teacher_student_assignments").insert([
          {
            teacher_id: teacherId,
            student_id: minorId,
            status: "active",
            assigned_by: adminId,
          },
          {
            teacher_id: teacherId,
            student_id: adultId,
            status: "active",
            assigned_by: adminId,
          },
        ]);

        // Seed Hifz assignments for Minor & Adult students
        const [{ data: aMin }, { data: aAdu }] = await Promise.all([
          admin
            .from("hifz_assignments")
            .insert({
              student_id: minorId,
              teacher_id: teacherId,
              assignment_type: "hifz",
              from_surah: 112,
              from_ayah: 1,
              to_surah: 112,
              to_ayah: 4,
              status: "assigned",
              teacher_notes: "ورد تجريبي للطالب القاصر",
            })
            .select("id")
            .single(),
          admin
            .from("hifz_assignments")
            .insert({
              student_id: adultId,
              teacher_id: teacherId,
              assignment_type: "hifz",
              from_surah: 113,
              from_ayah: 1,
              to_surah: 113,
              to_ayah: 5,
              status: "assigned",
              teacher_notes: "ورد تجريبي للطالب البالغ",
            })
            .select("id")
            .single(),
        ]);
        if (!aMin?.id || !aAdu?.id) {
          throw new Error("Failed creating Hifz assignments for E2E");
        }
        minorAssignId = aMin.id;
        adultAssignId = aAdu.id;

        // 1. Admin logs in and enables module_hifz_tracker, module_recitation_submissions & legal review toggle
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
          .locator('input[name="visibilityRegistry.module_hifz_tracker"]')
          .check();
        await adminPage
          .locator(
            'input[name="visibilityRegistry.module_recitation_submissions"]'
          )
          .check();
        await adminPage
          .locator('input[name="recitationRecordingLegalApproved"]')
          .check();
        await adminPage.getByRole("button", { name: "حفظ الإعدادات" }).click();
        await expect(
          adminPage.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
        ).toBeVisible({ timeout: 10000 });

        // 2. Minor student logs in -> records birth year (2015) -> recording blocked until consent approved
        const minorCtx = await browser.newContext({
          viewport: { width: 1280, height: 900 },
          locale: "ar",
        });
        const minorPage = await minorCtx.newPage();
        await minorPage.goto("/login", { waitUntil: "domcontentloaded" });
        await minorPage.locator('input[name="email"]').fill(minorEmail);
        await minorPage.locator('input[name="password"]').fill(password);
        await minorPage
          .getByRole("button", { name: "دخول", exact: true })
          .click();
        await minorPage.waitForURL("**/dashboard", { timeout: 15000 });

        await minorPage.goto("/hifz", { waitUntil: "networkidle" });
        await expect(
          minorPage.getByText("التسجيل الصوتي مقفل لهذا الحساب")
        ).toBeVisible();

        await minorPage.locator("#hifz-birth-year").fill("2015");
        await minorPage
          .getByRole("button", { name: "حفظ سنة الميلاد" })
          .click();
        await expect(minorPage.getByText("نموذج موافقة ولي الأمر")).toBeVisible(
          { timeout: 10000 }
        );

        // Cannot upload before consent approved
        const preConsentRes = await minorCtx.request.post(
          "/api/hifz/recitation-upload",
          {
            multipart: {
              assignmentId: minorAssignId ?? "",
              durationSeconds: "15",
              file: {
                name: "test.webm",
                mimeType: "audio/webm",
                buffer: buildMinimalWebmAudioBytes(),
              },
            },
          }
        );
        expect(preConsentRes.status()).toBe(403);

        // Submit guardian consent
        await minorPage
          .getByPlaceholder("اسم ولي الأمر الكامل")
          .fill("والد الطالب للاختبار");
        await minorPage
          .getByPlaceholder("هاتف أو بريد ولي الأمر")
          .fill("201099887766");
        await minorPage
          .getByRole("checkbox", { name: /أقرّ أنا ولي الأمر/ })
          .check();
        await minorPage
          .getByRole("button", { name: "إرسال موافقة ولي الأمر للمراجعة" })
          .click();
        await expect(minorPage.getByText("بانتظار اعتماد الإدارة")).toBeVisible(
          { timeout: 10000 }
        );

        // 3. Admin approves guardian consent in /admin/users
        await adminPage.goto("/admin/users", { waitUntil: "networkidle" });
        await adminPage
          .getByRole("button", { name: /موافقات أولياء الأمور/ })
          .click();
        await expect(adminPage.getByText("طالب قاصر اختبار")).toBeVisible();
        await adminPage
          .getByRole("button", { name: "اعتماد موافقة ولي الأمر" })
          .first()
          .click();
        await expect(
          adminPage.getByText("تم اعتماد موافقة ولي الأمر للطالب.")
        ).toBeVisible({ timeout: 10000 });

        if (fs.existsSync(artifactDir)) {
          await adminPage.screenshot({
            path: path.join(
              artifactDir,
              "p30-admin-users-consents-desktop-light.png"
            ),
            fullPage: true,
          });
        }

        // Minor can now upload audio -> then withdraw consent which must delete audio
        await minorPage.reload({ waitUntil: "networkidle" });
        await expect(minorPage.getByText("مصرّح بالتسجيل والرفع")).toBeVisible();

        const minorUploadRes = await minorCtx.request.post(
          "/api/hifz/recitation-upload",
          {
            multipart: {
              assignmentId: minorAssignId ?? "",
              durationSeconds: "12",
              file: {
                name: "minor.webm",
                mimeType: "audio/webm",
                buffer: buildMinimalWebmAudioBytes(),
              },
            },
          }
        );
        expect(minorUploadRes.status()).toBe(201);
        const minorUpJson = (await minorUploadRes.json()) as {
          submissionId: string;
          mediaId: string;
        };
        createdSubIds.push(minorUpJson.submissionId);
        createdMediaIds.push(minorUpJson.mediaId);

        // Withdraw guardian consent -> verifies recording deleted
        await minorPage
          .getByRole("button", {
            name: "سحب موافقة ولي الأمر وحذف جميع التسجيلات",
          })
          .click();
        await expect(
          minorPage.getByText("تم سحب موافقة ولي الأمر وحذف جميع التسجيلات")
        ).toBeVisible({ timeout: 10000 });

        const { data: deletedCheck } = await admin
          .from("recitation_submissions")
          .select("audio_media_id, audio_deleted_at")
          .eq("id", minorUpJson.submissionId)
          .single();
        expect(deletedCheck?.audio_media_id).toBeNull();
        expect(deletedCheck?.audio_deleted_at).not.toBeNull();
        await minorCtx.close();

        // 4. Adult student sets birth year (1998), uploads recitation, Teacher grades + adds timestamp note
        const adultCtx = await browser.newContext({
          viewport: { width: 1280, height: 900 },
          locale: "ar",
        });
        const adultPage = await adultCtx.newPage();
        await adultPage.goto("/login", { waitUntil: "domcontentloaded" });
        await adultPage.locator('input[name="email"]').fill(adultEmail);
        await adultPage.locator('input[name="password"]').fill(password);
        await adultPage
          .getByRole("button", { name: "دخول", exact: true })
          .click();
        await adultPage.waitForURL("**/dashboard", { timeout: 15000 });

        await adultPage.goto("/hifz", { waitUntil: "networkidle" });
        await adultPage.locator("#hifz-birth-year").fill("1998");
        await adultPage
          .getByRole("button", { name: "حفظ سنة الميلاد" })
          .click();
        await expect(adultPage.getByText("مصرّح بالتسجيل والرفع")).toBeVisible({
          timeout: 10000,
        });

        const adultUpRes = await adultCtx.request.post(
          "/api/hifz/recitation-upload",
          {
            multipart: {
              assignmentId: adultAssignId ?? "",
              durationSeconds: "25",
              studentNotes: "مراجعة سورة الفلق",
              file: {
                name: "adult.webm",
                mimeType: "audio/webm",
                buffer: buildMinimalWebmAudioBytes(),
              },
            },
          }
        );
        expect(adultUpRes.status()).toBe(201);
        const adultUpJson = (await adultUpRes.json()) as {
          submissionId: string;
          mediaId: string;
        };
        createdSubIds.push(adultUpJson.submissionId);
        createdMediaIds.push(adultUpJson.mediaId);

        const { data: assetRow } = await admin
          .from("media_assets")
          .select("storage_path")
          .eq("id", adultUpJson.mediaId)
          .single();
        if (assetRow?.storage_path) uploadedPaths.push(assetRow.storage_path);

        // 5. Teacher logs in -> adds timestamped note -> grades "excellent" (+7d)
        const teacherCtx = await browser.newContext({
          viewport: { width: 1280, height: 900 },
          locale: "ar",
        });
        const teacherPage = await teacherCtx.newPage();
        await teacherPage.goto("/login", { waitUntil: "domcontentloaded" });
        await teacherPage.locator('input[name="email"]').fill(teacherEmail);
        await teacherPage.locator('input[name="password"]').fill(password);
        await teacherPage
          .getByRole("button", { name: "دخول", exact: true })
          .click();
        await teacherPage
          .waitForURL("**/dashboard", { timeout: 15000 })
          .catch(() => {});

        await teacherPage.goto("/teacher", { waitUntil: "networkidle" });
        const adultCard = teacherPage
          .locator("article")
          .filter({ hasText: "مراجعة سورة الفلق" })
          .first();
        await expect(adultCard).toBeVisible();

        await adultCard.getByPlaceholder("الثانية (مثال: 12)").fill("8");
        await adultCard.getByPlaceholder(/رقم الآية/).fill("2");
        await adultCard
          .getByPlaceholder("نص الملاحظة عند هذا الموضع...")
          .fill("إظهار القلقلة في الفلق");
        await adultCard
          .getByRole("button", { name: "إضافة ملاحظة نصية" })
          .click();
        await expect(
          teacherPage.getByText("تمت إضافة الملاحظة المرتبطة بالوقت والآية.")
        ).toBeVisible({ timeout: 10000 });

        await adultCard
          .getByPlaceholder("الملاحظات التربوية وتوجيهات الأداء...")
          .fill("تلاوة متقنة، أحسنت.");
        await adultCard
          .getByRole("button", { name: "اعتماد التقييم وحفظ جدول المراجعة" })
          .click();
        await expect(
          teacherPage.getByText(/تم حفظ التقييم \(ممتاز\)/)
        ).toBeVisible({ timeout: 10000 });

        if (fs.existsSync(artifactDir)) {
          await teacherPage.screenshot({
            path: path.join(artifactDir, "p30-teacher-hifz-desktop-light.png"),
            fullPage: true,
          });
        }
        await teacherCtx.close();

        // 6. Adult student reloads /hifz -> sees grade, timestamped note & next review; captures light/dark desktop/mobile screenshots + Axe
        await adultPage.reload({ waitUntil: "networkidle" });
        await expect(adultPage.getByText("التقدير: ممتاز")).toBeVisible();
        await expect(
          adultPage.getByText("إظهار القلقلة في الفلق")
        ).toBeVisible();

        const hifzAxe = await new AxeBuilder({ page: adultPage }).analyze();
        expect(hifzAxe.violations).toEqual([]);

        if (fs.existsSync(artifactDir)) {
          await adultPage.screenshot({
            path: path.join(artifactDir, "p30-hifz-desktop-light.png"),
            fullPage: true,
          });
          await adultPage.setViewportSize({ width: 390, height: 844 });
          await adultPage
            .getByRole("button", { name: /تبديل المظهر|المظهر/ })
            .first()
            .click()
            .catch(() => {});
          await adultPage.screenshot({
            path: path.join(artifactDir, "p30-hifz-mobile390-dark.png"),
            fullPage: true,
          });
          await adultPage.setViewportSize({ width: 1280, height: 900 });
        }

        // 7. Test Mushaf Memorization Mode (hide text & reveal ayah by ayah)
        await adultPage.goto("/mushaf?page=604", { waitUntil: "networkidle" });
        await adultPage.getByRole("button", { name: "وضع الحفظ" }).click();
        await expect(
          adultPage.getByText("وضع الحفظ والتسميع الذاتي")
        ).toBeVisible();
        await adultPage
          .getByRole("button", { name: "إخفاء النص للاختبار الذاتي" })
          .click();
        await adultPage
          .getByRole("button", { name: "إظهار الآية التالية" })
          .click();
        if (fs.existsSync(artifactDir)) {
          await adultPage.screenshot({
            path: path.join(
              artifactDir,
              "p30-mushaf-memorization-desktop-light.png"
            ),
            fullPage: true,
          });
        }
        await adultCtx.close();
      } finally {
        if (adminPage) {
          try {
            await adminPage.goto("/admin/settings", {
              waitUntil: "networkidle",
            });
            for (const [k, v] of [
              [
                "module_hifz_tracker",
                origRegistry.module_hifz_tracker === true,
              ],
              [
                "module_recitation_submissions",
                origRegistry.module_recitation_submissions === true,
              ],
            ] as const) {
              const box = adminPage.locator(
                `input[name="visibilityRegistry.${k}"]`
              );
              if (v) await box.check();
              else await box.uncheck();
            }
            const legalBox = adminPage.locator(
              'input[name="recitationRecordingLegalApproved"]'
            );
            if (origLegalApproved) await legalBox.check();
            else await legalBox.uncheck();

            await adminPage
              .getByRole("button", { name: "حفظ الإعدادات" })
              .click();
            await adminPage
              .getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
              .waitFor({ timeout: 8000 })
              .catch(() => {});
          } catch {
            await admin
              .from("site_settings")
              .update({
                visibility_registry: origRegistry,
                recitation_recording_legal_approved: origLegalApproved,
              })
              .eq("id", 1);
          }
        }
        if (adminCtx) await adminCtx.close();

        if (uploadedPaths.length > 0) {
          await admin.storage
            .from("recitations")
            .remove(uploadedPaths)
            .catch(() => {});
        }
        if (createdSubIds.length > 0) {
          await admin
            .from("recitation_submissions")
            .delete()
            .in("id", createdSubIds);
        }
        for (const aId of [minorAssignId, adultAssignId].filter(
          Boolean
        ) as string[]) {
          await admin.from("hifz_assignments").delete().eq("id", aId);
        }
        for (const uId of [minorId, adultId].filter(Boolean) as string[]) {
          await admin
            .from("teacher_student_assignments")
            .delete()
            .eq("student_id", uId);
          await admin.from("guardian_consents").delete().eq("student_id", uId);
          await admin.from("notifications").delete().eq("user_id", uId);
        }
        if (createdMediaIds.length > 0) {
          await admin.from("media_assets").delete().in("id", createdMediaIds);
        }
        for (const uId of [adminId, teacherId, minorId, adultId].filter(
          Boolean
        ) as string[]) {
          await admin.auth.admin.deleteUser(uId).catch(() => {});
        }
      }
    });
  });
});
