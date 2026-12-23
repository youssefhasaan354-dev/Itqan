import { AsyncUnzipInflate, Unzip } from "fflate";
import { parseRecitationAudioFilename } from "@/lib/audio/recitation-importer";
import { validateMediaHeaderBytes } from "@/lib/security/file-validation";

export const MAX_AUDIO_ARCHIVE_BYTES = 500 * 1024 * 1024; // 500 MB
export const MAX_AUDIO_ARCHIVE_ENTRIES = 6500;
export const MAX_SINGLE_AUDIO_FILE_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_TIMING_JSON_BYTES = 5 * 1024 * 1024; // 5 MB

const ARCHIVE_EXTENSION_TO_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  wav: "audio/wav",
  aac: "audio/aac",
  webm: "audio/webm",
};

const NESTED_ARCHIVE_EXT_RE = /\.(zip|tar|gz|tgz|bz2|xz|7z|rar)$/i;

export function isSafeArchiveEntryPath(rawEntryName: string): {
  ok: boolean;
  baseName: string;
  reason?: string;
} {
  const normalized = rawEntryName.trim();
  if (!normalized || normalized.includes("\0")) {
    return { ok: false, baseName: "", reason: "اسم ملف غير صالح داخل الأرشيف" };
  }
  if (
    normalized.startsWith("/") ||
    normalized.startsWith("\\") ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    return {
      ok: false,
      baseName: normalized,
      reason: "تم رفض مسار مطلق داخل الأرشيف",
    };
  }
  if (normalized.includes("\\")) {
    return {
      ok: false,
      baseName: normalized,
      reason: "تم رفض المسارات غير القياسية (\\)",
    };
  }
  const segments = normalized.split("/");
  if (segments.some((s) => s === "..")) {
    return {
      ok: false,
      baseName: normalized,
      reason: "تم رفض محاولة تجاوز المسار (../)",
    };
  }
  const baseName = segments[segments.length - 1]?.trim() ?? "";
  if (!baseName) {
    return { ok: false, baseName: "", reason: "مدخل مجلد فارغ" };
  }
  if (NESTED_ARCHIVE_EXT_RE.test(baseName)) {
    return {
      ok: false,
      baseName,
      reason: "الأرشيفات المتداخلة (.zip/.tar/.7z) غير مسموحة",
    };
  }
  return { ok: true, baseName };
}

export interface StreamingZipResult {
  audioFiles: File[];
  timingJsons: Array<{ name: string; content: string }>;
  rejectedEntries: Array<{ name: string; reason: string }>;
}

/**
 * Streams a ZIP file chunk-by-chunk with fflate (`Unzip`) without buffering
 * the entire compressed archive in memory. Enforces archive byte cap, entry
 * count cap, path-traversal protection, nested-archive rejection, and header magic bytes.
 */
export async function streamExtractRecitationZip(
  zipFile: File,
  granularity: "ayah_files" | "surah_files"
): Promise<StreamingZipResult> {
  if (zipFile.size === 0 || zipFile.size > MAX_AUDIO_ARCHIVE_BYTES) {
    throw new Error(
      `حجم الأرشيف يجب أن يكون بين ١ بايت و ${Math.round(MAX_AUDIO_ARCHIVE_BYTES / (1024 * 1024))} ميجابايت.`
    );
  }

  const audioFiles: File[] = [];
  const timingJsons: Array<{ name: string; content: string }> = [];
  const rejectedEntries: Array<{ name: string; reason: string }> = [];

  let entryCount = 0;

  const unzip = new Unzip((stream) => {
    // Ignore directory placeholders and macOS resource forks
    if (
      stream.name.endsWith("/") ||
      stream.name.startsWith("__MACOSX/") ||
      stream.name.endsWith("/.DS_Store") ||
      stream.name === ".DS_Store"
    ) {
      return;
    }

    entryCount += 1;
    if (entryCount > MAX_AUDIO_ARCHIVE_ENTRIES) {
      rejectedEntries.push({
        name: stream.name,
        reason: `تجاوز الأرشيف الحد الأقصى (${MAX_AUDIO_ARCHIVE_ENTRIES} ملفاً)`,
      });
      return;
    }

    const pathCheck = isSafeArchiveEntryPath(stream.name);
    if (!pathCheck.ok) {
      rejectedEntries.push({
        name: stream.name,
        reason: pathCheck.reason ?? "مسار غير آمن",
      });
      return;
    }

    const baseName = pathCheck.baseName;
    const isTimingJson = /\.json$/i.test(baseName);

    let targetMime = "application/json";
    if (!isTimingJson) {
      const parsedName = parseRecitationAudioFilename(baseName, granularity);
      if (!parsedName.ok) {
        rejectedEntries.push({ name: baseName, reason: parsedName.reason });
        return;
      }
      targetMime =
        ARCHIVE_EXTENSION_TO_MIME[parsedName.extension] ?? "audio/mpeg";
    }

    const maxBytes = isTimingJson
      ? MAX_TIMING_JSON_BYTES
      : MAX_SINGLE_AUDIO_FILE_BYTES;
    if (
      typeof stream.originalSize === "number" &&
      stream.originalSize > maxBytes
    ) {
      rejectedEntries.push({
        name: baseName,
        reason: "تجاوز حجم الملف الحد الأقصى المسموح.",
      });
      return;
    }

    const chunks: BlobPart[] = [];
    let totalBytes = 0;
    let headerChecked = isTimingJson;
    let aborted = false;

    stream.ondata = (err, data, final) => {
      if (aborted) return;
      if (err) {
        aborted = true;
        rejectedEntries.push({
          name: baseName,
          reason: "فشل فك ضغط الملف من الأرشيف.",
        });
        return;
      }

      totalBytes += data.byteLength;
      if (totalBytes > maxBytes) {
        aborted = true;
        rejectedEntries.push({
          name: baseName,
          reason: "تجاوز الملف الحد الأقصى للحجم أثناء القراءة.",
        });
        return;
      }

      if (data.byteLength > 0) {
        const copy = new Uint8Array(data.byteLength);
        copy.set(data);
        if (!headerChecked && totalBytes >= 12) {
          headerChecked = true;
          const magicCheck = validateMediaHeaderBytes(copy, targetMime);
          if (!magicCheck.valid) {
            aborted = true;
            rejectedEntries.push({
              name: baseName,
              reason: magicCheck.error,
            });
            return;
          }
        }
        chunks.push(copy.buffer);
      }

      if (final) {
        if (!isTimingJson) {
          if (!headerChecked && chunks.length > 0) {
            // Re-check short audio files (<12B already fails magic check cleanly)
            const firstBytes = new Uint8Array(chunks[0] as ArrayBuffer);
            const magicCheck = validateMediaHeaderBytes(firstBytes, targetMime);
            if (!magicCheck.valid) {
              rejectedEntries.push({
                name: baseName,
                reason: magicCheck.error,
              });
              return;
            }
          }
          audioFiles.push(
            new File(chunks, baseName, {
              type: targetMime,
            })
          );
        } else {
          const textDecoder = new TextDecoder();
          const merged = new Uint8Array(totalBytes);
          let offset = 0;
          for (const part of chunks) {
            const view = new Uint8Array(part as ArrayBuffer);
            merged.set(view, offset);
            offset += view.byteLength;
          }
          timingJsons.push({
            name: baseName,
            content: textDecoder.decode(merged),
          });
        }
      }
    };
    stream.start();
  });

  unzip.register(AsyncUnzipInflate);

  const reader = zipFile.stream().getReader();
  let streamTotalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      unzip.push(new Uint8Array(0), true);
      break;
    }
    if (value) {
      streamTotalBytes += value.byteLength;
      if (streamTotalBytes > MAX_AUDIO_ARCHIVE_BYTES) {
        await reader.cancel();
        throw new Error("حجم ملف الأرشيف تجاوز الحد المسموح أثناء البث.");
      }
      unzip.push(value, false);
    }
  }

  return { audioFiles, timingJsons, rejectedEntries };
}

/**
 * Validates the first bytes of a local File against its declared audio MIME
 * before starting a network upload.
 */
export async function validateLocalAudioMagicBytes(
  file: File,
  maxSingleFileBytes = MAX_SINGLE_AUDIO_FILE_BYTES,
  customSizeError?: string
): Promise<{ valid: true; mime: string } | { valid: false; error: string }> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const resolvedMime =
    file.type && file.type.startsWith("audio/")
      ? file.type
      : (ARCHIVE_EXTENSION_TO_MIME[ext] ?? "audio/mpeg");

  if (file.size <= 0 || file.size > maxSingleFileBytes) {
    return {
      valid: false,
      error:
        customSizeError ??
        `حجم الملف يجب أن لا يتجاوز ${Math.round(maxSingleFileBytes / (1024 * 1024))} ميجابايت.`,
    };
  }

  const headSlice = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const check = validateMediaHeaderBytes(headSlice, resolvedMime);
  if (!check.valid) {
    return { valid: false, error: check.error };
  }
  return { valid: true, mime: resolvedMime };
}
