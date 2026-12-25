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

export type UploadBucket = "public-assets" | "lesson-media";

export const BUCKET_UPLOAD_RULES: Record<
  UploadBucket,
  { maxBytes: number; allowedMimes: ReadonlySet<string> }
> = {
  "public-assets": {
    maxBytes: 5 * 1024 * 1024, // 5 MB (no SVG allowed)
    allowedMimes: new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
      "image/x-icon",
      "image/vnd.microsoft.icon",
    ]),
  },
  "lesson-media": {
    maxBytes: 50 * 1024 * 1024, // 50 MB (audio + PDF + lesson images)
    allowedMimes: new Set([
      "audio/mpeg",
      "audio/mp3",
      "audio/wav",
      "audio/x-wav",
      "audio/ogg",
      "audio/mp4",
      "audio/aac",
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]),
  },
};

const MIME_DEFAULT_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "application/pdf": "pdf",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
};

export function validateMediaUploadDeclaration(
  bucket: UploadBucket,
  declaredMime: string,
  sizeBytes: number
): { valid: true; extension: string } | { valid: false; error: string } {
  const rules = BUCKET_UPLOAD_RULES[bucket];
  const normalizedMime = declaredMime.trim().toLowerCase();

  if (normalizedMime === "image/svg+xml") {
    return {
      valid: false,
      error: "ملفات SVG غير مسموح بها في مكتبة الوسائط لأسباب أمنية.",
    };
  }

  if (!rules.allowedMimes.has(normalizedMime)) {
    return {
      valid: false,
      error: "نوع الملف غير مدعوم لهذه الحاوية.",
    };
  }

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: "حجم الملف غير صالح أو فارغ." };
  }

  if (sizeBytes > rules.maxBytes) {
    const limitMb = Math.round(rules.maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `حجم الملف يتجاوز الحد المسموح (${limitMb} ميجابايت).`,
    };
  }

  return {
    valid: true,
    extension: MIME_DEFAULT_EXT[normalizedMime] ?? "bin",
  };
}

function asciiAt(bytes: Uint8Array, start: number, len: number): string {
  if (bytes.length < start + len) return "";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i] ?? 0);
  }
  return out;
}

function containsMarkupSignature(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 512);
  let text = "";
  for (let i = 0; i < sampleLen; i++) {
    text += String.fromCharCode(bytes[i] ?? 0);
  }
  const lower = text.toLowerCase();
  return (
    lower.includes("<svg") ||
    lower.includes("<script") ||
    lower.includes("<!doctype") ||
    lower.includes("<html")
  );
}

/**
 * Verifies magic bytes match the declared MIME type after Storage upload
 * before flipping media_assets.status from 'pending' to 'ready'.
 */
export function validateMediaHeaderBytes(
  bytes: Uint8Array,
  declaredMime: string
): { valid: true } | { valid: false; error: string } {
  if (bytes.length < 4) {
    return { valid: false, error: "محتوى الملف ناقص أو غير صالح." };
  }

  if (containsMarkupSignature(bytes)) {
    return {
      valid: false,
      error: "تم رصد محتوى نصوص برمجية/SVG مرفوض داخل الملف.",
    };
  }

  const mime = declaredMime.trim().toLowerCase();

  if (mime === "image/png") {
    const ok =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع PNG غير صالح." };
  }

  if (mime === "image/jpeg") {
    const ok = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع JPEG غير صالح." };
  }

  if (mime === "image/webp") {
    const ok =
      bytes.length >= 12 &&
      asciiAt(bytes, 0, 4) === "RIFF" &&
      asciiAt(bytes, 8, 4) === "WEBP";
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع WebP غير صالح." };
  }

  if (mime === "image/avif") {
    const ok =
      bytes.length >= 12 &&
      asciiAt(bytes, 4, 4) === "ftyp" &&
      (asciiAt(bytes, 8, 4) === "avif" || asciiAt(bytes, 8, 4) === "avis");
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع AVIF غير صالح." };
  }

  if (mime === "image/x-icon" || mime === "image/vnd.microsoft.icon") {
    const ok =
      bytes[0] === 0x00 &&
      bytes[1] === 0x00 &&
      bytes[2] === 0x01 &&
      bytes[3] === 0x00;
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع ICO غير صالح." };
  }

  if (mime === "application/pdf") {
    const ok = asciiAt(bytes, 0, 5) === "%PDF-";
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع ملف PDF غير صالح." };
  }

  if (mime === "audio/mpeg" || mime === "audio/mp3") {
    const hasId3 = asciiAt(bytes, 0, 3) === "ID3";
    const hasSync = bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0;
    return hasId3 || hasSync
      ? { valid: true }
      : { valid: false, error: "توقيع ملف MP3 غير صالح." };
  }

  if (mime === "audio/wav" || mime === "audio/x-wav") {
    const ok =
      bytes.length >= 12 &&
      asciiAt(bytes, 0, 4) === "RIFF" &&
      asciiAt(bytes, 8, 4) === "WAVE";
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع ملف WAV غير صالح." };
  }

  if (mime === "audio/ogg") {
    const ok = asciiAt(bytes, 0, 4) === "OggS";
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع ملف OGG غير صالح." };
  }

  if (mime === "audio/mp4") {
    const ok = bytes.length >= 8 && asciiAt(bytes, 4, 4) === "ftyp";
    return ok
      ? { valid: true }
      : { valid: false, error: "توقيع ملف M4A/MP4 غير صالح." };
  }

  if (mime === "audio/aac") {
    const hasAdif = asciiAt(bytes, 0, 4) === "ADIF";
    const hasAdts = bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf0) === 0xf0;
    return hasAdif || hasAdts
      ? { valid: true }
      : { valid: false, error: "توقيع ملف AAC غير صالح." };
  }

  if (mime === "audio/webm") {
    const hasEbml =
      bytes.length >= 4 &&
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3;
    return hasEbml
      ? { valid: true }
      : { valid: false, error: "توقيع ملف WebM غير صالح." };
  }

  return { valid: false, error: "نوع الملف غير مدعوم للتحقق الثنائي." };
}

export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const RECEIPT_ALLOWED_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export function validateReceiptUploadDeclaration(
  declaredMime: string,
  sizeBytes: number
): { valid: true; extension: string } | { valid: false; error: string } {
  const mime = declaredMime.trim().toLowerCase();
  if (!RECEIPT_ALLOWED_MIMES.has(mime)) {
    return {
      valid: false,
      error: "صيغة الإيصال غير مدعومة. الصيغ المسموحة: JPG, PNG, WebP, PDF.",
    };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: "حجم ملف الإيصال غير صالح." };
  }
  if (sizeBytes > RECEIPT_MAX_BYTES) {
    return {
      valid: false,
      error: "حجم الإيصال يتجاوز الحد الأقصى المسموح (٥ ميجابايت).",
    };
  }
  return {
    valid: true,
    extension: MIME_DEFAULT_EXT[mime] ?? "bin",
  };
}

export const MAX_WOFF2_FONT_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validates that an uploaded Mushaf edition font is a genuine WOFF2 binary
 * ("wOF2" header bytes 77 4F 46 32) within the size limit.
 */
export function validateWoff2FontBytes(
  bytes: Uint8Array,
  declaredMime?: string
): { valid: true } | { valid: false; error: string } {
  if (bytes.length < 44) {
    return { valid: false, error: "ملف الخط غير مكتمل أو تالف." };
  }
  if (bytes.length > MAX_WOFF2_FONT_BYTES) {
    return {
      valid: false,
      error: "حجم ملف الخط يتجاوز الحد الأقصى المسموح (١٠ ميجابايت).",
    };
  }
  if (
    declaredMime &&
    !new Set([
      "font/woff2",
      "application/font-woff2",
      "application/octet-stream",
      "",
    ]).has(declaredMime.trim().toLowerCase())
  ) {
    return {
      valid: false,
      error: "صيغة خط الطبعة المسموحة هي WOFF2 فقط (.woff2).",
    };
  }
  // WOFF2 signature: 'wOF2' = 0x77 0x4F 0x46 0x32
  if (
    bytes[0] !== 0x77 ||
    bytes[1] !== 0x4f ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x32
  ) {
    return {
      valid: false,
      error: "التوقيع الثنائي للملف لا يطابق خط WOFF2 صالح.",
    };
  }
  return { valid: true };
}
