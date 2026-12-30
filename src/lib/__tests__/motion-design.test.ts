import { describe, expect, it } from "vitest";
import { resolveEffectiveMotion } from "@/lib/motion";

describe("Motion Tier Resolution — Always On Except OS prefers-reduced-motion", () => {
  it("keeps motion full regardless of legacy admin/low-power flags and respects only OS prefers-reduced-motion", () => {
    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "off",
        osReducedMotion: false,
        lowPowerDevice: true,
      })
    ).toBe("full");

    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "reduced",
        osReducedMotion: false,
        lowPowerDevice: true,
      })
    ).toBe("full");

    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "full",
        osReducedMotion: false,
        lowPowerDevice: false,
      })
    ).toBe("full");

    expect(
      resolveEffectiveMotion({
        adminMotionLevel: "full",
        osReducedMotion: true,
        lowPowerDevice: false,
      })
    ).toBe("reduced");
  });
});
