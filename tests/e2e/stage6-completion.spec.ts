import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { buildCertificateHtmlDocument } from "../../src/lib/certificates/pdf";

const ARTIFACT_DIR =
  "C:/Users/super pc/.gemini/antigravity/brain/e537a1ee-45fa-462a-abfc-17003e80e731";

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
    throw new Error("Missing Supabase env vars for Stage 6 E2E.");
  }
  return createClient(supaUrl, svcKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function loginViaUi(
  page: import("@playwright/test").Page,
  email: string,
  password: string
) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard|\/admin/, { timeout: 25000 });
}

test.describe("Stage 6 — Certificate PDF, Course Reviews, Admin Trash, SEO & Monitoring", () => {
  test("verifies JSON-LD, owner-only Arabic Certificate PDF generation, course review moderation, and unified admin trash restore", async ({
    browser,
    page,
    request,
    isMobile,
  }) => {
    test.skip(isMobile, "Full multi-role DB workflow checked on desktop");
    test.setTimeout(120_000);
    if (process.env.ALLOW_TEST_USERS !== "true") {
      throw new Error("ALLOW_TEST_USERS=true is required for Stage 6 E2E.");
    }

    const admin = getTestSupabaseAdmin();
    const { data: settingsRow } = await admin
      .from("site_settings")
      .select("id, visibility_registry, platform_name_ar, tagline_ar")
      .limit(1)
      .single();
    if (!settingsRow) throw new Error("site_settings row missing");

    const originalRegistry = settingsRow.visibility_registry;

    const [{ data: stuRole }, { data: supRole }] = await Promise.all([
      admin.from("roles").select("id").eq("slug", "student").single(),
      admin.from("roles").select("id").eq("slug", "super_admin").single(),
    ]);
    if (!stuRole || !supRole) throw new Error("Missing roles");

    const stamp = Date.now();
    const stuAEmail = `rls_st6_a_${stamp}@example.test`;
    const stuBEmail = `rls_st6_b_${stamp}@example.test`;
    const admEmail = `rls_st6_adm_${stamp}@example.test`;
    const password = `St6Pass!${stamp}Aa1`;

    let stuAId: string | null = null;
    let stuBId: string | null = null;
    let admId: string | null = null;
    let courseId: string | null = null;
    let faqId: string | null = null;
    let certId: string | null = null;
    let ctxAdm: import("@playwright/test").BrowserContext | null = null;
    let pageAdm: import("@playwright/test").Page | null = null;

    const courseSlug = `st6-course-${stamp}`;
    const certCode = `ATHAR_ST6_${stamp}`;
    const reviewText = `مراجعة حقيقية من طالب مسجل حول هذه الدورة المباركة ${stamp}`;

    try {
      // Home JSON-LD + Axe audit
      await page.goto("/", { waitUntil: "networkidle" });
      const homeJsonLd = await page
        .locator('script[type="application/ld+json"]')
        .first()
        .textContent();
      expect(homeJsonLd).toContain("EducationalOrganization");
      expect(homeJsonLd).toContain(settingsRow.platform_name_ar);

      const homeAxe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      const seriousHome = homeAxe.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical"
      );
      expect(seriousHome).toEqual([]);

      // Create throwaway users
      const [uA, uB, uAdm] = await Promise.all([
        admin.auth.admin.createUser({
          email: stuAEmail,
          password,
          email_confirm: true,
          user_metadata: { full_name: "أحمد عبد الله" },
        }),
        admin.auth.admin.createUser({
          email: stuBEmail,
          password,
          email_confirm: true,
          user_metadata: { full_name: "طالب آخر" },
        }),
        admin.auth.admin.createUser({
          email: admEmail,
          password,
          email_confirm: true,
          user_metadata: { full_name: "مشرف الاختبار" },
        }),
      ]);

      stuAId = uA.data.user?.id ?? null;
      stuBId = uB.data.user?.id ?? null;
      admId = uAdm.data.user?.id ?? null;
      if (!stuAId || !stuBId || !admId) throw new Error("Failed user creation");

      await admin.from("profiles").upsert([
        {
          id: stuAId,
          full_name: "أحمد عبد الله",
          role_id: stuRole.id,
          is_teacher: false,
        },
        {
          id: stuBId,
          full_name: "طالب آخر",
          role_id: stuRole.id,
          is_teacher: false,
        },
        {
          id: admId,
          full_name: "مشرف الاختبار",
          role_id: supRole.id,
          is_teacher: false,
        },
      ]);

      // Toggle Stage 6 visibility flags through /admin/settings so Next.js site-settings cache invalidates
      ctxAdm = await browser.newContext({
        viewport: { width: 1280, height: 860 },
      });
      pageAdm = await ctxAdm.newPage();
      await loginViaUi(pageAdm, admEmail, password);
      await pageAdm.goto("/admin/settings", { waitUntil: "networkidle" });
      await pageAdm
        .locator('input[name="visibilityRegistry.page_student_certificates"]')
        .check();
      await pageAdm
        .locator('input[name="visibilityRegistry.module_course_reviews"]')
        .check();
      await pageAdm.getByRole("button", { name: "حفظ الإعدادات" }).click();
      await expect(
        pageAdm.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
      ).toBeVisible({ timeout: 15000 });

      // Create course + enrollment + certificate + soft-deleted FAQ for trash test
      const { data: trackRow } = await admin
        .from("tracks")
        .select("id")
        .limit(1)
        .single();
      const { data: courseRow } = await admin
        .from("courses")
        .insert({
          track_id: trackRow!.id,
          slug: courseSlug,
          title_ar: "دورة إتقان المخارج والصفات",
          subtitle_ar: "دراسة تطبيقية متكاملة لمخارج الحروف",
          status: "published",
          is_free: true,
          teacher_id: admId,
        })
        .select("id")
        .single();
      courseId = courseRow!.id;

      await admin.from("enrollments").insert({
        user_id: stuAId,
        course_id: courseId,
        status: "active",
      });

      const { data: certRow } = await admin
        .from("certificates")
        .insert({
          user_id: stuAId,
          course_id: courseId,
          verification_code: certCode,
          student_name_snapshot: "أحمد عبد الله",
          hide_student_name: false,
          course_title_snapshot: "دورة إتقان المخارج والصفات",
        })
        .select("id")
        .single();
      certId = certRow!.id;

      const { data: deletedFaq } = await admin
        .from("faqs")
        .insert({
          question_ar: `سؤال محذوف للاستعادة ${stamp}`,
          answer_ar: "إجابة اختبار الاستعادة من سلة المحذوفات.",
          status: "draft",
          deleted_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      faqId = deletedFaq!.id;

      // 1. Anon PDF download blocked with 401
      const anonPdfRes = await request.get(`/api/certificates/${certCode}/pdf`);
      expect(anonPdfRes.status()).toBe(401);

      // 2. Non-owner Student B blocked with 403
      const ctxB = await browser.newContext();
      const pageB = await ctxB.newPage();
      await loginViaUi(pageB, stuBEmail, password);
      const otherPdfRes = await ctxB.request.get(
        `/api/certificates/${certCode}/pdf`
      );
      expect(otherPdfRes.status()).toBe(403);
      await ctxB.close();

      // 3. Owner Student A downloads real shaped PDF + submits moderated review
      await loginViaUi(page, stuAEmail, password);
      await page.goto("/certificates", { waitUntil: "networkidle" });
      await expect(
        page.getByRole("link", { name: /تحميل PDF المعتمد/ })
      ).toBeVisible();

      const ownerPdfRes = await page.request.get(
        `/api/certificates/${certCode}/pdf`
      );
      expect(ownerPdfRes.status()).toBe(200);
      expect(ownerPdfRes.headers()["content-type"]).toContain(
        "application/pdf"
      );
      const pdfBuf = await ownerPdfRes.body();
      expect(pdfBuf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
      expect(pdfBuf.byteLength).toBeGreaterThan(10_000);

      // Visual proof screenshot of the exact certificate HTML rendered with embedded Arabic fonts + QR
      const certHtml = await buildCertificateHtmlDocument({
        platformNameAr: settingsRow.platform_name_ar,
        taglineAr: settingsRow.tagline_ar,
        studentName: "أحمد عبد الله",
        hideStudentName: false,
        courseTitleAr: "دورة إتقان المخارج والصفات",
        verificationCode: certCode,
        issuedAtIso: new Date().toISOString(),
        verifyUrl: `http://localhost:3000/certificates/${certCode}`,
      });
      const previewPage = await browser.newPage({
        viewport: { width: 1122, height: 793 },
      });
      await previewPage.setContent(certHtml, { waitUntil: "load" });
      await previewPage.evaluate(() => document.fonts.ready);
      await previewPage.screenshot({
        path: path.join(ARTIFACT_DIR, "stage6-certificate-pdf-preview.png"),
      });
      await previewPage.close();

      // Student A submits review on /courses/[slug]
      await page.goto(`/courses/${courseSlug}`, { waitUntil: "networkidle" });
      const courseJsonLd = await page
        .locator('script[type="application/ld+json"]')
        .first()
        .textContent();
      expect(courseJsonLd).toContain('"@type":"Course"');

      await page
        .getByPlaceholder("اكتب تجربتك بوضوح في المنهج والشرح...")
        .fill(reviewText);
      await page
        .getByRole("button", { name: "إرسال التقييم للمراجعة" })
        .click();
      await expect(
        page.getByText(
          "تم إرسال تقييمك للمراجعة، وسيظهر بعد اعتماده من الإدارة."
        )
      ).toBeVisible({ timeout: 15000 });

      // Pending review is NOT shown in public list yet
      await page.reload({ waitUntil: "networkidle" });
      await expect(
        page.getByText("لا توجد مراجعات معتمدة لهذه الدورة بعد.")
      ).toBeVisible();

      // 4. Super Admin moderates review -> visible on public course page + restores FAQ in /admin/trash
      if (!pageAdm || !ctxAdm) throw new Error("Admin context missing");

      await pageAdm.goto("/admin/reviews", { waitUntil: "networkidle" });
      await expect(pageAdm.getByText(reviewText)).toBeVisible();
      await pageAdm
        .locator("article", { hasText: reviewText })
        .getByRole("button", { name: "اعتماد" })
        .click();
      await expect(
        pageAdm.getByText("تم اعتماد التقييم ونشره في صفحة الدورة.")
      ).toBeVisible({ timeout: 15000 });

      await pageAdm.screenshot({
        path: path.join(ARTIFACT_DIR, "stage6-admin-reviews.png"),
        fullPage: false,
      });

      await pageAdm.goto("/admin/trash", { waitUntil: "networkidle" });
      await expect(
        pageAdm.getByText(`سؤال محذوف للاستعادة ${stamp}`)
      ).toBeVisible();
      await pageAdm.screenshot({
        path: path.join(ARTIFACT_DIR, "stage6-admin-trash.png"),
        fullPage: false,
      });
      await pageAdm
        .locator("div", { hasText: `سؤال محذوف للاستعادة ${stamp}` })
        .getByRole("button", { name: "استعادة" })
        .first()
        .click();
      await expect(
        pageAdm.getByText("تمت استعادة (سؤال شائع) بنجاح.")
      ).toBeVisible({ timeout: 15000 });

      // Now public course page renders the approved review
      await page.goto(`/courses/${courseSlug}`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("article").getByText(reviewText)
      ).toBeVisible();
    } finally {
      if (pageAdm) {
        try {
          await pageAdm.goto("/admin/settings", { waitUntil: "networkidle" });
          await pageAdm
            .locator(
              'input[name="visibilityRegistry.page_student_certificates"]'
            )
            .uncheck();
          await pageAdm
            .locator('input[name="visibilityRegistry.module_course_reviews"]')
            .uncheck();
          await pageAdm.getByRole("button", { name: "حفظ الإعدادات" }).click();
          await pageAdm.waitForTimeout(1000);
        } catch {
          // Best-effort UI cache flush
        }
      }
      if (ctxAdm) {
        await ctxAdm.close().catch(() => undefined);
      }
      await admin
        .from("site_settings")
        .update({ visibility_registry: originalRegistry })
        .eq("id", settingsRow.id);
      if (certId) await admin.from("certificates").delete().eq("id", certId);
      if (courseId) await admin.from("courses").delete().eq("id", courseId);
      if (faqId) await admin.from("faqs").delete().eq("id", faqId);
      if (stuAId) await admin.auth.admin.deleteUser(stuAId);
      if (stuBId) await admin.auth.admin.deleteUser(stuBId);
      if (admId) await admin.auth.admin.deleteUser(admId);
    }
  });
});
