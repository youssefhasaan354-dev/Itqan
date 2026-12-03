import { describe, expect, it } from "vitest";
import { getVisibleSocialLinks } from "@/config/site";

describe("getVisibleSocialLinks", () => {
  it("hides empty, whitespace, hash, and non-http social links", () => {
    const visible = getVisibleSocialLinks({
      youtube: "https://youtube.com/@itqan",
      telegram: "",
      whatsapp: "   ",
      x: "#",
      instagram: "javascript:alert(1)",
      facebook: null,
    });

    expect(visible).toEqual([
      { key: "youtube", url: "https://youtube.com/@itqan" },
    ]);
  });
});
