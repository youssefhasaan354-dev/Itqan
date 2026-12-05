const ALLOWED_BRAND_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

export const MAX_BRAND_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Validates image file buffers by magic bytes (not just filename or HTTP Content-Type)
 * to prevent spoofed executables or SVG XSS payloads in brand asset uploads.
 */
export function validateBrandImageBytes(
  bytes: Uint8Array,
  declaredMime: string
): { valid: true; extension: string } | { valid: false; error: string } {
  if (bytes.length === 0) {
    return { valid: false, error: "الملف فارغ." };
  }
  if (bytes.length > MAX_BRAND_IMAGE_BYTES) {
    return {
      valid: false,
      error: "حجم الصورة يتجاوز الحد المسموح (٢ ميجابايت).",
    };
  }
  if (!ALLOWED_BRAND_IMAGE_MIMES.has(declaredMime)) {
    return {
      valid: false,
      error: "صيغة الملف غير مدعومة. الصيغ المسموحة: PNG, JPG, WebP, ICO.",
    };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { valid: true, extension: "png" };
  }

  // JPEG: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { valid: true, extension: "jpg" };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, extension: "webp" };
  }

  // ICO: 00 00 01 00
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return { valid: true, extension: "ico" };
  }

  return {
    valid: false,
    error: "توقيع الملف الثنائي لا يطابق صورة صالحة.",
  };
}
