import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR =
  process.env.ATHAR_ARTIFACT_DIR ||
  "C:\\Users\\super pc\\.gemini\\antigravity\\brain\\e537a1ee-45fa-462a-abfc-17003e80e731";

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
    throw new Error("Missing Supabase env vars for Stage 3 E2E.");
  }
  return createClient(supaUrl, svcKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

test.describe("Stage 3 Mushaf Study Tools & Search", () => {
  test("serves study APIs cleanly while module_study_tools is ON on itqan-dev", async ({
    request,
    isMobile,
  }) => {
    test.skip(isMobile, "Study API check runs once on desktop");
    const r1 = await request.get("/api/mushaf/study/ayah?surah=1&ayah=1");
    expect(r1.status()).toBe(200);
    const r2 = await request.get(
      "/api/mushaf/study/word?surah=1&ayah=1&word=1"
    );
    expect(r2.status()).toBe(200);
    const r3 = await request.get("/api/mushaf/study/surah?surah=1");
    expect(r3.status()).toBe(200);
    const r4 = await request.get(
      `/api/mushaf/search?scope=tafsir&q=${encodeURIComponent("الرحمن")}`
    );
    expect(r4.status()).toBe(200);
  });

  test.describe
    .serial("with module_study_tools temporarily enabled on itqan-dev", () => {
    test("verifies Surah info card, Ayah study sheet (dual tafsir compare, irab, gharib, qiraat, asbab), long-press word morphology & root search, and separate tafsir search", async ({
      browser,
      request,
      isMobile,
    }) => {
      test.skip(
        isMobile,
        "Full DB-toggled Stage 3 test runs serialized on desktop and checks mobile 390px"
      );
      if (process.env.ALLOW_TEST_USERS !== "true") {
        throw new Error(
          "ALLOW_TEST_USERS=true is required for Stage 3 Study E2E."
        );
      }
      test.setTimeout(150000);

      const admin = getTestSupabaseAdmin();
      const { data: siteBefore } = await admin
        .from("site_settings")
        .select("id, visibility_registry")
        .limit(1)
        .single();
      if (!siteBefore) throw new Error("site_settings missing");

      const originalVis = (siteBefore.visibility_registry ?? {}) as Record<
        string,
        boolean
      >;

      const email = `rls_stage3_adm_${Date.now()}@example.test`;
      const password = `St3Adm!${Date.now()}Aa1`;
      let adminUserId: string | null = null;

      try {
        const { data: saRole } = await admin
          .from("roles")
          .select("id")
          .eq("slug", "super_admin")
          .single();
        const { data: created } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: "مشرف فحص التفسير" },
        });
        adminUserId = created.user?.id ?? null;
        if (!adminUserId || !saRole) throw new Error("Failed admin user setup");
        await admin.from("profiles").upsert({
          id: adminUserId,
          full_name: "مشرف فحص التفسير",
          role_id: saRole.id,
          is_teacher: false,
          is_suspended: false,
        });

        // Toggle module_study_tools ON via /admin/settings so Next.js revalidateTag("site_config") clears cache
        const adminCtx = await browser.newContext({
          viewport: { width: 1280, height: 860 },
        });
        const adminPage = await adminCtx.newPage();
        await adminPage.goto("/login", { waitUntil: "domcontentloaded" });
        await adminPage.locator('input[name="email"]').fill(email);
        await adminPage.locator('input[name="password"]').fill(password);
        await adminPage
          .getByRole("button", { name: "دخول", exact: true })
          .click();
        await adminPage.waitForURL("**/dashboard", { timeout: 15000 });

        await adminPage.goto("/admin/settings", { waitUntil: "networkidle" });
        const toggle = adminPage.locator(
          'input[name="visibilityRegistry.module_study_tools"]'
        );
        await expect(toggle).toBeVisible();
        await toggle.check();
        await adminPage.getByRole("button", { name: "حفظ الإعدادات" }).click();
        await expect(
          adminPage.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
        ).toBeVisible({ timeout: 15000 });

        try {
          // Now verify Study APIs + UI as public guest
          const desktopCtx = await browser.newContext({
            viewport: { width: 1280, height: 860 },
          });
          const page = await desktopCtx.newPage();

          await page.goto("/mushaf?page=1&ayah=1:3", {
            waitUntil: "networkidle",
          });

          // 1. Open Surah Info modal via Surah header button
          await page
            .getByRole("button", { name: "معلومات سورة الفاتحة" })
            .first()
            .click();
          const surahDialog = page.getByRole("dialog", {
            name: "بطاقة السورة التعريفية",
          });
          await expect(surahDialog).toBeVisible();
          await expect(surahDialog).toContainText("ترتيب النزول", {
            timeout: 15000,
          });
          await expect(surahDialog).toContainText("الموسوعة القرآنية");
          await page.screenshot({
            path: path.join(ARTIFACT_DIR, "stage3-surah-info-desktop.png"),
          });
          await surahDialog
            .getByRole("button", { name: "إغلاق بطاقة السورة" })
            .click();

          // 2. Open Ayah Study Sheet (dual tafsir comparison, I'rab, Gharib, Qira'at on 1:3, Asbab)
          await page.getByRole("button", { name: "عرض صفحتين" }).click();
          await page
            .getByRole("button", {
              name: /دراسة الآية \(التفسير والإعراب والقراءات\)/,
            })
            .click();
          const studyDialog = page.getByRole("dialog", {
            name: /نافذة دراسة الآية 1:3/,
          });
          await expect(studyDialog).toBeVisible();
          await expect(studyDialog).toContainText(
            "المختصر في تفسير القرآن الكريم"
          );
          await expect(studyDialog).toContainText("المؤلف:");
          await studyDialog.getByRole("button", { name: /^مقارنة$/ }).click();
          await expect(studyDialog).toContainText("التفسير الميسر");
          await page.screenshot({
            path: path.join(ARTIFACT_DIR, "stage3-study-sheet-desktop.png"),
          });

          // Switch through I'rab -> Word Meanings -> Qira'at (empty tabs like Asbab on 1:3 are hidden dynamically!)
          await studyDialog.getByRole("tab", { name: "الإعراب" }).click();
          await expect(studyDialog).toContainText("الجدول في إعراب القرآن");

          await studyDialog.getByRole("tab", { name: "معاني الكلمات" }).click();
          await expect(studyDialog).toContainText("السراج");

          await studyDialog
            .getByRole("tab", { name: "القراءات", exact: true })
            .click();
          await expect(studyDialog).toContainText(/مَالِكِ|ملك/);

          await studyDialog.getByRole("tab", { name: "أسباب النزول" }).click();
          await expect(studyDialog).toContainText("الواحدي");

          // Trigger Word Morphology & Root Popover from study word chip
          await studyDialog.getByRole("tab", { name: "الإعراب" }).click();
          await studyDialog
            .getByRole("button", { name: /\(رحم\)/ })
            .first()
            .click();
          const wordDialog = page.getByRole("dialog", {
            name: /تحليل كلمة/,
          });
          await expect(wordDialog).toBeVisible();
          await expect(wordDialog).toContainText(/الجذر:\s*رحم/);
          await expect(wordDialog).toContainText(/ورود نفس الجذر/);
          await expect(wordDialog).toContainText("corpus.quran.com");
          await page.screenshot({
            path: path.join(ARTIFACT_DIR, "stage3-word-popover-desktop.png"),
          });
          await wordDialog
            .getByRole("button", { name: "إغلاق بطاقة الكلمة" })
            .click();

          // 3. Test Root Search API & Separate Tafsir Search API
          const rootSearchRes = await request.get(
            `/api/mushaf/search?scope=quran&mode=root&q=${encodeURIComponent("رحم")}`
          );
          expect(rootSearchRes.status()).toBe(200);
          const rootJson = (await rootSearchRes.json()) as {
            results: Array<{
              verseKey: string;
              wordNumber?: number;
              rootAr?: string;
            }>;
          };
          expect(rootJson.results.length).toBeGreaterThan(5);
          expect(rootJson.results[0]?.wordNumber).toBeGreaterThanOrEqual(1);

          const tafsirSearchRes = await request.get(
            `/api/mushaf/search?scope=tafsir&sourceId=jalalayn&q=${encodeURIComponent("الرحمن")}`
          );
          expect(tafsirSearchRes.status()).toBe(200);
          const tafsirJson = (await tafsirSearchRes.json()) as {
            scope: string;
            results: Array<{ sourceTitleAr?: string; excerpt?: string }>;
          };
          expect(tafsirJson.scope).toBe("tafsir");
          expect(tafsirJson.results.length).toBeGreaterThan(0);

          // 4. Mobile 390px Bottom Sheet + Axe Accessibility check
          await desktopCtx.close();
          const mobCtx = await browser.newContext({
            viewport: { width: 390, height: 844 },
          });
          const mobPage = await mobCtx.newPage();
          await mobPage.goto("/mushaf?page=1&ayah=1:1", {
            waitUntil: "networkidle",
          });
          await mobPage
            .getByRole("button", {
              name: /دراسة الآية \(التفسير والإعراب والقراءات\)/,
            })
            .click();
          const mobStudy = mobPage.getByRole("dialog", {
            name: /نافذة دراسة الآية 1:1/,
          });
          await expect(mobStudy).toBeVisible();
          await mobPage.screenshot({
            path: path.join(ARTIFACT_DIR, "stage3-study-sheet-mobile390.png"),
          });

          const axeResults = await new AxeBuilder({ page: mobPage })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
            .analyze();
          expect(axeResults.violations).toEqual([]);
          await mobCtx.close();
        } finally {
          await adminPage
            .goto("/admin/settings", { waitUntil: "networkidle" })
            .catch(() => {});
          const restoreToggle = adminPage.locator(
            'input[name="visibilityRegistry.module_study_tools"]'
          );
          if (await restoreToggle.isVisible().catch(() => false)) {
            if (originalVis.module_study_tools) {
              await restoreToggle.check();
            } else {
              await restoreToggle.uncheck();
            }
            await adminPage
              .getByRole("button", { name: "حفظ الإعدادات" })
              .click()
              .catch(() => {});
            await expect(
              adminPage.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
            )
              .toBeVisible({ timeout: 15000 })
              .catch(() => {});
          }
          await adminCtx.close().catch(() => {});
        }
      } finally {
        // Restore Launch-Mode visibility_registry cleanly via admin UI / DB
        await admin
          .from("site_settings")
          .update({ visibility_registry: originalVis })
          .eq("id", siteBefore.id);
        if (adminUserId) {
          await admin.auth.admin.deleteUser(adminUserId);
        }
      }
    });
  });
});
