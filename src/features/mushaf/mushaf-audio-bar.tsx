"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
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
  startMs: number | null;
  endMs: number | null;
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
  onActiveReciterMetaChange?: (reciter: MushafReciterInfo | null) => void;
  onNavigateSurahDelta?: (delta: -1 | 1) => void;
  playTriggerRequest?: { ayahId: number; nonce: number } | null;
  repeatTriggerRequest?: { ayahId: number; nonce: number } | null;
  memorizationRangeRequest?: {
    fromAyahId: number;
    toAyahId: number;
    repeatCount: number;
    nonce: number;
  } | null;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
const SLEEP_TIMER_OPTIONS = [
  { minutes: 0, label: "بدون مؤقت" },
  { minutes: 10, label: "١٠ دقائق" },
  { minutes: 20, label: "٢٠ دقيقة" },
  { minutes: 30, label: "٣٠ دقيقة" },
  { minutes: 60, label: "٦٠ دقيقة" },
] as const;

export function MushafAudioBar({
  ayahs,
  reciters,
  initialReciterId,
  selectedAyahId,
  numeralStyle,
  onActiveAyahChange,
  onActiveWordChange,
  onReciterChange,
  onActiveReciterMetaChange,
  onNavigateSurahDelta,
  playTriggerRequest,
  repeatTriggerRequest,
  memorizationRangeRequest,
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
  const [missingSurahReciter, setMissingSurahReciter] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingAyahId, setPlayingAyahId] = useState<number | null>(null);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [repeatCount, setRepeatCount] = useState<number>(1);
  const [repeatFromAyahId, setRepeatFromAyahId] = useState<number>(
    ayahs[0]?.id ?? 1
  );
  const [repeatToAyahId, setRepeatToAyahId] = useState<number>(
    ayahs[ayahs.length - 1]?.id ?? 1
  );
  const [abPointA, setAbPointA] = useState<number | null>(null);
  const [abPointB, setAbPointB] = useState<number | null>(null);
  const [remainingRepeats, setRemainingRepeats] = useState<number>(1);
  const [progressRatio, setProgressRatio] = useState<number>(0);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!reciters.some((r) => r.id === reciterId)) {
      setReciterId(defaultReciter);
      setLoadedKey("");
    }
  }, [defaultReciter, reciterId, reciters]);

  const currentReciter = useMemo(
    () => reciters.find((r) => r.id === reciterId) ?? null,
    [reciters, reciterId]
  );

  useEffect(() => {
    onActiveReciterMetaChange?.(currentReciter);
  }, [currentReciter, onActiveReciterMetaChange]);

  useEffect(() => {
    if (!repeatTriggerRequest) return;
    setRepeatFromAyahId(repeatTriggerRequest.ayahId);
    setRepeatToAyahId(repeatTriggerRequest.ayahId);
    setRepeatCount(3);
    setRemainingRepeats(3);
  }, [repeatTriggerRequest]);

  useEffect(() => {
    if (sleepMinutes <= 0) {
      setSleepRemainingSec(0);
      return;
    }
    setSleepRemainingSec(sleepMinutes * 60);
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          audioRef.current?.pause();
          setIsPlaying(false);
          setSleepMinutes(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMinutes]);

  useEffect(() => {
    const first = ayahs[0]?.id ?? 1;
    const last = ayahs[ayahs.length - 1]?.id ?? first;
    setRepeatFromAyahId(first);
    setRepeatToAyahId(last);
    setAbPointA(null);
    setAbPointB(null);
    setMissingSurahReciter(false);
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
      const targetMeta = reciters.find((r) => r.id === targetReciterId);
      const ayahIdsCsv = ayahs.map((a) => a.id).join(",");
      const key = `${targetReciterId}:${targetMeta?.setId ?? "builtin"}:${ayahIdsCsv}`;
      if (loadedKey === key && tracksMap.size > 0) {
        return tracksMap;
      }

      setIsLoadingAudio(true);
      setAudioError(null);
      setMissingSurahReciter(false);
      try {
        const qs = new URLSearchParams({
          reciterId: targetReciterId,
          ayahIds: ayahIdsCsv,
        });
        if (targetMeta?.setId) {
          qs.set("setId", targetMeta.setId);
        }
        if (ayahs[0]?.surahNumber) {
          qs.set("surahNumber", String(ayahs[0].surahNumber));
        }
        const res = await fetch(`/api/mushaf/audio?${qs.toString()}`);
        if (!res.ok) {
          throw new Error("تعذر تحميل روابط التلاوة حالياً.");
        }
        const json = (await res.json()) as {
          tracks?: LoadedAyahTrack[];
          missingForSurah?: boolean;
          error?: string;
        };
        if (json.missingForSurah) {
          setMissingSurahReciter(true);
        }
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
    [ayahs, loadedKey, reciters, tracksMap]
  );

  const playAyahAtId = useCallback(
    async (ayahId: number, explicitReciterId?: string) => {
      const targetReciter = explicitReciterId || reciterId;
      if (!targetReciter || ayahs.length === 0) return;

      const map = await ensureTracksLoaded(targetReciter);
      const track = map.get(ayahId);
      if (!track || !audioRef.current) {
        setMissingSurahReciter(true);
        setAudioError(
          "التسجيل غير متوفر لهذه السورة/الآية عند القارئ المختار؛ اختر قارئاً آخر من القائمة."
        );
        return;
      }

      const audio = audioRef.current;
      const sameSurahFile =
        audio.src === track.audioUrl && track.startMs !== null;
      if (!sameSurahFile) {
        audio.src = track.audioUrl;
      }
      if (track.startMs !== null && Number.isFinite(track.startMs)) {
        audio.currentTime = track.startMs / 1000;
      }
      audio.playbackRate = playbackSpeed;
      setPlayingAyahId(ayahId);
      onActiveAyahChange(ayahId);
      setAudioError(null);

      // Preload next ayah track cleanly without auto-playing
      const idx = ayahs.findIndex((a) => a.id === ayahId);
      const nextAyah = idx >= 0 ? ayahs[idx + 1] : null;
      const nextTrack = nextAyah ? map.get(nextAyah.id) : null;
      if (nextTrack && nextTrack.audioUrl !== track.audioUrl) {
        if (!preloadAudioRef.current) {
          preloadAudioRef.current = new Audio();
        }
        preloadAudioRef.current.preload = "metadata";
        preloadAudioRef.current.src = nextTrack.audioUrl;
      }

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
    [ayahs, ensureTracksLoaded, onActiveAyahChange, playbackSpeed, reciterId]
  );

  const playAyahRef = useRef(playAyahAtId);
  useEffect(() => {
    playAyahRef.current = playAyahAtId;
  }, [playAyahAtId]);

  useEffect(() => {
    if (!playTriggerRequest) return;
    setRemainingRepeats(repeatCount === 0 ? 0 : repeatCount);
    void playAyahRef.current(playTriggerRequest.ayahId);
  }, [playTriggerRequest, repeatCount]);

  useEffect(() => {
    if (!memorizationRangeRequest) return;
    setRepeatFromAyahId(memorizationRangeRequest.fromAyahId);
    setRepeatToAyahId(memorizationRangeRequest.toAyahId);
    setRepeatCount(memorizationRangeRequest.repeatCount);
    setRemainingRepeats(
      memorizationRangeRequest.repeatCount === 0
        ? 0
        : memorizationRangeRequest.repeatCount
    );
    void playAyahRef.current(memorizationRangeRequest.fromAyahId);
  }, [memorizationRangeRequest]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  // Continuous Surah-file ayah progression + word segment sync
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

      // If playing surah-level audio with endMs timing cue, advance highlight automatically
      if (track.endMs !== null && ms >= track.endMs) {
        const idx = ayahs.findIndex((a) => a.id === playingAyahId);
        const startLoop =
          abPointA && abPointB ? Math.min(abPointA, abPointB) : null;
        const endLoop =
          abPointA && abPointB ? Math.max(abPointA, abPointB) : null;
        if (startLoop && endLoop && playingAyahId >= endLoop) {
          void playAyahAtId(startLoop);
          return;
        }
        const next = idx >= 0 ? ayahs[idx + 1] : null;
        if (next) {
          setPlayingAyahId(next.id);
          onActiveAyahChange(next.id);
        }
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
    abPointA,
    abPointB,
    ayahs,
    currentReciter?.supportsWordSync,
    isPlaying,
    onActiveAyahChange,
    onActiveWordChange,
    playAyahAtId,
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

  const handleTogglePlayPause = useCallback(() => {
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
        : (abPointA ?? repeatFromAyahId);
    setRemainingRepeats(repeatCount === 0 ? 0 : repeatCount);
    void playAyahAtId(targetId);
  }, [
    abPointA,
    ayahs,
    isPlaying,
    playAyahAtId,
    playbackSpeed,
    playingAyahId,
    repeatCount,
    repeatFromAyahId,
    selectedAyahId,
  ]);

  const handlePrevAyah = useCallback(() => {
    if (ayahs.length === 0) return;
    const idx = ayahs.findIndex((a) => a.id === playingAyahId);
    const targetIdx = idx > 0 ? idx - 1 : 0;
    void playAyahAtId(ayahs[targetIdx]!.id);
  }, [ayahs, playAyahAtId, playingAyahId]);

  const handleNextAyah = useCallback(() => {
    if (ayahs.length === 0) return;
    const idx = ayahs.findIndex((a) => a.id === playingAyahId);
    const targetIdx = idx >= 0 && idx + 1 < ayahs.length ? idx + 1 : 0;
    void playAyahAtId(ayahs[targetIdx]!.id);
  }, [ayahs, playAyahAtId, playingAyahId]);

  // Media Session API integration for lock-screen / hardware media keys
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const activeAyah = ayahs.find((a) => a.id === playingAyahId);
    if (!activeAyah || !currentReciter) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `سورة ${activeAyah.surahNameAr} — آية ${activeAyah.ayahNumber}`,
      artist: currentReciter.nameAr,
      album: "أثر القرآن — المصحف الشريف",
    });
    navigator.mediaSession.setActionHandler("play", handleTogglePlayPause);
    navigator.mediaSession.setActionHandler("pause", handleTogglePlayPause);
    navigator.mediaSession.setActionHandler("previoustrack", handlePrevAyah);
    navigator.mediaSession.setActionHandler("nexttrack", handleNextAyah);
    return () => {
      try {
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
        navigator.mediaSession.setActionHandler("previoustrack", null);
        navigator.mediaSession.setActionHandler("nexttrack", null);
      } catch {
        // Safe cleanup
      }
    };
  }, [
    ayahs,
    currentReciter,
    handleNextAyah,
    handlePrevAyah,
    handleTogglePlayPause,
    playingAyahId,
  ]);

  function handleAudioEnded() {
    if (playingAyahId === null) {
      handleStop();
      return;
    }

    // A-B repeat overrides range bounds cleanly when both endpoints are set
    const startId =
      abPointA && abPointB
        ? Math.min(abPointA, abPointB)
        : Math.min(repeatFromAyahId, repeatToAyahId);
    const endId =
      abPointA && abPointB
        ? Math.max(abPointA, abPointB)
        : Math.max(repeatFromAyahId, repeatToAyahId);

    const rangeAyahs = ayahs.filter((a) => a.id >= startId && a.id <= endId);
    const currentInRangeIdx = rangeAyahs.findIndex(
      (a) => a.id === playingAyahId
    );
    if (currentInRangeIdx >= 0 && currentInRangeIdx + 1 < rangeAyahs.length) {
      void playAyahAtId(rangeAyahs[currentInRangeIdx + 1]!.id);
      return;
    }

    if ((abPointA && abPointB) || repeatCount === 0) {
      const loopStart = rangeAyahs[0]?.id ?? playingAyahId;
      void playAyahAtId(loopStart);
      return;
    }

    if (remainingRepeats > 1 && rangeAyahs.length > 0) {
      setRemainingRepeats((n) => n - 1);
      void playAyahAtId(rangeAyahs[0]!.id);
      return;
    }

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

  if (reciters.length === 0) {
    return (
      <section
        dir="rtl"
        aria-label="مشغّل التلاوة الصوتية"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-muted)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2
              className="h-4 w-4 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>
              لا تتوفر مجموعات تلاوة صوتية منشورة لهذه الرواية بعد. سيتم إتاحة
              القراء فور رفع تسجيلاتهم ومراجعة حقوق النشر من لوحة الإدارة.
            </span>
          </div>
          {onNavigateSurahDelta && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onNavigateSurahDelta(-1)}
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px]"
              >
                السورة السابقة
              </button>
              <button
                type="button"
                onClick={() => onNavigateSurahDelta(1)}
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px]"
              >
                السورة التالية
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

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
        {/* Reciter Picker + Coverage + Word-sync status */}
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
              setMissingSurahReciter(false);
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
                {typeof r.coveredSurahsCount === "number"
                  ? ` — تغطية ${formatDigits(r.coveredSurahsCount, numeralStyle)}/١١٤`
                  : ""}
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

        {/* Transport Controls + Prev/Next Surah */}
        <div className="flex flex-wrap items-center gap-1.5">
          {onNavigateSurahDelta && (
            <button
              type="button"
              onClick={() => onNavigateSurahDelta(-1)}
              aria-label="السورة السابقة"
              className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1.5 text-[11px]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>السورة السابقة</span>
            </button>
          )}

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

          {onNavigateSurahDelta && (
            <button
              type="button"
              onClick={() => onNavigateSurahDelta(1)}
              aria-label="السورة التالية"
              className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1.5 text-[11px]"
            >
              <span>السورة التالية</span>
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Speed + A-B Repeat & Range Controls */}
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

          <button
            type="button"
            onClick={() => {
              const target =
                selectedAyahId ?? playingAyahId ?? ayahs[0]?.id ?? null;
              if (target !== null) setAbPointA(target);
            }}
            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
              abPointA
                ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-primary)]"
            }`}
          >
            A
          </button>
          <button
            type="button"
            onClick={() => {
              const target =
                selectedAyahId ??
                playingAyahId ??
                ayahs[ayahs.length - 1]?.id ??
                null;
              if (target !== null) setAbPointB(target);
            }}
            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
              abPointB
                ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-primary)]"
            }`}
          >
            B
          </button>
          {(abPointA || abPointB) && (
            <button
              type="button"
              onClick={() => {
                setAbPointA(null);
                setAbPointB(null);
              }}
              className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px]"
            >
              إلغاء A-B
            </button>
          )}

          {/* Sleep Timer */}
          <label
            htmlFor="mushaf-sleep-timer"
            className="ms-1 flex items-center gap-1 text-[11px] text-[var(--text-muted)]"
          >
            <Clock
              className="h-3.5 w-3.5 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span className="sr-only">مؤقت النوم</span>
          </label>
          <select
            id="mushaf-sleep-timer"
            aria-label="مؤقت النوم"
            value={sleepMinutes}
            onChange={(e) => setSleepMinutes(Number(e.target.value))}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1 text-[11px]"
          >
            {SLEEP_TIMER_OPTIONS.map((opt) => (
              <option key={opt.minutes} value={opt.minutes}>
                {opt.label}
              </option>
            ))}
          </select>
          {sleepRemainingSec > 0 && (
            <span className="rounded-full bg-[var(--bg-secondary)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]">
              {Math.floor(sleepRemainingSec / 60)}:
              {String(sleepRemainingSec % 60).padStart(2, "0")}
            </span>
          )}
        </div>
      </div>

      {/* Missing Surah Reciter Suggestion */}
      {missingSurahReciter && reciters.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
          <span>هذه السورة غير مكتملة عند القارئ المختار. جرّب قارئاً آخر:</span>
          {reciters
            .filter((r) => r.id !== reciterId)
            .slice(0, 3)
            .map((alt) => (
              <button
                key={alt.id}
                type="button"
                onClick={() => {
                  setReciterId(alt.id);
                  setLoadedKey("");
                  setMissingSurahReciter(false);
                  onReciterChange?.(alt.id);
                }}
                className="rounded-lg border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold"
              >
                {alt.nameAr}
              </button>
            ))}
        </div>
      )}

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

      {/* Sticky Floating Mini Player (active when a track is loaded or playing) */}
      {playingAyahId !== null && (
        <div
          role="region"
          aria-label="المشغّل المصغّر المثبت"
          className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)]/95 px-4 py-2.5 shadow-xl backdrop-blur-md sm:inset-x-auto sm:end-6 sm:w-96"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-[var(--text-primary)]">
              {activeAyahLabel}
            </p>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              {currentReciter?.nameAr}
              {sleepRemainingSec > 0
                ? ` · مؤقت ${Math.ceil(sleepRemainingSec / 60)} د`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlayPause}
              aria-label={isPlaying ? "إيقاف مؤقت" : "استئناف التلاوة"}
              className="rounded-xl bg-[var(--accent-primary)] p-2 text-[var(--accent-primary-fg)]"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleStop}
              aria-label="إغلاق المشغّل المصغّر"
              className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-muted)] hover:text-red-600"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
