import { expect, test } from "@playwright/test";

test.describe("Stage 3 Academy Hub — Enabled Dev Routes & Auth Guards", () => {
  test("public academy hub routes return 200 and student routes redirect to /login on itqan-dev", async ({
    request,
  }) => {
    for (const route of ["/admissions", "/library", "/ijazah"]) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(res.status(), `Expected ${route} to return 200 when enabled`).toBe(
        200
      );
    }
    for (const route of ["/schedule", "/assignments", "/support", "/surveys"]) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect([302, 303, 307, 308]).toContain(res.status());
      expect(res.headers()["location"] ?? "").toContain("/login");
    }
  });
});
