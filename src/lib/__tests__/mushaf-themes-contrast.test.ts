import { describe, expect, it } from "vitest";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

const THEMES = {
  "default-light": {
    bg: "#ffffff",
    text: "#002057",
    muted: "#42597a",
    marker: "#8a5c12",
  },
  "default-dark": {
    bg: "#0f264f",
    text: "#f5f7fb",
    muted: "#a8bbd9",
    marker: "#e6bf73",
  },
  white: {
    bg: "#ffffff",
    text: "#002057",
    muted: "#3b5275",
    marker: "#8a5c12",
  },
  sepia: {
    bg: "#f6eedc",
    text: "#2a1f10",
    muted: "#5c4627",
    marker: "#7a4c0e",
  },
  dark: {
    bg: "#061329",
    text: "#f3f6fb",
    muted: "#b2c3de",
    marker: "#e6bf73",
  },
} as const;

describe("Mushaf 4 Page Themes WCAG AA Contrast", () => {
  it("keeps text, muted, and marker colors >= 4.5:1 on every theme background", () => {
    for (const [name, t] of Object.entries(THEMES)) {
      expect(
        contrastRatio(t.bg, t.text),
        `${name} text contrast`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(t.bg, t.muted),
        `${name} muted contrast`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(t.bg, t.marker),
        `${name} marker contrast`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
