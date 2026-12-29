import { expect, test } from "@playwright/test";

test.describe("Stage 1 Parent Portal — Enabled Dev Auth Guard", () => {
  test("/parent redirects unauthenticated visitors to /login when enabled", async ({
    request,
  }) => {
    const res = await request.get("/parent", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(res.status());
    expect(res.headers()["location"] ?? "").toContain("/login");
  });
});
