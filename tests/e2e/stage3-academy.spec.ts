import { expect, test } from "@playwright/test";

test.describe("Stage 3 Academy Hub — Default Flag Gates", () => {
  test("new academy hub routes return HTTP 404 when Visibility Registry flags are OFF", async ({
    request,
  }) => {
    const gatedRoutes = [
      "/admissions",
      "/library",
      "/ijazah",
      "/schedule",
      "/assignments",
      "/support",
      "/surveys",
    ];
    for (const route of gatedRoutes) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(
        res.status(),
        `Expected ${route} to return 404 while its flag is OFF`
      ).toBe(404);
    }
  });
});
