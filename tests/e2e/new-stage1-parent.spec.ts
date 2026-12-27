import { expect, test } from "@playwright/test";

test.describe("Stage 1 Parent Portal — Flag Gate & Auth Guard", () => {
  test("/parent returns 404 when page_parent_portal flag is OFF", async ({
    request,
  }) => {
    const res = await request.get("/parent", { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  });
});
