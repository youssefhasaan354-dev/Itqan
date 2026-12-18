export function normalizeWhatsAppNumber(
  raw: string | null | undefined
): string {
  if (!raw) return "";
  const stripped = raw.trim().replace(/[^\d+]/g, "");
  if (!stripped) return "";
  const digits = stripped.startsWith("+") ? stripped.slice(1) : stripped;
  const normalized = digits.startsWith("00") ? digits.slice(2) : digits;
  if (!/^[1-9][0-9]{7,14}$/.test(normalized)) {
    return "";
  }
  return normalized;
}

export function isValidWhatsAppNumberInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return normalizeWhatsAppNumber(trimmed).length > 0;
}

export const DEFAULT_WHATSAPP_MESSAGE_TEMPLATE =
  "السلام عليكم، أرغب في الاشتراك في دورة: {course_title}\nالرابط: {course_url}";

export interface CourseWhatsAppLinkInput {
  whatsappNumber: string | null | undefined;
  messageTemplate?: string | null | undefined;
  courseTitle: string;
  courseUrl: string;
}

/**
 * Builds a `https://wa.me/<number>?text=...` URL containing ONLY the course
 * title and URL. Never includes user email, tokens, or PII.
 */
export function buildCourseWhatsAppUrl(
  input: CourseWhatsAppLinkInput
): string | null {
  const cleanNumber = normalizeWhatsAppNumber(input.whatsappNumber);
  if (!cleanNumber) return null;

  const template =
    input.messageTemplate?.trim() || DEFAULT_WHATSAPP_MESSAGE_TEMPLATE;
  const message = template
    .replaceAll("{course_title}", input.courseTitle.trim())
    .replaceAll("{course_url}", input.courseUrl.trim());

  const params = new URLSearchParams({ text: message });
  return `https://wa.me/${cleanNumber}?${params.toString()}`;
}
