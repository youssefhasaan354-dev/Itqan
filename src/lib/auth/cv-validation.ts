import crypto from "node:crypto";

export const MAX_TEACHER_CV_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_CV_EXTENSIONS = new Map<string, string>([
  [".pdf", "application/pdf"],
  [".doc", "application/msword"],
  [
    ".docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
]);

function matchesMagicBytes(buf: Uint8Array, mime: string): boolean {
  if (buf.length < 4) return false;
  if (mime === "application/pdf") {
    return (
      buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46
    ); // %PDF
  }
  if (mime === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    );
  }
  if (mime === "application/msword") {
    return (
      buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0
    );
  }
  if (
    mime ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return (
      buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04
    );
  }
  return false;
}

export function validateTeacherCvBytes(
  fileName: string,
  bytes: Uint8Array
):
  | { ok: true; mime: string; ext: string; storagePath: string }
  | { ok: false; error: string } {
  if (bytes.byteLength === 0) {
    return { ok: false, error: "ملف السيرة الذاتية فارغ." };
  }
  if (bytes.byteLength > MAX_TEACHER_CV_BYTES) {
    return {
      ok: false,
      error: "حجم السيرة الذاتية يجب ألا يتجاوز 10 ميجابايت.",
    };
  }

  const lower = fileName.trim().toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext = dot >= 0 ? lower.slice(dot) : "";
  const mime = ALLOWED_CV_EXTENSIONS.get(ext);
  if (!mime) {
    return {
      ok: false,
      error:
        "صيغة السيرة الذاتية غير مدعومة. المسموح: PDF أو DOC أو DOCX أو صورة JPG/PNG.",
    };
  }

  if (!matchesMagicBytes(bytes, mime)) {
    return {
      ok: false,
      error: "محتوى الملف لا يطابق صيغته المعلنة. يُرجى رفع ملف سليم.",
    };
  }

  // Strictly random, non-guessable path (never uses original filename)
  const storagePath = `cvs/${crypto.randomUUID()}${ext}`;
  return { ok: true, mime, ext, storagePath };
}
