import { expect, test } from "@playwright/test";

test.describe("Extensions Stages 2-5 — Flag Gates & Admin Guards", () => {
  test("all new public/student routes return HTTP 404 when Visibility flags are OFF", async ({
    request,
  }) => {
    for (const route of [
      "/plan",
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
        `Expected ${route} to return 404 while its flag is OFF`
      ).toBe(404);
    }
  });

  test("unauthenticated visitors attempting /admin/fees redirect to /login", async ({
    request,
  }) => {
    const res = await request.get("/admin/fees", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()["location"] ?? "").toContain("/login");
  });
});
