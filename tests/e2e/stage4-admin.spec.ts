import { expect, test } from "@playwright/test";

test.describe("Stage 4 Admin Dashboard & Academy Console Guards", () => {
  test("unauthenticated visitors attempting /admin/academy and /admin/users/[id] redirect to /login", async ({
    request,
  }) => {
    for (const route of [
      "/admin/academy",
      "/admin/users/00000000-0000-4000-8000-000000000001",
    ]) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect([302, 303, 307, 308]).toContain(res.status());
      expect(res.headers()["location"] ?? "").toContain("/login");
    }
  });
});
