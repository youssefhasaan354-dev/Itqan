import crypto from "node:crypto";

const HOSTNAME_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

/**
 * Built-in baseline allowlist of verified external Quran audio CDN hosts.
 * Additional storage/CDN hosts are loaded ONLY from validated server env vars,
 * never from request input.
 */
export const BASE_MUSHAF_AUDIO_HOSTS = [
  "verses.quran.com",
  "mirrors.quranicaudio.com",
  "everyayah.com",
  "audio.qurancdn.com",
] as const;

export const ALLOWED_MUSHAF_AUDIO_HOSTS = new Set<string>(
  BASE_MUSHAF_AUDIO_HOSTS
);

function extractValidatedHostname(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.includes("://")) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" || parsed.port) return null;
      return HOSTNAME_REGEX.test(parsed.hostname)
        ? parsed.hostname.toLowerCase()
        : null;
    } catch {
      return null;
    }
  }
  return HOSTNAME_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Computes the complete allowlist of trusted audio CDN / storage hosts from
 * built-in Quran audio hosts + active storage provider hosts + ALLOWED_AUDIO_HOSTS env.
 */
export function resolveConfiguredAudioHosts(
  envSource: Record<string, string | undefined> = process.env
): Set<string> {
  const hosts = new Set<string>(BASE_MUSHAF_AUDIO_HOSTS);

  const supabaseHost = extractValidatedHostname(
    envSource.NEXT_PUBLIC_SUPABASE_URL
  );
  if (supabaseHost) hosts.add(supabaseHost);

  const r2Host = extractValidatedHostname(envSource.R2_PUBLIC_BASE_URL);
  if (r2Host) hosts.add(r2Host);

  const bunnyHost = extractValidatedHostname(
    envSource.BUNNY_AUDIO_CDN_HOSTNAME
  );
  if (bunnyHost) hosts.add(bunnyHost);

  const extra = envSource.ALLOWED_AUDIO_HOSTS;
  if (extra) {
    for (const part of extra.split(",")) {
      const clean = part.trim();
      if (!clean) continue;
      const valid = extractValidatedHostname(clean);
      if (!valid) {
        throw new Error(
          `Invalid hostname in ALLOWED_AUDIO_HOSTS env: "${clean}"`
        );
      }
      hosts.add(valid);
    }
  }

  return hosts;
}

let cachedStartupHosts: Set<string> | null = null;
let cachedEnvFingerprint = "";

export function getAllowedAudioHosts(): Set<string> {
  const fingerprint = [
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.R2_PUBLIC_BASE_URL ?? "",
    process.env.BUNNY_AUDIO_CDN_HOSTNAME ?? "",
    process.env.ALLOWED_AUDIO_HOSTS ?? "",
  ].join("|");

  if (!cachedStartupHosts || cachedEnvFingerprint !== fingerprint) {
    cachedStartupHosts = resolveConfiguredAudioHosts(process.env);
    cachedEnvFingerprint = fingerprint;
  }
  return cachedStartupHosts;
}

export function isAllowedAudioHost(hostname: string): boolean {
  return getAllowedAudioHosts().has(hostname.trim().toLowerCase());
}

/**
 * Validates any full audio playback URL (built server-side) against HTTPS +
 * startup allowlisted hosts (no arbitrary request-supplied hosts).
 */
export function isAllowedSafeAudioUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.includes("..") || rawUrl.includes("\\")) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password || parsed.port) return false;
  return isAllowedAudioHost(parsed.hostname);
}

/**
 * Constructs and validates an audio file URL strictly on the server from:
 * - a verified `reciters.audio_base_url` whose host is in `getAllowedAudioHosts()`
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
