import crypto from "node:crypto";

/**
 * Closed allowlist of verified external Quran audio CDN hosts.
 * No user-supplied or arbitrary external audio URLs are ever permitted.
 */
export const ALLOWED_MUSHAF_AUDIO_HOSTS = new Set<string>([
  "verses.quran.com",
  "mirrors.quranicaudio.com",
  "everyayah.com",
  "audio.qurancdn.com",
]);

export function isAllowedAudioHost(hostname: string): boolean {
  return ALLOWED_MUSHAF_AUDIO_HOSTS.has(hostname.trim().toLowerCase());
}

/**
 * Constructs and validates an audio file URL strictly on the server from:
 * - a verified `reciters.audio_base_url` whose host is in `ALLOWED_MUSHAF_AUDIO_HOSTS`
 * - validated `surahNumber` (`1..114`) and `ayahNumber` (`1..286`) formatted as `SSAAA.mp3`
 */
export function buildSafeReciterAudioUrl(params: {
  audioBaseUrl: string;
  surahNumber: number;
  ayahNumber: number;
}): string | null {
  const { audioBaseUrl, surahNumber, ayahNumber } = params;

  if (
    !Number.isInteger(surahNumber) ||
    surahNumber < 1 ||
    surahNumber > 114 ||
    !Number.isInteger(ayahNumber) ||
    ayahNumber < 1 ||
    ayahNumber > 286
  ) {
    return null;
  }

  if (audioBaseUrl.includes("..") || audioBaseUrl.includes("\\")) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(audioBaseUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password || parsed.port) return null;
  if (!isAllowedAudioHost(parsed.hostname)) return null;

  const ss = String(surahNumber).padStart(3, "0");
  const aaa = String(ayahNumber).padStart(3, "0");
  const cleanPath = parsed.pathname.replace(/\/+$/, "");

  // Reject unexpected path traversal
  if (cleanPath.includes("..")) return null;

  return `${parsed.origin}${cleanPath}/${ss}${aaa}.mp3`;
}

export function hashClientIpFromRequest(req: Request): string {
  const forwarded =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const realIp = req.headers.get("x-real-ip")?.trim() ?? "";
  const ua = req.headers.get("user-agent") ?? "";
  const raw = forwarded || realIp || `ua:${ua.slice(0, 80)}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
}
