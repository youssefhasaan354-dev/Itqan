import { describe, expect, it } from "vitest";
import { resolveEffectiveMotion } from "@/lib/motion";

describe("Prompt 2.5 — Motion Tier Resolution", () => {
  it("prioritizes admin off and OS prefers-reduced-motion before reduced/full", () => {
    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "off",
        osReducedMotion: false,
        lowPowerDevice: false,
      })
    ).toBe("off");

    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "full",
        osReducedMotion: true,
        lowPowerDevice: false,
      })
    ).toBe("off");

    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "reduced",
        osReducedMotion: false,
        lowPowerDevice: false,
      })
    ).toBe("reduced");

    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "full",
        osReducedMotion: false,
        lowPowerDevice: true,
      })
    ).toBe("reduced");

    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "full",
        osReducedMotion: false,
        lowPowerDevice: false,
      })
    ).toBe("full");
  });
});
