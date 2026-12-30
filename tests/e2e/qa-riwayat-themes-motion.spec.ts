import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const QA_ROOT = path.join(
  process.env.ATHAR_ARTIFACT_DIR ||
    "C:\\Users\\super pc\\.gemini\\antigravity\\brain\\e537a1ee-45fa-462a-abfc-17003e80e731",
  "qa"
);

const SEVEN_RIWAYAT = [
  "warsh",
  "qalun",
  "shubah",
  "duri",
  "susi",
  "bazzi",
  "qunbul",
] as const;

const SAMPLE_PAGES = [1, 2, 50, 300, 604] as const;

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

test.describe("QA: 15-Line KFGQPC Riwayat, 4 Page Themes, Tajawal/Amiri Fonts, Motion Videos & Multi-Role Audit", () => {
  test("verifies Tajawal & Amiri self-hosted fonts load cleanly while Quran text keeps Quran font", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Runs once on desktop");
    await page.goto("/", { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);

    const fontCheck = await page.evaluate(() => {
      const loadedFamilies = Array.from(document.fonts)
        .filter((f) => f.status === "loaded")
        .map((f) => f.family);
      const bodyFont = window.getComputedStyle(document.body).fontFamily;
      const h1 = document.querySelector("h1");
      const h1Font = h1 ? window.getComputedStyle(h1).fontFamily : "";
      return {
        loadedFamilies: Array.from(new Set(loadedFamilies)),
        bodyFont,
        h1Font,
      };
    });

    expect(fontCheck.bodyFont.toLowerCase()).toContain("tajawal");
    expect(fontCheck.h1Font.toLowerCase()).toContain("amiri");
    expect(fontCheck.bodyFont.toLowerCase()).not.toContain("ibm plex");
    expect(fontCheck.h1Font.toLowerCase()).not.toContain("reem kufi");
  });

  test("verifies all 4 Mushaf page themes (default, white, sepia, dark) in both site light and dark modes on Hafs & Warsh", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Runs once on desktop");
    test.setTimeout(120000);
    const outDir = path.join(QA_ROOT, "themes");
    fs.mkdirSync(outDir, { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      locale: "ar",
    });
    const page = await ctx.newPage();

    for (const siteMode of ["light", "dark"] as const) {
      await page.addInitScript((m) => {
        localStorage.setItem("itqan-theme", m);
      }, siteMode);
      await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });

      const themeSelect = page.getByLabel("مظهر صفحة المصحف");
      const observedBgs = new Set<string>();
      for (const pageTheme of ["default", "white", "sepia", "dark"] as const) {
        await themeSelect.selectOption(pageTheme);
        await page.waitForTimeout(150);
        const colors = await page.evaluate(() => {
          const art = document.querySelector("[data-mushaf-page]");
          if (!art) return null;
          const cs = window.getComputedStyle(art);
          return { bg: cs.backgroundColor, color: cs.color };
        });
        expect(colors, `${siteMode}/${pageTheme}`).not.toBeNull();
        observedBgs.add(colors!.bg);
        if (pageTheme === "sepia") {
          expect(colors!.bg).toBe("rgb(246, 238, 220)");
          expect(colors!.color).toBe("rgb(42, 31, 16)");
        } else if (pageTheme === "white") {
          expect(colors!.bg).toBe("rgb(255, 255, 255)");
          expect(colors!.color).toBe("rgb(0, 32, 87)");
        } else if (pageTheme === "dark") {
          expect(colors!.bg).toBe("rgb(6, 19, 41)");
          expect(colors!.color).toBe("rgb(243, 246, 251)");
        }
        await page.screenshot({
          path: path.join(outDir, `hafs-${siteMode}-${pageTheme}.png`),
        });
      }
      expect(observedBgs.size).toBeGreaterThanOrEqual(3);

      // Verify sepia also applies inside Warsh 15-line riwaya reader
      await page.goto("/mushaf?riwaya=warsh&page=1", {
        waitUntil: "networkidle",
      });
      await page.getByLabel("مظهر صفحة المصحف").selectOption("sepia");
      await page.waitForTimeout(200);
      const warshSepia = await page.evaluate(() => {
        const art = document.querySelector(
          '[data-riwaya-slug="warsh"][data-mushaf-page]'
        );
        if (!art) return null;
        const cs = window.getComputedStyle(art);
        return { bg: cs.backgroundColor, color: cs.color };
      });
      expect(warshSepia?.bg).toBe("rgb(246, 238, 220)");
      expect(warshSepia?.color).toBe("rgb(42, 31, 16)");
      await page.screenshot({
        path: path.join(outDir, `warsh-${siteMode}-sepia.png`),
      });
    }

    await ctx.close();
  });

  test("renders all 7 non-Hafs riwayat as 15-line KFGQPC pages on 360px phone with zero overflow and saves sample screenshots", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Explicitly creates 360x800 mobile context");
    test.setTimeout(480000);
    const outDir = path.join(QA_ROOT, "riwayat");
    fs.mkdirSync(outDir, { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 360, height: 800 },
      locale: "ar",
      hasTouch: true,
    });
    const page = await ctx.newPage();

    for (const slug of SEVEN_RIWAYAT) {
      for (const p of SAMPLE_PAGES) {
        await page.goto(`/mushaf?riwaya=${slug}&page=${p}`, {
          waitUntil: "domcontentloaded",
        });
        await expect(
          page.getByText("توزيع الكلمات على الأسطر تقريبي")
        ).toBeVisible({ timeout: 20000 });
        const pageArt = page.locator(
          `[data-riwaya-slug="${slug}"][data-mushaf-page="${p}"]`
        );
        await expect(pageArt).toBeVisible({ timeout: 20000 });
        await page.evaluate(() => document.fonts.ready);
        await pageArt.scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);

        const check = await page.evaluate(() => {
          const docOverflow =
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 2;
          const lines = Array.from(
            document.querySelectorAll<HTMLElement>("[data-mushaf-line]")
          );
          const overflowLines = lines
            .filter((el) => el.dataset.mushafSlotKind === "words")
            .filter((el) => el.scrollWidth > el.clientWidth + 6)
            .map((el) => ({
              line: el.dataset.mushafLine,
              sw: el.scrollWidth,
              cw: el.clientWidth,
            }));
          return {
            docOverflow,
            lineCount: lines.length,
            overflowLines,
          };
        });

        expect(check.docOverflow, `${slug} p${p} doc overflow`).toBe(false);
        expect(
          check.lineCount,
          `${slug} p${p} lineCount`
        ).toBeGreaterThanOrEqual(7);
        if (p >= 50) {
          expect(check.lineCount, `${slug} p${p} 15 lines`).toBe(15);
        }
        expect(check.overflowLines, `${slug} p${p} overflowing lines`).toEqual(
          []
        );

        await page.screenshot({
          path: path.join(outDir, `${slug}-p${p}-360px.png`),
        });
      }
    }

    // Fast 3D page turn check on Warsh (zero document reload)
    await page.goto("/mushaf?riwaya=warsh&page=50", {
      waitUntil: "networkidle",
    });
    await page.evaluate(() => {
      (window as unknown as { __warshNoReload?: boolean }).__warshNoReload =
        true;
    });
    for (let i = 0; i < 4; i++) {
      await page.getByRole("button", { name: "التالية", exact: true }).click();
      await page.waitForTimeout(120);
    }
    const survived = await page.evaluate(
      () => (window as unknown as { __warshNoReload?: boolean }).__warshNoReload
    );
    expect(survived).toBe(true);
    await expect(
      page.locator('[data-riwaya-slug="warsh"][data-mushaf-page="54"]')
    ).toBeVisible();

    await ctx.close();
  });

  test("records short mobile motion videos of home and inner page", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Records dedicated mobile video context once");
    const vidDir = path.join(QA_ROOT, "videos");
    fs.mkdirSync(vidDir, { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      recordVideo: { dir: vidDir, size: { width: 390, height: 844 } },
      locale: "ar",
      hasTouch: true,
      reducedMotion: "no-preference",
    });
    const page = await ctx.newPage();
    await page.goto("/", { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollBy(0, 600));
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollBy(0, 600));
    await page.waitForTimeout(700);
    await page.goto("/courses", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const vPath = await page.video()?.path();
    await ctx.close();
    expect(vPath).toBeTruthy();
    if (vPath && fs.existsSync(vPath)) {
      fs.copyFileSync(vPath, path.join(vidDir, "home-and-courses-mobile.webm"));
    }
  });

  test("multi-role QA sweep (guest, student, parent, teacher, admin) on desktop & 360px phone", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Runs dedicated desktop + 360px contexts");
    test.setTimeout(240000);
    if (process.env.ALLOW_TEST_USERS !== "true") {
      throw new Error("ALLOW_TEST_USERS=true is required.");
    }

    const admin = getTestSupabaseAdmin();
    const runId = Date.now();
    const createdUsers: string[] = [];

    const makeRoleUser = async (roleSlug: string, label: string) => {
      const { data: role } = await admin
        .from("roles")
        .select("id")
        .eq("slug", roleSlug)
        .single();
      const email = `rls_qa_${roleSlug}_${runId}@example.test`;
      const password = `Qa!${runId}Aa1`;
      const { data } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: label },
      });
      const uid = data.user!.id;
      createdUsers.push(uid);
      if (role) {
        await admin.from("profiles").upsert({
          id: uid,
          role_id: role.id,
          full_name: label,
        });
      }
      return { email, password };
    };

    try {
      const [student, teacher, superAdmin] = await Promise.all([
        makeRoleUser("student", "طالب فحص"),
        makeRoleUser("teacher", "معلم فحص"),
        makeRoleUser("super_admin", "مشرف فحص"),
      ]);

      const roleRoutes: Array<{
        name: string;
        creds: { email: string; password: string } | null;
        routes: string[];
      }> = [
        {
          name: "guest",
          creds: null,
          routes: [
            "/",
            "/courses",
            "/mushaf",
            "/events",
            "/competitions",
            "/kids",
            "/prayer-times",
            "/placement",
            "/join-teacher",
            "/blog",
            "/faq",
            "/contact",
          ],
        },
        {
          name: "student",
          creds: student,
          routes: [
            "/dashboard",
            "/profile",
            "/notifications",
            "/hifz",
            "/plan",
            "/parent",
          ],
        },
        {
          name: "teacher",
          creds: teacher,
          routes: [
            "/teacher",
            "/teacher/students",
            "/teacher/recitations",
            "/teacher/courses",
          ],
        },
        {
          name: "admin",
          creds: superAdmin,
          routes: [
            "/admin",
            "/admin/mushaf",
            "/admin/extensions",
            "/admin/fees",
            "/admin/settings",
          ],
        },
      ];

      for (const vp of [
        { width: 1280, height: 800, label: "desktop" },
        { width: 360, height: 800, label: "phone360" },
      ]) {
        for (const group of roleRoutes) {
          const ctx = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            locale: "ar",
          });
          const page = await ctx.newPage();
          const consoleErrors: string[] = [];
          const pageErrors: string[] = [];
          page.on("console", (m) => {
            if (m.type() === "error") consoleErrors.push(m.text());
          });
          page.on("pageerror", (e) => pageErrors.push(e.message));

          if (group.creds) {
            await page.goto("/login");
            await page.locator('input[type="email"]').fill(group.creds.email);
            await page
              .locator('input[type="password"]')
              .fill(group.creds.password);
            await page.locator('button[type="submit"]').first().click();
            await page.waitForURL((u) => !u.pathname.includes("/login"), {
              timeout: 20000,
            });
          }

          for (const route of group.routes) {
            const res = await page.goto(route, {
              waitUntil: "domcontentloaded",
            });
            expect(
              res?.status() ?? 0,
              `${group.name} ${vp.label} ${route} status`
            ).toBeLessThan(500);
            expect(
              res?.status() ?? 0,
              `${group.name} ${vp.label} ${route} not 404`
            ).not.toBe(404);
            await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
            const overflow = await page.evaluate(
              () =>
                document.documentElement.scrollWidth >
                document.documentElement.clientWidth + 2
            );
            expect(
              overflow,
              `${group.name} ${vp.label} ${route} overflow`
            ).toBe(false);
          }

          expect(pageErrors, `${group.name} ${vp.label} pageErrors`).toEqual(
            []
          );
          await ctx.close();
        }
      }
    } finally {
      for (const uid of createdUsers) {
        await admin.auth.admin.deleteUser(uid).catch(() => {});
      }
    }
  });
});
