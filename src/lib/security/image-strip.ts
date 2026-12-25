/**
 * Pure TypeScript / Buffer binary image metadata stripper (EXIF / XMP / ICC / comments).
 * Removes personal/camera/GPS metadata from PNG, JPEG, and WebP uploads before storing
 * student or child avatars in the private `user-avatars` bucket.
 */

const ALLOWED_AVATAR_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

function stripJpegMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  const out: Uint8Array[] = [bytes.slice(0, 2)]; // SOI 0xFF 0xD8
  let offset = 2;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      return null;
    }

    const marker = bytes[offset + 1]!;
    // Skip padding 0xFF bytes if any
    if (marker === 0xff) {
      offset++;
      continue;
    }

    // SOS (Start of Scan 0xFF 0xDA): remainder up to EOI is compressed entropy-coded scan data
    if (marker === 0xda) {
      out.push(bytes.slice(offset));
      return concatChunks(out);
    }

    // EOI (0xD9) or standalone RSTm / TEM markers have no length field
    if (marker === 0xd9) {
      out.push(bytes.slice(offset, offset + 2));
      return concatChunks(out);
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      out.push(bytes.slice(offset, offset + 2));
      offset += 2;
      continue;
    }

    if (offset + 3 >= bytes.length) return null;
    const segLen = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
    if (segLen < 2 || offset + 2 + segLen > bytes.length) {
      return null;
    }

    const isAppMetadata = marker >= 0xe1 && marker <= 0xef; // APP1(Exif/XMP)..APP15
    const isComment = marker === 0xfe; // COM

    // Keep minimal JFIF APP0 (0xE0) and all structural markers; drop APP1..APP15 & COM
    if (!isAppMetadata && !isComment) {
      out.push(bytes.slice(offset, offset + 2 + segLen));
    }

    offset += 2 + segLen;
  }

  return concatChunks(out);
}

const PNG_CRITICAL_AND_COLOR_SAFE = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "sRGB",
]);

function stripPngMetadata(bytes: Uint8Array): Uint8Array | null {
  if (
    bytes.length < 33 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }

  const out: Uint8Array[] = [bytes.slice(0, 8)];
  let offset = 8;
  let sawIhdr = false;
  let sawIend = false;

  while (offset + 8 <= bytes.length) {
    const view = new DataView(
      bytes.buffer,
      bytes.byteOffset + offset,
      bytes.byteLength - offset
    );
    const len = view.getUint32(0, false);
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!
    );
    const totalChunkSize = 12 + len; // length(4) + type(4) + data(len) + crc(4)
    if (offset + totalChunkSize > bytes.length) {
      return null;
    }

    if (type === "IHDR") sawIhdr = true;
    if (type === "IEND") sawIend = true;

    // Drops eXIf, tEXt, zTXt, iTXt, tIME, pHYs, iCCP, etc.
    if (PNG_CRITICAL_AND_COLOR_SAFE.has(type)) {
      out.push(bytes.slice(offset, offset + totalChunkSize));
    }

    offset += totalChunkSize;
    if (type === "IEND") break;
  }

  if (!sawIhdr || !sawIend) return null;
  return concatChunks(out);
}

const WEBP_STRIP_CHUNKS = new Set(["EXIF", "XMP ", "ICCP"]);

function stripWebpMetadata(bytes: Uint8Array): Uint8Array | null {
  if (
    bytes.length < 16 ||
    String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!) !==
      "RIFF" ||
    String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!) !== "WEBP"
  ) {
    return null;
  }

  const chunks: Uint8Array[] = [];
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourCc = String.fromCharCode(
      bytes[offset]!,
      bytes[offset + 1]!,
      bytes[offset + 2]!,
      bytes[offset + 3]!
    );
    const chunkSize =
      bytes[offset + 4]! |
      (bytes[offset + 5]! << 8) |
      (bytes[offset + 6]! << 16) |
      (bytes[offset + 7]! << 24);
    const paddedSize = chunkSize + (chunkSize % 2);
    const totalLen = 8 + paddedSize;
    if (chunkSize < 0 || offset + totalLen > bytes.length) {
      return null;
    }

    if (!WEBP_STRIP_CHUNKS.has(fourCc)) {
      const slice = bytes.slice(offset, offset + totalLen);
      // Clear ICC (bit 5), EXIF (bit 3), XMP (bit 2) flags in VP8X header byte 8
      if (fourCc === "VP8X" && slice.length >= 12) {
        slice[8] = slice[8]! & ~0b00101100;
      }
      chunks.push(slice);
    }

    offset += totalLen;
  }

  if (chunks.length === 0) return null;
  const payload = concatChunks(chunks);
  const riffSize = 4 + payload.length; // "WEBP" + chunks
  const header = new Uint8Array(12);
  header.set(bytes.slice(0, 4), 0); // "RIFF"
  header[4] = riffSize & 0xff;
  header[5] = (riffSize >> 8) & 0xff;
  header[6] = (riffSize >> 16) & 0xff;
  header[7] = (riffSize >> 24) & 0xff;
  header.set(bytes.slice(8, 12), 8); // "WEBP"
  return concatChunks([header, payload]);
}

function concatChunks(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const merged = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    merged.set(p, pos);
    pos += p.length;
  }
  return merged;
}

export function validateAndStripAvatarMetadata(
  bytes: Uint8Array,
  declaredMime: string
):
  | {
      valid: true;
      extension: "png" | "jpg" | "webp";
      mime: string;
      strippedBytes: Uint8Array;
    }
  | { valid: false; error: string } {
  if (bytes.length === 0) {
    return { valid: false, error: "الملف فارغ." };
  }
  if (bytes.length > MAX_AVATAR_BYTES) {
    return {
      valid: false,
      error: "حجم الصورة الشخصية يتجاوز الحد المسموح (٢ ميجابايت).",
    };
  }
  const mime = declaredMime.trim().toLowerCase();
  if (!ALLOWED_AVATAR_MIMES.has(mime)) {
    return {
      valid: false,
      error: "الصيغ المسموحة للصورة الشخصية: PNG أو JPG أو WebP فقط.",
    };
  }

  // Detect real magic bytes
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const stripped = stripJpegMetadata(bytes);
    if (!stripped) {
      return { valid: false, error: "ملف JPEG غير صالح أو تالف." };
    }
    return {
      valid: true,
      extension: "jpg",
      mime: "image/jpeg",
      strippedBytes: stripped,
    };
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const stripped = stripPngMetadata(bytes);
    if (!stripped) {
      return { valid: false, error: "ملف PNG غير صالح أو تالف." };
    }
    return {
      valid: true,
      extension: "png",
      mime: "image/png",
      strippedBytes: stripped,
    };
  }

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
    const stripped = stripWebpMetadata(bytes);
    if (!stripped) {
      return { valid: false, error: "ملف WebP غير صالح أو تالف." };
    }
    return {
      valid: true,
      extension: "webp",
      mime: "image/webp",
      strippedBytes: stripped,
    };
  }

  return {
    valid: false,
    error: "توقيع الملف الثنائي لا يطابق صورة صالحة (PNG / JPG / WebP).",
  };
}
