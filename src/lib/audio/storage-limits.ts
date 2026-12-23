export type AudioUploadProviderKind =
  "supabase" | "r2" | "bunny" | "external_cdn";

/** Supabase Free global per-file upload limit = 50 MB; Pro supports up to bucket cap (200 MB). */
export const SUPABASE_FREE_MAX_FILE_SIZE_MB = 50;
export const AUDIO_BUCKET_MAX_FILE_SIZE_MB = 200;

export function parseMbLimit(
  raw: string | number | undefined,
  fallbackMb: number,
  maxAllowedMb = 500
): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallbackMb;
  return Math.min(maxAllowedMb, Math.floor(n));
}

export function resolveAudioStorageMaxFileMb(
  provider: AudioUploadProviderKind,
  env: Record<string, string | undefined> = typeof process !== "undefined"
    ? process.env
    : {}
): number {
  if (provider === "supabase") {
    return parseMbLimit(
      env.SUPABASE_STORAGE_MAX_FILE_SIZE_MB,
      SUPABASE_FREE_MAX_FILE_SIZE_MB,
      AUDIO_BUCKET_MAX_FILE_SIZE_MB
    );
  }
  return parseMbLimit(
    env.AUDIO_STORAGE_MAX_FILE_SIZE_MB,
    AUDIO_BUCKET_MAX_FILE_SIZE_MB,
    500
  );
}

export function resolveAudioStorageMaxFileBytes(
  provider: AudioUploadProviderKind,
  env: Record<string, string | undefined> = typeof process !== "undefined"
    ? process.env
    : {}
): number {
  return resolveAudioStorageMaxFileMb(provider, env) * 1024 * 1024;
}

export function buildStorageFileSizeExceededMessage(params: {
  fileSizeBytes: number;
  maxAllowedBytes: number;
  provider: AudioUploadProviderKind;
}): string {
  const sizeMb = (params.fileSizeBytes / (1024 * 1024)).toFixed(1);
  const limitMb = Math.round(params.maxAllowedBytes / (1024 * 1024));

  if (params.provider === "supabase") {
    return `يتجاوز الملف (${sizeMb} ميجابايت) حد الرفع المتاح حالياً لخطة Supabase (${limitMb} ميجابايت للملف الواحد). قسّم التلاوة إلى آيات أو عدّل SUPABASE_STORAGE_MAX_FILE_SIZE_MB بعد الترقية إلى خطة Pro، أو بدّل مزود الصوت إلى Cloudflare R2 / Bunny Storage.`;
  }

  return `يتجاوز الملف (${sizeMb} ميجابايت) الحد الأقصى المضبوط لمزود التخزين (${limitMb} ميجابايت). اضبط AUDIO_STORAGE_MAX_FILE_SIZE_MB أو ضغط الملف الصوتي.`;
}
