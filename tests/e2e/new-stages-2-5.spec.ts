import { expect, test } from "@playwright/test";

test.describe("Extensions Stages 2-5 — Enabled Sections & Admin Guards", () => {
  test("enabled public extension routes return HTTP 200 and /plan requires login", async ({
    request,
  }) => {
    for (const route of [
      "/placement",
      "/events",
      "/competitions",
      "/join-teacher",
      "/prayer-times",
      "/kids",
    ]) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(
        res.status(),
        `Expected enabled route ${route} to return 200`
      ).toBe(200);
    }

    const planRes = await request.get("/plan", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(planRes.status());
    expect(planRes.headers()["location"] ?? "").toContain("/login");
  });

  test("unauthenticated visitors attempting /admin/fees redirect to /login", async ({
    request,
  }) => {
    const res = await request.get("/admin/fees", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()["location"] ?? "").toContain("/login");
  });
});
