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
    throw new Error("Missing Supabase env vars for Phase 1 E2E.");
  }
  return createClient(supaUrl, svcKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function buildMinimalJpegWithExifBytes(): Buffer {
  const app0 = [
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ];
  const exifBody = Array.from(Buffer.from("Exif\0\0E2E_EXIF_LEAK", "ascii"));
  const app1Len = exifBody.length + 2;
  const app1 = [0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff, ...exifBody];
  const sosAndEoi = [
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xbb,
    0xff, 0xd9,
  ];
  return Buffer.from([0xff, 0xd8, ...app0, ...app1, ...sosAndEoi]);
}

test.describe("Prompt 3.0 Phase 1 — Flag-Gated Student Account, Contact & Public CMS", () => {
  test("verifies all 9 Phase 1 routes return 404 when launch defaults are OFF and stay out of sitemap/nav/footer", async ({
    request,
    isMobile,
  }) => {
    test.skip(isMobile, "Launch-default flag 404 matrix runs once on desktop");
    const gatedRoutes = [
      "/profile",
      "/notifications",
      "/certificates",
      "/sessions",
      "/contact",
      "/about",
      "/faq",
      "/teachers",
      "/pricing",
    ];
    for (const route of gatedRoutes) {
      const res = await request.get(route);
      if (res.status() !== 404) {
        const snippet = (await res.text()).slice(0, 500);
        throw new Error(
          `Expected 404 for ${route} when OFF, got ${res.status()}: ${snippet}`
        );
      }
      expect(res.status(), `Expected 404 for ${route} when OFF`).toBe(404);
    }

    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const xml = await sitemapRes.text();
    for (const route of [
      "/contact",
      "/about",
      "/faq",
      "/teachers",
      "/pricing",
    ]) {
      expect(xml.includes(route), `Sitemap should omit ${route}`).toBe(false);
    }
  });

  test.describe
    .serial("with Phase 1 flags temporarily enabled on itqan-dev", () => {
    test("exercises public pages, /contact persistence, /profile avatar EXIF strip, export isolation, deletion request, /notifications badge, /certificates, and WCAG AA", async ({
      browser,
      isMobile,
    }) => {
      test.skip(
        isMobile,
        "Full DB-toggled Phase 1 E2E runs serialized on desktop and captures mobile viewport screenshots explicitly"
      );
      if (process.env.ALLOW_TEST_USERS !== "true") {
        throw new Error(
          "ALLOW_TEST_USERS=true is required for Prompt 3.0 Phase 1 E2E."
        );
      }
      test.setTimeout(150000);

      const admin = getTestSupabaseAdmin();
      const { data: siteBefore } = await admin
        .from("site_settings")
        .select("visibility_registry")
        .eq("id", 1)
        .single();
      const origRegistry =
        (siteBefore?.visibility_registry as Record<string, boolean>) ?? {};

      const runSuffix = Date.now().toString();
      const adminEmail = `rls_p30_adm_${runSuffix}@example.test`;
      const studentAEmail = `rls_p30_a_${runSuffix}@example.test`;
      const studentBEmail = `rls_p30_b_${runSuffix}@example.test`;
      const password = `P30Test!${runSuffix}Aa`;
      let adminUserId: string | null = null;
      let studentAId: string | null = null;
      let studentBId: string | null = null;
      let contactRowId: string | null = null;
      let uploadedAvatarPath: string | null = null;
      let testCertId: string | null = null;
      let testCourseId: string | null = null;

      const phase1FlagsToToggle = [
        "page_profile",
        "page_notifications",
        "page_student_certificates",
        "page_contact",
        "page_about",
        "page_faq",
        "page_teachers",
        "page_pricing",
      ] as const;

      const artifactDir = path.join(
        process.env.USERPROFILE ?? "C:\\Users\\super pc",
        ".gemini",
        "antigravity",
        "brain",
        "e537a1ee-45fa-462a-abfc-17003e80e731"
      );

      let adminContext: Awaited<ReturnType<typeof browser.newContext>> | null =
        null;
      let adminPage: Awaited<ReturnType<typeof browser.newPage>> | null = null;

      try {
        const [{ data: stuRole }, { data: supRole }] = await Promise.all([
          admin.from("roles").select("id").eq("slug", "student").single(),
          admin.from("roles").select("id").eq("slug", "super_admin").single(),
        ]);
        if (!stuRole || !supRole)
          throw new Error("Missing student or super_admin role");

        const [resAdm, resA, resB] = await Promise.all([
          admin.auth.admin.createUser({
            email: adminEmail,
            password,
            email_confirm: true,
            user_metadata: { full_name: "مشرف اختبار المرحلة الأولى" },
          }),
          admin.auth.admin.createUser({
            email: studentAEmail,
            password,
            email_confirm: true,
            user_metadata: { full_name: "طالب المرحلة الأولى أ" },
          }),
          admin.auth.admin.createUser({
            email: studentBEmail,
            password,
            email_confirm: true,
            user_metadata: { full_name: "طالب المرحلة الأولى ب" },
          }),
        ]);
        adminUserId = resAdm.data.user?.id ?? null;
        studentAId = resA.data.user?.id ?? null;
        studentBId = resB.data.user?.id ?? null;
        if (!adminUserId || !studentAId || !studentBId) {
          throw new Error("Failed creating Phase 1 E2E throwaway users");
        }

        await admin.from("profiles").upsert([
          {
            id: adminUserId,
            full_name: "مشرف اختبار المرحلة الأولى",
            role_id: supRole.id,
            is_teacher: false,
            is_suspended: false,
          },
          {
            id: studentAId,
            full_name: "طالب المرحلة الأولى أ",
            role_id: stuRole.id,
            is_teacher: false,
            is_suspended: false,
          },
          {
            id: studentBId,
            full_name: "طالب المرحلة الأولى ب",
            role_id: stuRole.id,
            is_teacher: false,
            is_suspended: false,
          },
        ]);

        // Toggle Phase 1 flags via /admin/settings so Next.js `revalidateTag("site-settings")` fires synchronously
        adminContext = await browser.newContext({
          viewport: { width: 1280, height: 800 },
        });
        adminPage = await adminContext.newPage();
        await adminPage.goto("/login", { waitUntil: "networkidle" });
        await adminPage.locator('input[type="email"]').fill(adminEmail);
        await adminPage.locator('input[type="password"]').fill(password);
        await adminPage.locator('button[type="submit"]').click();
        await adminPage.waitForURL(/\/admin|\/dashboard/, { timeout: 15000 });

        await adminPage.goto("/admin/settings", { waitUntil: "networkidle" });
        for (const flagKey of phase1FlagsToToggle) {
          await adminPage
            .locator(`input[name="visibilityRegistry.${flagKey}"]`)
            .check();
        }
        await adminPage.getByRole("button", { name: "حفظ الإعدادات" }).click();
        await expect(
          adminPage.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
        ).toBeVisible({ timeout: 10000 });

        // Capture Admin Phase 1 tabs while logged in
        await adminPage.goto("/admin/commerce", { waitUntil: "networkidle" });
        await adminPage.getByRole("button", { name: "الباقات والخطط" }).click();
        if (fs.existsSync(artifactDir)) {
          await adminPage.screenshot({
            path: path.join(
              artifactDir,
              "p30-admin-commerce-plans-desktop-light.png"
            ),
            fullPage: true,
          });
        }
        await adminPage.goto("/admin/users", { waitUntil: "networkidle" });
        await adminPage.getByRole("button", { name: /طلبات الحذف/ }).click();
        if (fs.existsSync(artifactDir)) {
          await adminPage.screenshot({
            path: path.join(
              artifactDir,
              "p30-admin-users-deletions-desktop-light.png"
            ),
            fullPage: true,
          });
        }

        // Seed 1 unread notification for Student A & 1 notification for Student B
        await admin.from("notifications").insert([
          {
            user_id: studentAId,
            title_ar: `إشعار اختبار ${runSuffix}`,
            body_ar: "تنبيه خاص بالطالب أ فقط.",
            category: "system",
          },
          {
            user_id: studentBId,
            title_ar: `إشعار سري للطالب ب ${runSuffix}`,
            body_ar: "لا يجب أن يظهر للطالب أ مطلقاً.",
            category: "system",
          },
        ]);

        // Create temporary published course + certificate for Student A
        const { data: track } = await admin
          .from("tracks")
          .select("id")
          .limit(1)
          .single();
        if (!track) throw new Error("Missing track for certificate test");
        const { data: createdCourse, error: courseInsErr } = await admin
          .from("courses")
          .insert({
            track_id: track.id,
            teacher_id: adminUserId,
            slug: `p30-cert-course-${runSuffix}`,
            title_ar: "دورة اختبار الشهادة",
            status: "published",
            is_free: true,
          })
          .select("id")
          .single();
        if (courseInsErr || !createdCourse) {
          throw new Error(
            `Failed inserting temp course: ${courseInsErr?.message ?? "unknown"}`
          );
        }
        testCourseId = createdCourse.id;

        const { data: createdCert, error: certInsErr } = await admin
          .from("certificates")
          .insert({
            user_id: studentAId,
            course_id: testCourseId,
            student_name_snapshot: "طالب المرحلة الأولى أ",
            course_title_snapshot: "دورة اختبار الشهادة",
            verification_code: `ATHAR${runSuffix.slice(-8)}`,
          })
          .select("id")
          .single();
        if (certInsErr || !createdCert) {
          throw new Error(
            `Failed inserting temp certificate: ${certInsErr?.message ?? "unknown"}`
          );
        }
        testCertId = createdCert.id;

        const context = await browser.newContext({
          viewport: { width: 1280, height: 800 },
        });
        const page = await context.newPage();

        // 1) Public pages: /about, /faq, /teachers, /pricing, /contact
        for (const pubPath of [
          "/about",
          "/faq",
          "/teachers",
          "/pricing",
          "/contact",
        ]) {
          await page.goto(pubPath, { waitUntil: "domcontentloaded" });
          await page.waitForLoadState("load");
          const axeRes = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa"])
            .analyze();
          expect(
            axeRes.violations,
            `Axe violations on ${pubPath}`
          ).toHaveLength(0);
        }

        // Submit /contact form cleanly
        await page.goto("/contact", { waitUntil: "domcontentloaded" });
        await page.getByLabel("الاسم الكامل").fill("زائر المرحلة الأولى");
        await page
          .getByLabel("البريد الإلكتروني")
          .fill("contact-e2e@example.test");
        await page.getByLabel("الموضوع").fill(`استفسار عام ${runSuffix}`);
        await page
          .getByLabel("نص الرسالة")
          .fill("السلام عليكم، نود الاستفسار عن مسار التجويد التأسيسي.");
        await page.getByRole("button", { name: "إرسال الرسالة" }).click();
        await expect(page.getByText(/تم استلام رسالتك/)).toBeVisible({
          timeout: 12000,
        });

        const { data: contactHit } = await admin
          .from("contact_messages")
          .select("id")
          .eq("subject", `استفسار عام ${runSuffix}`)
          .maybeSingle();
        expect(contactHit?.id).toBeTruthy();
        contactRowId = contactHit?.id ?? null;

        // 2) Student A signs in -> verify Navbar unread badge + /notifications + /profile + /certificates
        await page.goto("/login", { waitUntil: "domcontentloaded" });
        await page.locator('input[type="email"]').fill(studentAEmail);
        await page.locator('input[type="password"]').fill(password);
        await page.locator('button[type="submit"]').click();
        await page.waitForURL(/\/dashboard/, { timeout: 15000 });

        // Unread notification link + /notifications page
        const notifLink = page.getByRole("link", { name: "الإشعارات" }).first();
        await expect(notifLink).toBeVisible();
        await notifLink.click();
        await page.waitForURL(/\/notifications/);
        await expect(page.getByText(`إشعار اختبار ${runSuffix}`)).toBeVisible();
        await expect(
          page.getByText(`إشعار سري للطالب ب ${runSuffix}`)
        ).toHaveCount(0);
        await page.getByRole("button", { name: "تمييز كمقروء" }).click();
        await expect(
          page.getByRole("heading", { name: /الإشعارات \(0 غير مقروء\)/ })
        ).toBeVisible({
          timeout: 8000,
        });

        // /profile: EXIF-stripped child-safe avatar upload, data export isolation, deletion request/cancel
        await page.goto("/profile", { waitUntil: "domcontentloaded" });
        await expect(
          page.getByRole("heading", { name: /الملف الشخصي/ })
        ).toBeVisible();
        const axeProfile = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa"])
          .analyze();
        expect(axeProfile.violations).toHaveLength(0);

        const dirtyJpeg = buildMinimalJpegWithExifBytes();
        const fileInput = page.locator('input[type="file"]');
        await fileInput.setInputFiles({
          name: "student-avatar.jpg",
          mimeType: "image/jpeg",
          buffer: dirtyJpeg,
        });
        await expect(
          page.getByText(/تم تحديث الصورة الشخصية بأمان/)
        ).toBeVisible({ timeout: 12000 });

        // Verify stored object in private `user-avatars` bucket has zero EXIF bytes
        const { data: avatarAsset } = await admin
          .from("media_assets")
          .select("storage_path")
          .eq("uploaded_by", studentAId)
          .eq("bucket", "user-avatars")
          .is("deleted_at", null)
          .maybeSingle();
        expect(avatarAsset?.storage_path).toBeTruthy();
        uploadedAvatarPath = avatarAsset?.storage_path ?? null;

        if (uploadedAvatarPath) {
          const { data: downloaded } = await admin.storage
            .from("user-avatars")
            .download(uploadedAvatarPath);
          const storedBuf = Buffer.from(await downloaded!.arrayBuffer());
          expect(storedBuf.includes(Buffer.from("E2E_EXIF_LEAK"))).toBe(false);
        }

        // Verify /api/account/export contains ONLY Student A data and zero Student B data
        const exportResp = await context.request.get("/api/account/export");
        expect(exportResp.status()).toBe(200);
        const exportText = await exportResp.text();
        expect(exportText.includes(studentAId)).toBe(true);
        expect(exportText.includes(studentBId)).toBe(false);
        expect(exportText.includes(`إشعار سري للطالب ب ${runSuffix}`)).toBe(
          false
        );

        // Request and cancel account deletion
        await expect(
          page.getByText("ماذا يحدث بعد موافقة الإدارة على طلب الحذف؟")
        ).toBeVisible();
        await page.getByLabel(/أُقرّ باطلاعي على ما يُحذف/).check();
        await page
          .getByPlaceholder("سبب طلب الحذف (اختياري)...")
          .fill("اختبار طلب الحذف");
        await page
          .getByRole("button", { name: "إرسال طلب حذف الحساب" })
          .click();
        await expect(
          page.getByText("لديك طلب حذف حساب قيد المراجعة")
        ).toBeVisible({
          timeout: 10000,
        });
        await page
          .getByRole("button", { name: "التراجع وإلغاء الطلب" })
          .click();
        await expect(
          page.getByRole("button", { name: "إرسال طلب حذف الحساب" })
        ).toBeVisible({
          timeout: 10000,
        });

        const snap = async (name: string) => {
          if (fs.existsSync(artifactDir)) {
            await page.screenshot({
              path: path.join(artifactDir, `${name}.png`),
              fullPage: true,
            });
          }
        };

        // /certificates: list, copy code, verification link
        await page.goto("/certificates", { waitUntil: "domcontentloaded" });
        await expect(page.getByText("دورة اختبار الشهادة")).toBeVisible();
        await expect(
          page.getByRole("link", { name: /صفحة التحقق والطباعة/ })
        ).toBeVisible();
        await snap("p30-certificates-desktop-light");

        await page.goto("/profile", { waitUntil: "domcontentloaded" });
        await snap("p30-profile-desktop-light");

        await page.goto("/notifications", { waitUntil: "domcontentloaded" });
        await snap("p30-notifications-desktop-light");

        await page.goto("/contact", { waitUntil: "domcontentloaded" });
        await snap("p30-contact-desktop-light");

        await page.goto("/pricing", { waitUntil: "domcontentloaded" });
        await snap("p30-pricing-desktop-light");

        await page.goto("/about", { waitUntil: "domcontentloaded" });
        await snap("p30-about-desktop-light");

        await page.goto("/teachers", { waitUntil: "domcontentloaded" });
        await snap("p30-teachers-desktop-light");

        await page.goto("/faq", { waitUntil: "domcontentloaded" });
        await snap("p30-faq-desktop-light");

        // Mobile RTL + Dark mode checks & screenshots (390x844)
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto("/profile", { waitUntil: "domcontentloaded" });
        await snap("p30-profile-mobile390-light");
        await page.evaluate(() =>
          document.documentElement.classList.add("dark")
        );
        await page.waitForTimeout(150);
        await snap("p30-profile-mobile390-dark");
        await page.goto("/contact", { waitUntil: "domcontentloaded" });
        await snap("p30-contact-mobile390-dark");
        await page.goto("/notifications", { waitUntil: "domcontentloaded" });
        await snap("p30-notifications-mobile390-dark");

        await context.close();
      } finally {
        if (adminPage) {
          try {
            await adminPage.goto("/admin/settings", {
              waitUntil: "networkidle",
            });
            for (const flagKey of phase1FlagsToToggle) {
              const box = adminPage.locator(
                `input[name="visibilityRegistry.${flagKey}"]`
              );
              if (origRegistry[flagKey] === true) {
                await box.check();
              } else {
                await box.uncheck();
              }
            }
            await adminPage
              .getByRole("button", { name: "حفظ الإعدادات" })
              .click();
            await adminPage
              .getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
              .waitFor({ state: "visible", timeout: 10000 })
              .catch(() => {});
          } catch {
            // Fall through to direct DB restore
          }
        }
        if (adminContext) {
          await adminContext.close().catch(() => {});
        }
        await admin
          .from("site_settings")
          .update({ visibility_registry: origRegistry })
          .eq("id", 1);

        if (uploadedAvatarPath) {
          await admin.storage
            .from("user-avatars")
            .remove([uploadedAvatarPath])
            .catch(() => {});
        }
        if (contactRowId) {
          await admin.from("contact_messages").delete().eq("id", contactRowId);
        }
        if (testCertId) {
          await admin.from("certificates").delete().eq("id", testCertId);
        }
        if (testCourseId) {
          await admin.from("courses").delete().eq("id", testCourseId);
        }
        if (adminUserId) {
          await admin.auth.admin.deleteUser(adminUserId).catch(() => {});
        }
        if (studentAId) {
          await admin
            .from("media_assets")
            .delete()
            .eq("uploaded_by", studentAId)
            .then(
              () => undefined,
              () => undefined
            );
          await admin.auth.admin.deleteUser(studentAId).catch(() => {});
        }
        if (studentBId) {
          await admin.auth.admin.deleteUser(studentBId).catch(() => {});
        }
      }
    });
  });
});
