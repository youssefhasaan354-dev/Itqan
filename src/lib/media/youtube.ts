const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

export interface NormalizedYouTubeVideo {
  videoId: string;
  canonicalWatchUrl: string;
  embedUrl: string;
}

/**
 * Validates and normalizes either a YouTube URL (youtube.com / youtu.be) or a
 * raw 11-character YouTube video ID. Rejects arbitrary hosts, scripts, and
 * non-HTTPS links.
 */
export function normalizeYouTubeSource(
  rawInput: string
): { ok: true; data: NormalizedYouTubeVideo } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: "رابط أو معرّف فيديو يوتيوب فارغ." };
  }

  let videoId = "";

  if (YOUTUBE_VIDEO_ID_RE.test(trimmed)) {
    videoId = trimmed;
  } else {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        ok: false,
        error:
          "صيغة رابط أو معرّف يوتيوب غير صالحة (مطلوب رابط youtube.com / youtu.be أو معرّف من ١١ حرفاً).",
      };
    }

    if (parsed.protocol !== "https:") {
      return {
        ok: false,
        error: "يجب أن يبدأ رابط يوتيوب بـ https:// فقط.",
      };
    }

    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
      return {
        ok: false,
        error: "يُسمح فقط بروابط youtube.com و youtu.be المعتمدة.",
      };
    }

    if (host === "youtu.be") {
      videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    } else {
      videoId = parsed.searchParams.get("v") ?? "";
      if (!videoId) {
        const pathMatch = parsed.pathname.match(
          /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/
        );
        if (pathMatch) {
          videoId = pathMatch[1] ?? "";
        }
      }
    }
  }

  if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) {
    return {
      ok: false,
      error: "تعذر استخراج معرّف فيديو YouTube صالح مكوّن من ١١ حرفاً.",
    };
  }

  return {
    ok: true,
    data: {
      videoId,
      canonicalWatchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&playsinline=1&enablejsapi=1`,
    },
  };
}
