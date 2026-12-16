"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
} from "lucide-react";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import {
  findActiveSegmentRange,
  type AudioSegmentEntry,
  type MushafAyahRecord,
  type MushafReciterInfo,
} from "@/lib/quran/mushaf-helpers";

interface LoadedAyahTrack {
  ayahId: number;
  audioUrl: string;
  durationMs: number | null;
  segments: AudioSegmentEntry[];
}

export interface ActiveWordHighlight {
  ayahId: number;
  wordStartIdx: number;
  wordEndIdx: number;
}

interface MushafAudioBarProps {
  ayahs: MushafAyahRecord[];
  reciters: MushafReciterInfo[];
  initialReciterId?: string | null;
  selectedAyahId: number | null;
  numeralStyle: NumeralStyle;
  onActiveAyahChange: (ayahId: number | null) => void;
  onActiveWordChange: (highlight: ActiveWordHighlight | null) => void;
  onReciterChange?: (reciterId: string) => void;
  playTriggerRequest?: { ayahId: number; nonce: number } | null;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

export function MushafAudioBar({
  ayahs,
  reciters,
  initialReciterId,
  selectedAyahId,
  numeralStyle,
  onActiveAyahChange,
  onActiveWordChange,
  onReciterChange,
  playTriggerRequest,
}: MushafAudioBarProps) {
  const defaultReciter = useMemo(() => {
    if (initialReciterId && reciters.some((r) => r.id === initialReciterId)) {
      return initialReciterId;
    }
    return (
      reciters.find((r) => r.supportsWordSync)?.id ?? reciters[0]?.id ?? ""
    );
  }, [initialReciterId, reciters]);

  const [reciterId, setReciterId] = useState(defaultReciter);
  const [tracksMap, setTracksMap] = useState<Map<number, LoadedAyahTrack>>(
    () => new Map()
  );
  const [loadedKey, setLoadedKey] = useState<string>("");
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingAyahId, setPlayingAyahId] = useState<number | null>(null);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [repeatCount, setRepeatCount] = useState<number>(1); // 1, 3, 5, 0 (infinite)
  const [repeatFromAyahId, setRepeatFromAyahId] = useState<number>(
    ayahs[0]?.id ?? 1
  );
  const [repeatToAyahId, setRepeatToAyahId] = useState<number>(
    ayahs[ayahs.length - 1]?.id ?? 1
  );
  const [remainingRepeats, setRemainingRepeats] = useState<number>(1);
  const [progressRatio, setProgressRatio] = useState<number>(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const currentReciter = useMemo(
    () => reciters.find((r) => r.id === reciterId) ?? null,
    [reciters, reciterId]
  );

  // Keep range defaults updated cleanly on page changes without auto-fetching audio!
  useEffect(() => {
    const first = ayahs[0]?.id ?? 1;
    const last = ayahs[ayahs.length - 1]?.id ?? first;
    setRepeatFromAyahId(first);
    setRepeatToAyahId(last);
    setPlayingAyahId(null);
    setIsPlaying(false);
    setProgressRatio(0);
    onActiveAyahChange(null);
    onActiveWordChange(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
    }
  }, [ayahs, onActiveAyahChange, onActiveWordChange]);

  const ensureTracksLoaded = useCallback(
    async (targetReciterId: string): Promise<Map<number, LoadedAyahTrack>> => {
      const ayahIdsCsv = ayahs.map((a) => a.id).join(",");
      const key = `${targetReciterId}:${ayahIdsCsv}`;
      if (loadedKey === key && tracksMap.size > 0) {
        return tracksMap;
      }

      setIsLoadingAudio(true);
      setAudioError(null);
      try {
        const res = await fetch(
          `/api/mushaf/audio?reciterId=${encodeURIComponent(targetReciterId)}&ayahIds=${encodeURIComponent(ayahIdsCsv)}`
        );
        if (!res.ok) {
          throw new Error("تعذر تحميل روابط التلاوة حالياً.");
        }
        const json = (await res.json()) as {
          tracks?: LoadedAyahTrack[];
          error?: string;
        };
        const map = new Map<number, LoadedAyahTrack>();
        for (const t of json.tracks ?? []) {
          map.set(t.ayahId, t);
        }
        setTracksMap(map);
        setLoadedKey(key);
        return map;
      } catch (err) {
        setAudioError(
          err instanceof Error ? err.message : "تعذر تشغيل التلاوة الصوتية."
        );
        return new Map();
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [ayahs, loadedKey, tracksMap]
  );

  const playAyahAtId = useCallback(
    async (ayahId: number, explicitReciterId?: string) => {
      const targetReciter = explicitReciterId || reciterId;
      if (!targetReciter || ayahs.length === 0) return;

      const map = await ensureTracksLoaded(targetReciter);
      const track = map.get(ayahId);
      if (!track || !audioRef.current) {
        setAudioError("التلاوة غير متوفرة لهذه الآية عند القارئ المختار.");
        return;
      }

      const audio = audioRef.current;
      audio.src = track.audioUrl;
      audio.playbackRate = playbackSpeed;
      setPlayingAyahId(ayahId);
      onActiveAyahChange(ayahId);
      setAudioError(null);

      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
        setAudioError(
          "تعذر تشغيل التلاوة من الخادم الخارجي حالياً؛ قد يكون مزود الصوت غير متاح مؤقتاً. جرّب قارئاً آخر أو أعد المحاولة."
        );
      }
    },
    [
      ayahs.length,
      ensureTracksLoaded,
      onActiveAyahChange,
      playbackSpeed,
      reciterId,
    ]
  );

  // Trigger play when user clicks an ayah's play button on the page
  useEffect(() => {
    if (!playTriggerRequest) return;
    setRemainingRepeats(repeatCount === 0 ? 0 : repeatCount);
    void playAyahAtId(playTriggerRequest.ayahId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playTriggerRequest?.nonce]);

  // Apply playback rate dynamically
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  // Sync word highlighting at ~60fps ONLY while playing for word-sync reciters
  useEffect(() => {
    if (!isPlaying || playingAyahId === null) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    const track = tracksMap.get(playingAyahId);
    const audio = audioRef.current;
    if (!track || !audio) return;

    let cancelled = false;
    const tick = () => {
      if (cancelled || !audioRef.current) return;
      const ms = audioRef.current.currentTime * 1000;
      const dur = audioRef.current.duration;
      if (Number.isFinite(dur) && dur > 0) {
        setProgressRatio(Math.min(1, audioRef.current.currentTime / dur));
      }

      if (currentReciter?.supportsWordSync && track.segments.length > 0) {
        const range = findActiveSegmentRange(track.segments, ms);
        if (range) {
          onActiveWordChange({
            ayahId: playingAyahId,
            wordStartIdx: range.startIdx,
            wordEndIdx: range.endIdx,
          });
        } else {
          onActiveWordChange(null);
        }
      } else {
        onActiveWordChange(null);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [
    currentReciter?.supportsWordSync,
    isPlaying,
    onActiveWordChange,
    playingAyahId,
    tracksMap,
  ]);

  function handleStop() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setPlayingAyahId(null);
    setProgressRatio(0);
    onActiveAyahChange(null);
    onActiveWordChange(null);
  }

  function handleTogglePlayPause() {
    const audio = audioRef.current;
    if (isPlaying && audio) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    if (playingAyahId !== null && audio && audio.src) {
      audio.playbackRate = playbackSpeed;
      void audio.play().then(() => setIsPlaying(true));
      return;
    }

    const targetId =
      selectedAyahId && ayahs.some((a) => a.id === selectedAyahId)
        ? selectedAyahId
        : repeatFromAyahId;
    setRemainingRepeats(repeatCount === 0 ? 0 : repeatCount);
    void playAyahAtId(targetId);
  }

  function handlePrevAyah() {
    if (ayahs.length === 0) return;
    const idx = ayahs.findIndex((a) => a.id === playingAyahId);
    const targetIdx = idx > 0 ? idx - 1 : 0;
    void playAyahAtId(ayahs[targetIdx]!.id);
  }

  function handleNextAyah() {
    if (ayahs.length === 0) return;
    const idx = ayahs.findIndex((a) => a.id === playingAyahId);
    const targetIdx = idx >= 0 && idx + 1 < ayahs.length ? idx + 1 : 0;
    void playAyahAtId(ayahs[targetIdx]!.id);
  }

  function handleAudioEnded() {
    if (playingAyahId === null) {
      handleStop();
      return;
    }

    const startId = Math.min(repeatFromAyahId, repeatToAyahId);
    const endId = Math.max(repeatFromAyahId, repeatToAyahId);
    const rangeAyahs = ayahs.filter((a) => a.id >= startId && a.id <= endId);

    const currentInRangeIdx = rangeAyahs.findIndex(
      (a) => a.id === playingAyahId
    );
    if (currentInRangeIdx >= 0 && currentInRangeIdx + 1 < rangeAyahs.length) {
      void playAyahAtId(rangeAyahs[currentInRangeIdx + 1]!.id);
      return;
    }

    // Reached end of repeat range
    if (repeatCount === 0) {
      // Infinite loop within range
      const loopStart = rangeAyahs[0]?.id ?? playingAyahId;
      void playAyahAtId(loopStart);
      return;
    }

    if (remainingRepeats > 1 && rangeAyahs.length > 0) {
      setRemainingRepeats((n) => n - 1);
      void playAyahAtId(rangeAyahs[0]!.id);
      return;
    }

    // Normal sequential advance if playing single pass outside explicit tight loop, or stop at end of page
    const fullIdx = ayahs.findIndex((a) => a.id === playingAyahId);
    if (repeatCount === 1 && fullIdx >= 0 && fullIdx + 1 < ayahs.length) {
      void playAyahAtId(ayahs[fullIdx + 1]!.id);
      return;
    }

    handleStop();
  }

  const activeAyahLabel = useMemo(() => {
    const found = ayahs.find((a) => a.id === playingAyahId);
    return found
      ? `${found.surahNameAr} — آية ${formatDigits(found.ayahNumber, numeralStyle)}`
      : null;
  }, [ayahs, numeralStyle, playingAyahId]);

  return (
    <section
      dir="rtl"
      aria-label="مشغّل التلاوة الصوتية"
      onKeyDown={(e) => {
        if (
          e.key === " " &&
          (e.target as HTMLElement)?.tagName !== "SELECT" &&
          (e.target as HTMLElement)?.tagName !== "INPUT"
        ) {
          e.preventDefault();
          handleTogglePlayPause();
        }
      }}
      className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 shadow-sm"
    >
      {/* Hidden native audio element; lazy-loaded only on user click */}
      <audio
        ref={audioRef}
        preload="none"
        onEnded={handleAudioEnded}
        onError={() => {
          setIsPlaying(false);
          setIsLoadingAudio(false);
          setAudioError(
            "تعذر تحميل ملف التلاوة من خادم الصوت الخارجي حالياً؛ يُرجى المحاولة مجدداً أو اختيار قارئ آخر."
          );
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Reciter Picker + Word-sync status */}
        <div className="flex flex-wrap items-center gap-2">
          <Volume2
            className="h-4 w-4 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <label htmlFor="mushaf-reciter-select" className="sr-only">
            اختيار القارئ
          </label>
          <select
            id="mushaf-reciter-select"
            value={reciterId}
            onChange={(e) => {
              const nextId = e.target.value;
              setReciterId(nextId);
              setLoadedKey("");
              onReciterChange?.(nextId);
              if (playingAyahId !== null) {
                void playAyahAtId(playingAyahId, nextId);
              }
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
          >
            {reciters.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nameAr} ({r.styleAr})
              </option>
            ))}
          </select>

          {currentReciter && (
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-gold)]">
              {currentReciter.supportsWordSync
                ? "يدعم تظليل الكلمات"
                : "تظليل الآية كاملة"}
            </span>
          )}
        </div>

        {/* Transport Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrevAyah}
            aria-label="الآية السابقة"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2 text-[var(--text-primary)] hover:border-[var(--border-gold)]"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleTogglePlayPause}
            disabled={isLoadingAudio || ayahs.length === 0}
            aria-label={isPlaying ? "إيقاف مؤقت للتلاوة" : "تشغيل التلاوة"}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            {isPlaying ? (
              <>
                <Pause className="h-4 w-4" aria-hidden="true" />
                <span>إيقاف مؤقت</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>{isLoadingAudio ? "جارٍ التحميل..." : "استمع"}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleNextAyah}
            aria-label="الآية التالية"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2 text-[var(--text-primary)] hover:border-[var(--border-gold)]"
          >
            <SkipBack className="h-4 w-4" aria-hidden="true" />
          </button>

          {playingAyahId !== null && (
            <button
              type="button"
              onClick={handleStop}
              aria-label="إيقاف التلاوة"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2 text-[var(--text-muted)] hover:text-red-600"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Speed + Repeat Range Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label
            htmlFor="mushaf-speed-select"
            className="text-[var(--text-muted)]"
          >
            السرعة:
          </label>
          <select
            id="mushaf-speed-select"
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-xs"
          >
            {SPEED_OPTIONS.map((sp) => (
              <option key={sp} value={sp}>
                {sp}×
              </option>
            ))}
          </select>

          <Repeat
            className="ms-1 h-3.5 w-3.5 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <select
            aria-label="تكرار من آية"
            value={repeatFromAyahId}
            onChange={(e) => setRepeatFromAyahId(Number(e.target.value))}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-[11px]"
          >
            {ayahs.map((a) => (
              <option key={a.id} value={a.id}>
                من {a.verseKey}
              </option>
            ))}
          </select>
          <select
            aria-label="تكرار إلى آية"
            value={repeatToAyahId}
            onChange={(e) => setRepeatToAyahId(Number(e.target.value))}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-[11px]"
          >
            {ayahs.map((a) => (
              <option key={a.id} value={a.id}>
                إلى {a.verseKey}
              </option>
            ))}
          </select>
          <select
            aria-label="عدد مرات التكرار"
            value={repeatCount}
            onChange={(e) => {
              const count = Number(e.target.value);
              setRepeatCount(count);
              setRemainingRepeats(count);
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-[11px]"
          >
            <option value={1}>مرة واحدة</option>
            <option value={3}>تكرار ٣× </option>
            <option value={5}>تكرار ٥×</option>
            <option value={0}>تكرار مستمر</option>
          </select>
        </div>
      </div>

      {/* Progress / Status Row */}
      {(activeAyahLabel || audioError) && (
        <div className="mt-3 space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[var(--text-primary)]">
              {activeAyahLabel ?? ""}
            </span>
            {audioError && (
              <span className="text-red-600 dark:text-red-400">
                {audioError}
              </span>
            )}
          </div>
          {activeAyahLabel && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
              <div
                className="h-full bg-[var(--accent-gold)] transition-[width] duration-150"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
