import "server-only";

import { getAuthorizedLessonMediaUrl } from "@/lib/media/signed-url";

export type ResolvedMediaPlayback =
  | {
      ok: true;
      mode: "storage_signed";
      url: string;
      expiresInSeconds: number;
      canAutoRefresh: true;
    }
  | {
      ok: true;
      mode: "external_embed";
      embedUrl: string;
      providerName: "youtube" | "vimeo" | "bunny";
      canAutoRefresh: false;
    }
  | {
      ok: false;
      error: string;
    };

export interface MediaProvider {
  readonly id: "supabase_storage" | "external_embed";
  resolveLessonVideo(input: {
    lessonId: string;
    videoMediaId?: string | null;
    externalVideoUrl?: string | null;
  }): Promise<ResolvedMediaPlayback>;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID_RE = /^\d{4,15}$/;

/**
 * Validates and transforms external video links (YouTube, Vimeo, Bunny Stream)
 * into a safe HTTPS embed URL. Blocks arbitrary URLs / XSS protocols.
 */
export function normalizeSafeExternalVideoEmbed(rawUrl: string):
  | {
      ok: true;
      embedUrl: string;
      providerName: "youtube" | "vimeo" | "bunny";
    }
  | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "رابط الفيديو الخارجي فارغ." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "صيغة رابط الفيديو الخارجي غير صالحة." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "يجب أن يبدأ رابط الفيديو بـ https:// فقط." };
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube / YouTube Nocookie
  if (
    host === "www.youtube.com" ||
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "www.youtube-nocookie.com" ||
    host === "youtube-nocookie.com"
  ) {
    let videoId = parsed.searchParams.get("v") ?? "";
    if (!videoId && parsed.pathname.startsWith("/embed/")) {
      videoId = parsed.pathname.slice("/embed/".length).split("/")[0] ?? "";
    }
    if (!videoId && parsed.pathname.startsWith("/shorts/")) {
      videoId = parsed.pathname.slice("/shorts/".length).split("/")[0] ?? "";
    }
    if (!YOUTUBE_ID_RE.test(videoId)) {
      return { ok: false, error: "تعذر استخراج معرّف فيديو YouTube الصالح." };
    }
    return {
      ok: true,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
      providerName: "youtube",
    };
  }

  if (host === "youtu.be") {
    const videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    if (!YOUTUBE_ID_RE.test(videoId)) {
      return { ok: false, error: "رابط youtu.be غير صالح." };
    }
    return {
      ok: true,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
      providerName: "youtube",
    };
  }

  // Vimeo
  if (
    host === "vimeo.com" ||
    host === "www.vimeo.com" ||
    host === "player.vimeo.com"
  ) {
    const parts = parsed.pathname.split("/").filter(Boolean);
    const idCandidate =
      host === "player.vimeo.com" && parts[0] === "video" ? parts[1] : parts[0];
    if (!idCandidate || !VIMEO_ID_RE.test(idCandidate)) {
      return { ok: false, error: "معرّف فيديو Vimeo غير صالح." };
    }
    return {
      ok: true,
      embedUrl: `https://player.vimeo.com/video/${idCandidate}`,
      providerName: "vimeo",
    };
  }

  // Bunny Stream
  if (host === "iframe.mediadelivery.net") {
    const parts = parsed.pathname.split("/").filter(Boolean);
    if ((parts[0] === "embed" || parts[0] === "play") && parts[1] && parts[2]) {
      return {
        ok: true,
        embedUrl: `https://iframe.mediadelivery.net/embed/${encodeURIComponent(parts[1])}/${encodeURIComponent(parts[2])}`,
        providerName: "bunny",
      };
    }
    return { ok: false, error: "رابط Bunny Stream غير صالح." };
  }

  return {
    ok: false,
    error:
      "مزود الفيديو الخارجي غير مدعوم في المنصة (YouTube / Vimeo / Bunny فقط).",
  };
}

export class SupabaseStorageMediaProvider implements MediaProvider {
  readonly id = "supabase_storage" as const;

  async resolveLessonVideo(input: {
    lessonId: string;
    videoMediaId?: string | null;
  }): Promise<ResolvedMediaPlayback> {
    if (!input.videoMediaId) {
      return { ok: false, error: "لا يوجد ملف فيديو مرفق في التخزين." };
    }

    const signed = await getAuthorizedLessonMediaUrl({
      lessonId: input.lessonId,
      mediaId: input.videoMediaId,
      purpose: "video",
    });

    if (!signed.ok) {
      return { ok: false, error: signed.error };
    }

    return {
      ok: true,
      mode: "storage_signed",
      url: signed.url,
      expiresInSeconds: signed.expiresInSeconds,
      canAutoRefresh: true,
    };
  }
}

export class ExternalVideoMediaProvider implements MediaProvider {
  readonly id = "external_embed" as const;

  async resolveLessonVideo(input: {
    lessonId: string;
    externalVideoUrl?: string | null;
  }): Promise<ResolvedMediaPlayback> {
    if (!input.externalVideoUrl) {
      return { ok: false, error: "لا يوجد رابط فيديو خارجي لهذا الدرس." };
    }
    const normalized = normalizeSafeExternalVideoEmbed(input.externalVideoUrl);
    if (!normalized.ok) {
      return { ok: false, error: normalized.error };
    }
    return {
      ok: true,
      mode: "external_embed",
      embedUrl: normalized.embedUrl,
      providerName: normalized.providerName,
      canAutoRefresh: false,
    };
  }
}

const storageProvider = new SupabaseStorageMediaProvider();
const externalProvider = new ExternalVideoMediaProvider();

export async function resolveLessonVideoPlayback(input: {
  lessonId: string;
  videoMediaId?: string | null;
  externalVideoUrl?: string | null;
}): Promise<ResolvedMediaPlayback | null> {
  if (input.videoMediaId) {
    return storageProvider.resolveLessonVideo({
      lessonId: input.lessonId,
      videoMediaId: input.videoMediaId,
    });
  }
  if (input.externalVideoUrl) {
    return externalProvider.resolveLessonVideo({
      lessonId: input.lessonId,
      externalVideoUrl: input.externalVideoUrl,
    });
  }
  return null;
}
