import { describe, expect, it } from "vitest";
import { sanitizeRedirectPath } from "@/lib/auth/schemas";

describe("sanitizeRedirectPath", () => {
  it("allows relative app paths", () => {
    expect(sanitizeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/mushaf?page=1")).toBe("/mushaf?page=1");
  });

  it("blocks open-redirect payloads", () => {
    expect(sanitizeRedirectPath("https://evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath(undefined)).toBe("/dashboard");
  });
});
