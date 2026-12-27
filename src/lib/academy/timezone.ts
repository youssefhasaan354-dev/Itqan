export const DEFAULT_ACADEMY_TIMEZONE = "Africa/Cairo";

export const ARABIC_WEEKDAYS = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
] as const;

export function formatCairoDateTime(
  isoString: string | null | undefined,
  timezone: string = DEFAULT_ACADEMY_TIMEZONE
): string {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: timezone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatCairoDate(
  isoString: string | null | undefined,
  timezone: string = DEFAULT_ACADEMY_TIMEZONE
): string {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: timezone,
    dateStyle: "medium",
  }).format(date);
}

export function formatDaysOfWeekAr(days: number[] | null | undefined): string {
  if (!days || days.length === 0) return "غير محدد";
  return days
    .filter((d) => d >= 0 && d <= 6)
    .map((d) => ARABIC_WEEKDAYS[d])
    .join(" · ");
}

/**
 * Generates an unguessable verification code (>= 12 chars, unambiguous alphabet).
 */
export function generateVerificationCode(length = 14): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(Math.max(12, length));
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}
