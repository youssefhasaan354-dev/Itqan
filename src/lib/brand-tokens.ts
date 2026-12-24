/**
 * Single TypeScript source of truth for Athar Al-Quran color hex tokens
 * (for Canvas/Satori contexts such as Open Graph image & Web App Manifest
 * where CSS custom properties are unavailable). Keep aligned with `globals.css`.
 */
export const BRAND_HEX = {
  white: "#FFFFFF",
  surfaceSubtle: "#F4F7FB",
  navy: "#002057",
  navyDeep: "#061329",
  gold: "#CA8E2B",
  goldText: "#8A5C12",
  goldLight: "#E6BF73",
  goldBorderLight: "rgba(202, 142, 43, 0.45)",
} as const;
