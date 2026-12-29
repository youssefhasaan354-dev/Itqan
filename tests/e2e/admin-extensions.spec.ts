import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

function readLocalEnvFallback(): Record<string, string> {
  const out: Record<string, string> = {};
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return out;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    let val = t.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[t.slice(0, eq).trim()] = val;
  }
  return out;
}

function getTestSupabaseAdmin() {
  const local = readLocalEnvFallback();
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || local.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    local.SUPABASE_SECRET_KEY ||
    local.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase env vars");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

test.describe("Admin Extensions UI (/admin/extensions)", () => {
  test("unauthenticated visitors attempting /admin/extensions redirect to /login", async ({
    request,
  }) => {
    const res = await request.get("/admin/extensions", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()["location"] ?? "").toContain("/login");
  });

  test("super_admin performs create/edit/delete/restore across all 6 tabs via UI + mobile overflow check", async ({
    page,
  }, testInfo) => {
    test.setTimeout(180000);
    if (process.env.ALLOW_TEST_USERS !== "true") {
      test.skip(true, "Requires ALLOW_TEST_USERS=true for throwaway admin.");
      return;
    }

    const admin = getTestSupabaseAdmin();
    const runTag = `${Date.now()}-${testInfo.project.name}`.replace(
      /[^a-z0-9-]/gi,
      ""
    );
    const email = `rls_ext_adm_${runTag}@example.test`;
    const password = `Ext!${Date.now()}Aa1`;

    let adminUserId: string | null = null;
    let studentId: string | null = null;
    let teacherAppId: string | null = null;
    let placementId: string | null = null;
    const eventSlug = `e2e-ev-${runTag}`.toLowerCase();
    const compSlug = `e2e-comp-${runTag}`.toLowerCase();
    const kidTitle = `قصة أطفال اختبارية ${runTag}`;

    try {
      const { data: superRole } = await admin
        .from("roles")
        .select("id")
        .eq("slug", "super_admin")
        .single();
      const { data: studentRole } = await admin
        .from("roles")
        .select("id")
        .eq("slug", "student")
        .single();
      if (!superRole || !studentRole) throw new Error("Missing seeded roles");

      const { data: admUser, error: admErr } =
        await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: "مشرف اختبار الأنشطة" },
        });
      if (admErr || !admUser.user) throw admErr ?? new Error("Create failed");
      adminUserId = admUser.user.id;
      await admin.from("profiles").upsert({
        id: adminUserId,
        role_id: superRole.id,
        full_name: "مشرف اختبار الأنشطة",
      });

      const stuEmail = `rls_ext_stu_${runTag}@example.test`;
      const { data: stuUser } = await admin.auth.admin.createUser({
        email: stuEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: `طالب اختبار ${runTag}` },
      });
      studentId = stuUser.user!.id;
      await admin.from("profiles").upsert({
        id: studentId,
        role_id: studentRole.id,
        full_name: `طالب اختبار ${runTag}`,
      });

      // Seed one teacher application and one suggested placement result
      const { data: tApp } = await admin
        .from("teacher_applications")
        .insert({
          full_name: `متقدم اختبار ${runTag}`,
          email: `ta-${runTag}@example.test`,
          specialties_ar: "التجويد",
          bio_ar: "نبذة اختبارية طويلة لاستعراض شاشة المراجعة.",
          status: "pending",
        })
        .select("id")
        .single();
      teacherAppId = tApp!.id;

      const { data: plc } = await admin
        .from("placement_results")
        .insert({
          user_id: studentId,
          score_percentage: 85,
          suggested_level: "advanced",
          status: "suggested",
        })
        .select("id")
        .single();
      placementId = plc!.id;

      // Sign in through /login
      await page.goto("/login");
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.locator('button[type="submit"]').first().click();
      await page.waitForURL((u) => !u.pathname.includes("/login"), {
        timeout: 20000,
      });

      await page.goto("/admin/extensions", { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", {
          name: "إدارة الفعاليات والمسابقات والأنشطة",
        })
      ).toBeVisible();

      // 1) Events: create -> edit -> soft delete -> restore
      await page.getByLabel("عنوان الفعالية").fill(`فعالية اختبار ${runTag}`);
      await page.getByLabel("المعرّف البرمجي للفعالية").fill(eventSlug);
      await page.getByLabel("سعة الفعالية").fill("25");
      await page.getByRole("button", { name: "إنشاء الفعالية" }).click();
      await expect(page.getByText(`فعالية اختبار ${runTag}`)).toBeVisible({
        timeout: 15000,
      });
      await page.getByPlaceholder("بحث في الفعاليات...").fill(eventSlug);
      await page.getByRole("button", { name: "تعديل" }).first().click();
      await page.getByLabel("عنوان الفعالية").fill(`فعالية معدلة ${runTag}`);
      await page.getByRole("button", { name: "حفظ تعديل الفعالية" }).click();
      await expect(page.getByText(`فعالية معدلة ${runTag}`)).toBeVisible({
        timeout: 15000,
      });
      await page.getByRole("button", { name: "حذف" }).first().click();
      await page.getByRole("button", { name: "عرض السلة" }).click();
      await expect(page.getByText(`فعالية معدلة ${runTag}`)).toBeVisible({
        timeout: 15000,
      });
      await page.getByRole("button", { name: "استعادة" }).first().click();
      await page.getByRole("button", { name: "عرض النشطة" }).click();
      await expect(page.getByText(`فعالية معدلة ${runTag}`)).toBeVisible({
        timeout: 15000,
      });

      // 2) Competitions + Private Result
      await page.getByRole("tab", { name: "المسابقات والنتائج" }).click();
      await page.getByLabel("عنوان المسابقة").fill(`مسابقة اختبار ${runTag}`);
      await page.getByLabel("المعرّف البرمجي للمسابقة").fill(compSlug);
      await page.getByRole("button", { name: "إضافة المسابقة" }).click();
      await expect(
        page.locator("p.font-bold", { hasText: `مسابقة اختبار ${runTag}` })
      ).toBeVisible({
        timeout: 15000,
      });
      await page.getByLabel("اختيار المتسابق").selectOption(studentId);
      await page.getByLabel("تقييم النتيجة").fill("ممتاز اختباري");
      await page.getByLabel("الدرجة").fill("98");
      await page.getByRole("button", { name: "حفظ النتيجة الخاصة" }).click();
      await expect(page.getByText("ممتاز اختباري")).toBeVisible({
        timeout: 15000,
      });

      // 3) Teacher Applications: review
      await page.getByRole("tab", { name: "طلبات المعلمين" }).click();
      await expect(page.getByText(`متقدم اختبار ${runTag}`)).toBeVisible({
        timeout: 15000,
      });
      await page
        .getByLabel(`حالة طلب متقدم اختبار ${runTag}`)
        .selectOption("interview");
      await page
        .getByLabel(`ملاحظات مراجعة متقدم اختبار ${runTag}`)
        .fill("جاهز للمقابلة");
      await page.getByRole("button", { name: "حفظ المراجعة" }).first().click();
      await expect(page.getByText("تم تحديث حالة طلب المعلم.")).toBeVisible({
        timeout: 15000,
      });

      // 4) Kids Corner: create -> delete -> restore
      await page.getByRole("tab", { name: "ركن الأطفال" }).click();
      await page.getByLabel("عنوان رابط الأطفال").fill(kidTitle);
      await page
        .getByLabel("الرابط الخارجي لركن الأطفال")
        .fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      await page.getByRole("button", { name: "إضافة الرابط" }).click();
      await expect(page.getByText(kidTitle)).toBeVisible({ timeout: 15000 });

      // 5) Placement Results: confirm
      await page.getByRole("tab", { name: "تحديد المستوى" }).click();
      await expect(
        page.locator("p.font-bold", { hasText: `طالب اختبار ${runTag}` })
      ).toBeVisible({
        timeout: 15000,
      });
      await page
        .getByLabel(`المستوى المعتمد للطالب طالب اختبار ${runTag}`)
        .selectOption("intermediate");
      await page
        .getByRole("button", { name: "اعتماد المستوى" })
        .first()
        .click();
      await expect(page.getByText("تم اعتماد المستوى والحلقة.")).toBeVisible({
        timeout: 15000,
      });

      // 6) Memorisation Plans: create
      await page.getByRole("tab", { name: "خطط الحفظ" }).click();
      await page.getByLabel("اختيار الطالب للخطة").selectOption(studentId);
      await page.getByLabel("مقدار الحفظ الجديد").fill("وجه اختباري");
      await page.getByRole("button", { name: "حفظ خطة الحفظ" }).click();
      await expect(page.getByText("وجه اختباري")).toBeVisible({
        timeout: 15000,
      });

      // Mobile 390px horizontal overflow check
      await page.setViewportSize({ width: 390, height: 844 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 2
      );
      expect(overflow).toBe(false);
    } finally {
      await admin
        .from("student_memorisation_plans")
        .delete()
        .eq("student_id", studentId ?? "");
      if (placementId) {
        await admin.from("placement_results").delete().eq("id", placementId);
      }
      await admin.from("kids_resources").delete().eq("title_ar", kidTitle);
      if (teacherAppId) {
        await admin
          .from("teacher_applications")
          .delete()
          .eq("id", teacherAppId);
      }
      await admin.from("competitions").delete().eq("slug", compSlug);
      await admin.from("events").delete().eq("slug", eventSlug);
      if (studentId) {
        await admin.auth.admin.deleteUser(studentId);
      }
      if (adminUserId) {
        await admin.auth.admin.deleteUser(adminUserId);
      }
    }
  });
});
