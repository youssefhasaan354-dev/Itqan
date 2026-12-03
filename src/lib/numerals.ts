import type { NumeralStyle } from "@/config/site";

const ARABIC_INDIC_DIGITS = [
  "٠",
  "١",
  "٢",
  "٣",
  "٤",
  "٥",
  "٦",
  "٧",
  "٨",
  "٩",
] as const;

/**
 * Formats an integer or numeric string using either Arabic-Indic (٠١٢٣)
 * or Western (0123) numerals based on platform settings.
 */
export function formatDigits(
  value: number | string,
  style: NumeralStyle = "arabic_indic"
): string {
  const str = String(value);
  if (style === "western") {
    return str.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  }
  return str.replace(/[0-9]/g, (d) => {
    const idx = Number(d);
    return ARABIC_INDIC_DIGITS[idx] ?? d;
  });
}
