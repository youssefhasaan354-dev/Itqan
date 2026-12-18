"use client";

import { useEffect, useId, useRef } from "react";

interface YTPlayerInstance {
  getCurrentTime?: () => number;
  getDuration?: () => number;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  destroy?: () => void;
}

interface YTGlobal {
  Player: new (
    elementId: string,
    options: {
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: {
          data: number;
          target: YTPlayerInstance;
        }) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_READY_CALLBACKS: Array<() => void> = [];
let ytScriptRequested = false;

function onYouTubeApiReady(cb: () => void) {
  if (typeof window === "undefined") return;
  if (window.YT?.Player) {
    cb();
    return;
  }
  YT_READY_CALLBACKS.push(cb);
  if (!ytScriptRequested) {
    ytScriptRequested = true;
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      while (YT_READY_CALLBACKS.length > 0) {
        const fn = YT_READY_CALLBACKS.shift();
        fn?.();
      }
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    document.head.appendChild(script);
  }
}

export function YouTubeEmbedPlayer({
  embedUrl,
  titleAr,
  initialWatchedSeconds,
  initialCompleted,
  completionThresholdPct,
  isEnrolled,
  onSaveProgress,
}: {
  embedUrl: string;
  titleAr: string;
  initialWatchedSeconds: number;
  initialCompleted: boolean;
  completionThresholdPct: number;
  isEnrolled: boolean;
  onSaveProgress: (watchedSec: number, explicitCompleted?: boolean) => void;
}) {
  const reactId = useId();
  const iframeId = `yt-player-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const saveProgressRef = useRef(onSaveProgress);
  const autoCompletedRef = useRef(initialCompleted);
  const lastSavedTimeRef = useRef(initialWatchedSeconds);
  const resumeAppliedRef = useRef(false);

  useEffect(() => {
    saveProgressRef.current = onSaveProgress;
  }, [onSaveProgress]);

  useEffect(() => {
    autoCompletedRef.current = initialCompleted;
  }, [initialCompleted]);

  useEffect(() => {
    if (!isEnrolled) return;

    let cancelled = false;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let player: YTPlayerInstance | null = null;

    const clearPoll = () => {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const tick = (target: YTPlayerInstance) => {
      const cur = target.getCurrentTime?.() ?? 0;
      const dur = target.getDuration?.() ?? 0;
      if (!Number.isFinite(cur) || cur <= 0) return;

      const crossedThreshold =
        !autoCompletedRef.current &&
        Number.isFinite(dur) &&
        dur > 0 &&
        (cur / dur) * 100 >= completionThresholdPct;

      if (crossedThreshold) {
        autoCompletedRef.current = true;
        lastSavedTimeRef.current = cur;
        saveProgressRef.current(cur, true);
        return;
      }

      if (Math.abs(cur - lastSavedTimeRef.current) >= 12) {
        lastSavedTimeRef.current = cur;
        saveProgressRef.current(cur);
      }
    };

    onYouTubeApiReady(() => {
      if (cancelled || !window.YT?.Player) return;
      try {
        player = new window.YT.Player(iframeId, {
          events: {
            onReady: ({ target }) => {
              if (!resumeAppliedRef.current && initialWatchedSeconds > 2) {
                resumeAppliedRef.current = true;
                target.seekTo?.(initialWatchedSeconds, true);
              }
            },
            onStateChange: ({ data, target }) => {
              // 1 = PLAYING, 2 = PAUSED, 0 = ENDED
              if (data === 1) {
                clearPoll();
                pollInterval = setInterval(() => tick(target), 5000);
              } else if (data === 2) {
                clearPoll();
                const cur = target.getCurrentTime?.() ?? 0;
                if (Number.isFinite(cur) && cur > 0) {
                  lastSavedTimeRef.current = cur;
                  saveProgressRef.current(cur);
                }
              } else if (data === 0) {
                clearPoll();
                const dur =
                  target.getDuration?.() ?? target.getCurrentTime?.() ?? 0;
                if (!autoCompletedRef.current) {
                  autoCompletedRef.current = true;
                }
                saveProgressRef.current(dur, true);
              }
            },
          },
        });
      } catch {
        // Offline/blocked third-party script: iframe remains directly playable
      }
    });

    return () => {
      cancelled = true;
      clearPoll();
      try {
        player?.destroy?.();
      } catch {
        // Ignore teardown errors
      }
    };
  }, [
    completionThresholdPct,
    embedUrl,
    iframeId,
    initialWatchedSeconds,
    isEnrolled,
  ]);

  return (
    <iframe
      id={iframeId}
      src={embedUrl}
      title={titleAr}
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowFullScreen
      className="aspect-video w-full rounded-xl border-0 bg-black"
    />
  );
}
