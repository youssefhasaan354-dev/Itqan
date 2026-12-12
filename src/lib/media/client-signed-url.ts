"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface SignedUrlResponse {
  url: string;
  expiresInSeconds: number;
}

export async function fetchFreshLessonMediaUrl(
  lessonId: string,
  mediaId: string,
  fetcher: typeof fetch = fetch,
  options?: {
    purpose?: "video" | "audio" | "resource" | "quiz_audio";
    quizId?: string;
  }
): Promise<SignedUrlResponse> {
  const params = new URLSearchParams({ lessonId, mediaId });
  if (options?.purpose) params.set("purpose", options.purpose);
  if (options?.quizId) params.set("quizId", options.quizId);
  const res = await fetcher(`/api/media/lesson-url?${params.toString()}`, {
    cache: "no-store",
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `فشل تجديد رابط الوسيط (${res.status}).`);
  }

  return (await res.json()) as SignedUrlResponse;
}

/**
 * Fetches a media resource using a Signed URL and automatically renews the
 * Signed URL once if the Storage origin responds with HTTP 403 (expired link).
 */
export async function fetchMediaWithAutoRefresh(
  params: {
    lessonId: string;
    mediaId: string;
    currentUrl: string;
    onRefreshed?: (next: SignedUrlResponse) => void;
  },
  fetcher: typeof fetch = fetch
): Promise<Response> {
  const firstRes = await fetcher(params.currentUrl);
  if (firstRes.status !== 403) {
    return firstRes;
  }

  const renewed = await fetchFreshLessonMediaUrl(
    params.lessonId,
    params.mediaId,
    fetcher
  );
  params.onRefreshed?.(renewed);
  return fetcher(renewed.url);
}

/**
 * React hook for lesson audio/PDF/media playback with automatic 403 renewal.
 * Call `handlePlaybackError()` from `<audio onError>` or `<video onError>` to
 * probe the expired URL and transparently issue a fresh 2-hour Signed URL once.
 */
export function useSignedLessonMedia(
  lessonId: string,
  mediaId: string | null,
  initialUrl: string | null = null,
  options?: {
    purpose?: "video" | "audio" | "resource" | "quiz_audio";
    quizId?: string;
    initialExpiresInSeconds?: number;
  }
) {
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [expiresInSeconds, setExpiresInSeconds] = useState<number | null>(
    options?.initialExpiresInSeconds ?? null
  );
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const retriedOn403Ref = useRef(false);

  const purpose = options?.purpose;
  const quizId = options?.quizId;

  const loadUrl = useCallback(async () => {
    if (!mediaId) return null;
    setRefreshing(true);
    setError(null);
    try {
      const fresh = await fetchFreshLessonMediaUrl(lessonId, mediaId, fetch, {
        purpose,
        quizId,
      });
      setUrl(fresh.url);
      setExpiresInSeconds(fresh.expiresInSeconds);
      retriedOn403Ref.current = false;
      return fresh.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل الملف.");
      return null;
    } finally {
      setRefreshing(false);
    }
  }, [lessonId, mediaId, purpose, quizId]);

  useEffect(() => {
    if (!initialUrl && mediaId) {
      void loadUrl();
    }
  }, [initialUrl, loadUrl, mediaId]);

  // Proactive refresh before short-lived signed URL expires (refresh 60s before expiry)
  useEffect(() => {
    if (!mediaId || !url || !expiresInSeconds || expiresInSeconds <= 90) {
      return;
    }
    const refreshDelayMs = Math.max(30_000, (expiresInSeconds - 60) * 1000);
    const timer = setTimeout(() => {
      void loadUrl();
    }, refreshDelayMs);
    return () => clearTimeout(timer);
  }, [expiresInSeconds, loadUrl, mediaId, url]);

  const handlePlaybackError = useCallback(async () => {
    if (!mediaId || !url || retriedOn403Ref.current) return;
    retriedOn403Ref.current = true;
    try {
      const probe = await fetch(url, { method: "HEAD" });
      if (probe.status === 403 || !probe.ok) {
        await loadUrl();
      }
    } catch {
      await loadUrl();
    }
  }, [loadUrl, mediaId, url]);

  return {
    url,
    error,
    refreshing,
    refreshUrl: loadUrl,
    handlePlaybackError,
  };
}
