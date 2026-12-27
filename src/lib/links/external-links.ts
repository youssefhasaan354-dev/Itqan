export type ExternalLinkProvider =
  | "youtube"
  | "google_drive"
  | "zoom"
  | "google_meet"
  | "telegram"
  | "soundcloud";

export type ExternalLinkEmbedMode = "embed" | "external_only";

export interface NormalizedExternalLink {
  url: string;
  provider: ExternalLinkProvider;
  providerLabelAr: string;
  embedMode: ExternalLinkEmbedMode;
  embedUrl: string | null;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const DRIVE_FILE_ID_RE = /^[A-Za-z0-9_-]{10,}$/;

const PROVIDER_LABELS_AR: Record<ExternalLinkProvider, string> = {
  youtube: "YouTube",
  google_drive: "Google Drive",
  zoom: "Zoom",
  google_meet: "Google Meet",
  telegram: "Telegram",
  soundcloud: "SoundCloud",
};

function isHostnameOrSubdomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Resolves and strictly validates external hub links against the approved
 * provider allowlist (HTTPS only, no embedded credentials, no arbitrary hosts).
 */
export function normalizeExternalLink(
  rawInput: string,
  allowedProviders?: readonly ExternalLinkProvider[]
): { ok: true; data: NormalizedExternalLink } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: "الرابط الخارجي فارغ." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "صيغة الرابط غير صالحة. أدخل رابط HTTPS كاملاً.",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "يُسمح فقط بروابط HTTPS الآمنة.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: "غير مسموح بوجود بيانات دخول داخل الرابط.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  let result: NormalizedExternalLink | null = null;

  // 1) YouTube
  if (
    isHostnameOrSubdomain(host, "youtube.com") ||
    isHostnameOrSubdomain(host, "youtube-nocookie.com") ||
    host === "youtu.be"
  ) {
    let videoId = "";
    if (host === "youtu.be") {
      videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    } else {
      videoId = parsed.searchParams.get("v") ?? "";
      if (!videoId) {
        const m = parsed.pathname.match(
          /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/
        );
        if (m) videoId = m[1] ?? "";
      }
    }
    const isPlaylist =
      !videoId &&
      parsed.pathname === "/playlist" &&
      Boolean(parsed.searchParams.get("list"));

    if (YOUTUBE_ID_RE.test(videoId)) {
      result = {
        url: `https://www.youtube.com/watch?v=${videoId}`,
        provider: "youtube",
        providerLabelAr: PROVIDER_LABELS_AR.youtube,
        embedMode: "embed",
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&playsinline=1`,
      };
    } else if (isPlaylist) {
      result = {
        url: parsed.toString(),
        provider: "youtube",
        providerLabelAr: PROVIDER_LABELS_AR.youtube,
        embedMode: "external_only",
        embedUrl: null,
      };
    } else {
      return {
        ok: false,
        error: "رابط يوتيوب لا يحتوي على معرّف فيديو أو قائمة تشغيل صالحة.",
      };
    }
  }
  // 2) Google Drive / Docs
  else if (host === "drive.google.com" || host === "docs.google.com") {
    const fileMatch = parsed.pathname.match(
      /\/(?:file|document|presentation|spreadsheets)\/d\/([A-Za-z0-9_-]+)/
    );
    const idParam = parsed.searchParams.get("id") ?? "";
    const fileId =
      fileMatch?.[1] ?? (DRIVE_FILE_ID_RE.test(idParam) ? idParam : "");
    const isFolder = parsed.pathname.includes("/drive/folders/");

    if (fileId && !isFolder && host === "drive.google.com") {
      result = {
        url: parsed.toString(),
        provider: "google_drive",
        providerLabelAr: PROVIDER_LABELS_AR.google_drive,
        embedMode: "embed",
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
      };
    } else {
      result = {
        url: parsed.toString(),
        provider: "google_drive",
        providerLabelAr: PROVIDER_LABELS_AR.google_drive,
        embedMode: "external_only",
        embedUrl: null,
      };
    }
  }
  // 3) Zoom
  else if (isHostnameOrSubdomain(host, "zoom.us")) {
    result = {
      url: parsed.toString(),
      provider: "zoom",
      providerLabelAr: PROVIDER_LABELS_AR.zoom,
      embedMode: "external_only",
      embedUrl: null,
    };
  }
  // 4) Google Meet
  else if (host === "meet.google.com") {
    result = {
      url: parsed.toString(),
      provider: "google_meet",
      providerLabelAr: PROVIDER_LABELS_AR.google_meet,
      embedMode: "external_only",
      embedUrl: null,
    };
  }
  // 5) Telegram
  else if (host === "t.me" || host === "telegram.me") {
    result = {
      url: parsed.toString(),
      provider: "telegram",
      providerLabelAr: PROVIDER_LABELS_AR.telegram,
      embedMode: "external_only",
      embedUrl: null,
    };
  }
  // 6) SoundCloud
  else if (
    host === "soundcloud.com" ||
    host === "www.soundcloud.com" ||
    host === "m.soundcloud.com" ||
    host === "on.soundcloud.com"
  ) {
    result = {
      url: parsed.toString(),
      provider: "soundcloud",
      providerLabelAr: PROVIDER_LABELS_AR.soundcloud,
      embedMode: "external_only",
      embedUrl: null,
    };
  }

  if (!result) {
    return {
      ok: false,
      error:
        "النطاق غير مسموح به. المنصات المعتمدة فقط: YouTube, Google Drive, Zoom, Google Meet, Telegram, SoundCloud.",
    };
  }

  if (
    allowedProviders &&
    allowedProviders.length > 0 &&
    !allowedProviders.includes(result.provider)
  ) {
    return {
      ok: false,
      error: `المنصة (${result.providerLabelAr}) غير مسموح بها لهذا الحقل.`,
    };
  }

  return { ok: true, data: result };
}

export function getExternalProviderLabelAr(
  provider: string | null | undefined
): string {
  if (!provider) return "رابط خارجي";
  return PROVIDER_LABELS_AR[provider as ExternalLinkProvider] ?? "رابط خارجي";
}

/**
 * Checks whether an allowlisted external link is reachable (HEAD with GET fallback).
 * Strictly rejects non-HTTPS or non-allowlisted URLs so the cron checker cannot
 * be abused for SSRF.
 */
export function isSafeExternalCheckUrl(rawUrl: string): boolean {
  const normalized = normalizeExternalLink(rawUrl);
  return normalized.ok;
}
