import { describe, expect, it } from "vitest";
import { formatDigits } from "@/lib/numerals";

describe("formatDigits", () => {
  it("converts Western digits to Arabic-Indic by default", () => {
    expect(formatDigits(6236, "arabic_indic")).toBe("٦٢٣٦");
    expect(formatDigits("صفحة 604", "arabic_indic")).toBe("صفحة ٦٠٤");
  });

  it("converts Arabic-Indic digits to Western when requested", () => {
    expect(formatDigits("١١٤", "western")).toBe("114");
    expect(formatDigits(2026, "western")).toBe("2026");
  });
});
