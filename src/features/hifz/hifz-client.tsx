"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Mic,
  Play,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import type { NumeralStyle } from "@/config/site";
import { EmptyState } from "@/components/shared/empty-state";
import {
  deleteMyRecitationRecordingAction,
  markAssignmentReadyAction,
  setBirthYearAction,
  submitGuardianConsentAction,
  withdrawGuardianConsentAction,
} from "@/features/hifz/hifz-actions";
import {
  buildGuardianConsentText,
  buildGuardianConsentVersion,
  MAX_RECITATION_AUDIO_BYTES,
  MAX_RECITATION_DURATION_SECONDS,
  type RecordingEligibilityReason,
} from "@/lib/hifz/child-safety";
import {
  RECITATION_GRADE_META,
  type RecitationGrade,
} from "@/lib/hifz/spaced-review";
import { formatDigits } from "@/lib/numerals";

export interface HifzTimestampNote {
  id: string;
  type: "text" | "voice";
  timestampSec: number;
  ayahNumber: number | null;
  text: string;
  voiceMediaId: string | null;
  createdAt: string;
}

export interface HifzAssignmentItem {
  id: string;
  teacherName: string;
  assignmentType: "hifz" | "murajaah";
  fromSurah: number;
  fromSurahNameAr: string;
  fromAyah: number;
  toSurah: number;
  toSurahNameAr: string;
  toAyah: number;
  dueDate: string | null;
  nextReviewDate: string | null;
  status: "assigned" | "submitted" | "approved" | "needs_revision";
  teacherNotes: string;
  consecutiveExcellent: number;
  createdAt: string;
}

export interface HifzSubmissionItem {
  id: string;
  assignmentId: string | null;
  teacherName: string;
  surahNumber: number;
  surahNameAr: string;
  fromAyah: number;
  toAyah: number;
  hasAudio: boolean;
  audioDeletedAt: string | null;
  durationSeconds: number;
  sizeBytes: number;
  mimeType: string | null;
  studentNotes: string;
  teacherFeedback: string;
  teacherNotes: HifzTimestampNote[];
  grade: RecitationGrade | null;
  status: "pending" | "reviewed" | "approved" | "retry";
  reviewedAt: string | null;
  createdAt: string;
}

export interface HifzSurahMeta {
  number: number;
  nameAr: string;
  ayahCount: number;
  state: "approved" | "in_progress" | "unstarted";
}

export interface HifzJuzProgress {
  juz: number;
  totalSurahs: number;
  approvedSurahs: number;
  inProgressSurahs: number;
}

export interface GuardianConsentView {
  id: string;
  guardianName: string;
  guardianRelation: string;
  consentTextVersion: string;
  status: "pending" | "approved" | "rejected" | "withdrawn" | "superseded";
  adminNotes: string;
  recordedAt: string;
  approvedAt: string | null;
  withdrawnAt: string | null;
}

interface HifzClientProps {
  studentName: string;
  birthYear: number | null;
  latestConsent: GuardianConsentView | null;
  eligibility: {
    allowed: boolean;
    reason: RecordingEligibilityReason;
    isMinor: boolean | null;
  };
  recordingModuleEnabled: boolean;
  retentionDaysReviewed: number;
  retentionDaysUnreviewed: number;
  assignments: HifzAssignmentItem[];
  submissions: HifzSubmissionItem[];
  surahs: HifzSurahMeta[];
  juzProgress: HifzJuzProgress[];
  numeralStyle: NumeralStyle;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "audio/webm";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

function formatClock(seconds: number, style: NumeralStyle): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${formatDigits(String(mins).padStart(2, "0"), style)}:${formatDigits(String(rem).padStart(2, "0"), style)}`;
}

export function HifzClient({
  studentName,
  birthYear,
  latestConsent,
  eligibility,
  recordingModuleEnabled,
  retentionDaysReviewed,
  retentionDaysUnreviewed,
  assignments,
  submissions,
  surahs,
  juzProgress,
  numeralStyle,
}: HifzClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [birthYearInput, setBirthYearInput] = useState(
    birthYear ? String(birthYear) : ""
  );
  const [guardianName, setGuardianName] = useState("");
  const [guardianRelation, setGuardianRelation] = useState("الأب");
  const [guardianContact, setGuardianContact] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);

  // Audio recording state for a chosen assignment
  const [activeRecAssignmentId, setActiveRecAssignmentId] = useState<
    string | null
  >(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(
    null
  );
  const [studentNoteInput, setStudentNoteInput] = useState("");
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);

  // Submission signed playback state
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const audioPlayersRef = useRef<Record<string, HTMLAudioElement | null>>({});

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
    };
  }, [recordedPreviewUrl]);

  const activeConsentText = useMemo(
    () =>
      buildGuardianConsentText(retentionDaysReviewed, retentionDaysUnreviewed),
    [retentionDaysReviewed, retentionDaysUnreviewed]
  );
  const activeConsentVersion = useMemo(
    () =>
      buildGuardianConsentVersion(
        retentionDaysReviewed,
        retentionDaysUnreviewed
      ),
    [retentionDaysReviewed, retentionDaysUnreviewed]
  );

  const todayKey = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const dueReviewCount = useMemo(
    () =>
      assignments.filter(
        (a) => a.nextReviewDate && a.nextReviewDate <= todayKey
      ).length,
    [assignments, todayKey]
  );
  const approvedCount = useMemo(
    () => assignments.filter((a) => a.status === "approved").length,
    [assignments]
  );

  async function startRecording(assignmentId: string) {
    setFeedback(null);
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setFeedback({
        type: "error",
        text: "متصفحك لا يدعم التسجيل المباشر؛ يمكنك رفع ملف صوتي مسجّل (WebM أو M4A) بدلاً من ذلك.",
      });
      setActiveRecAssignmentId(assignmentId);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosenMime = pickSupportedRecorderMime();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      elapsedRef.current = 0;
      setRecordedSeconds(0);
      setRecordedBlob(null);
      if (recordedPreviewUrl) {
        URL.revokeObjectURL(recordedPreviewUrl);
        setRecordedPreviewUrl(null);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blobType = recorder.mimeType || chosenMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: blobType });
        setRecordedBlob(blob);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
        setIsRecording(false);
      };

      recorderRef.current = recorder;
      setActiveRecAssignmentId(assignmentId);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setRecordedSeconds(elapsedRef.current);
        if (elapsedRef.current >= MAX_RECITATION_DURATION_SECONDS) {
          recorder.stop();
        }
      }, 1000);
    } catch {
      setFeedback({
        type: "error",
        text: "تعذر الوصول إلى الميكروفون. تحقق من إذن المتصفح أو ارفع ملفاً صوتياً جاهزاً.",
      });
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  async function uploadRecordedAudio(
    assignmentId: string,
    blob: Blob,
    durationSec: number
  ) {
    setFeedback(null);
    if (blob.size > MAX_RECITATION_AUDIO_BYTES) {
      setFeedback({
        type: "error",
        text: "حجم التسجيل يتجاوز ١٠ ميجابايت؛ يُرجى تسجيل تلاوة أقصر.",
      });
      return;
    }

    setIsUploadingAudio(true);
    try {
      const formData = new FormData();
      const mime = blob.type || "audio/webm";
      const ext = mime.includes("mp4") || mime.includes("m4a") ? "m4a" : "webm";
      formData.append(
        "file",
        new File([blob], `recitation.${ext}`, { type: mime })
      );
      formData.append("assignmentId", assignmentId);
      formData.append("durationSeconds", String(Math.max(1, durationSec)));
      if (studentNoteInput.trim()) {
        formData.append("studentNotes", studentNoteInput.trim());
      }

      const res = await fetch("/api/hifz/recitation-upload", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as { error?: string; ok?: boolean };
      if (!res.ok || !json.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "تعذر رفع التلاوة الصوتية.",
        });
        return;
      }

      setRecordedBlob(null);
      if (recordedPreviewUrl) {
        URL.revokeObjectURL(recordedPreviewUrl);
        setRecordedPreviewUrl(null);
      }
      setActiveRecAssignmentId(null);
      setStudentNoteInput("");
      setFeedback({
        type: "success",
        text: "تم إرسال التلاوة بنجاح إلى معلمك للمراجعة البشرية.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ في الشبكة أثناء رفع التلاوة الصوتية.",
      });
    } finally {
      setIsUploadingAudio(false);
    }
  }

  async function loadSignedAudioUrl(
    submissionId: string,
    mediaId?: string
  ): Promise<string | null> {
    const key = mediaId ? `${submissionId}:${mediaId}` : submissionId;
    if (signedUrls[key]) return signedUrls[key];
    try {
      const url = mediaId
        ? `/api/hifz/recitation-url?submissionId=${encodeURIComponent(submissionId)}&mediaId=${encodeURIComponent(mediaId)}`
        : `/api/hifz/recitation-url?submissionId=${encodeURIComponent(submissionId)}`;
      const res = await fetch(url);
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setFeedback({
          type: "error",
          text: data.error ?? "تعذر تحميل التسجيل الصوتي.",
        });
        return null;
      }
      setSignedUrls((prev) => ({ ...prev, [key]: data.url! }));
      return data.url;
    } catch {
      setFeedback({
        type: "error",
        text: "تعذر الاتصال لجلب رابط التسجيل المؤقت.",
      });
      return null;
    }
  }

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 sm:p-8">
        <div>
          <p className="text-xs font-semibold text-[var(--accent-gold)]">
            بوابة الحفظ والمراجعة المتباعدة
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)]">
            أوراد الحفظ والتلاوة، {studentName}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
            تقييم جميع التلاوات يتم حصراً عبر معلم بشري مختص، ولا تستخدم المنصة
            أي تقييم آلي للتجويد.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/mushaf"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>فتح المصحف ووضع الحفظ</span>
          </Link>
          <Link
            href="/dashboard"
            className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
          >
            لوحة الطالب
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl border p-4 text-xs font-medium ${
            feedback.type === "error"
              ? "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <p className="text-xs text-[var(--text-muted)]">الأوراد المكلّف بها</p>
          <p className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {formatDigits(assignments.length, numeralStyle)}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <p className="text-xs text-[var(--text-muted)]">
            مراجعات مستحقة اليوم
          </p>
          <p className="font-display mt-1 text-2xl font-bold text-[var(--accent-gold)]">
            {formatDigits(dueReviewCount, numeralStyle)}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <p className="text-xs text-[var(--text-muted)]">الأوراد المعتمدة</p>
          <p className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {formatDigits(approvedCount, numeralStyle)}
          </p>
        </div>
      </div>

      {/* Child Safety, Birth Year, Guardian Consent & Retention Policy */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {eligibility.allowed ? (
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
            ) : (
              <ShieldAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
            )}
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                أهلية التسجيل الصوتي وحماية القاصرين
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                تُحفظ التسجيلات الصوتية في حاوية خاصة بالروابط المؤقتة فقط، وتُحذف
                تلقائياً بعد {formatDigits(retentionDaysReviewed, numeralStyle)}{" "}
                يوماً من المراجعة أو{" "}
                {formatDigits(retentionDaysUnreviewed, numeralStyle)} يوماً إذا
                لم تُراجع، كما يمكنك حذف تسجيلك في أي وقت مع بقاء التقييم
                والملاحظات المكتوبة.
              </p>
            </div>
          </div>

          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1 text-[11px] font-semibold">
            {!recordingModuleEnabled
              ? "وحدة التسجيل الصوتي مغلقة إدارياً"
              : eligibility.allowed
                ? "مصرّح بالتسجيل والرفع (حتى ٥ دقائق / ١٠ ميجابايت)"
                : "التسجيل الصوتي مقفل لهذا الحساب"}
          </span>
        </div>

        {eligibility.reason === "legal_review_disabled" && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            تسجيل ورفع التلاوات الصوتية معطّل افتراضياً حتى اعتماد المراجعة
            القانونية من إدارة المنصة.
          </p>
        )}

        {birthYear === null ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                setFeedback(null);
                const res = await setBirthYearAction({
                  birthYear: Number(birthYearInput),
                });
                if (!res.ok) {
                  setFeedback({ type: "error", text: res.error });
                  return;
                }
                setFeedback({ type: "success", text: res.message });
                router.refresh();
              });
            }}
            className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
          >
            <div>
              <label
                htmlFor="hifz-birth-year"
                className="mb-1 block text-xs font-medium text-[var(--text-primary)]"
              >
                سنة الميلاد (إلزامي للتحقق من العمر قبل التسجيل الصوتي)
              </label>
              <input
                id="hifz-birth-year"
                type="number"
                required
                min={1920}
                max={new Date().getUTCFullYear()}
                dir="ltr"
                value={birthYearInput}
                onChange={(e) => setBirthYearInput(e.target.value)}
                placeholder="مثال: 2005"
                className="w-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={isPending || !birthYearInput}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
            >
              حفظ سنة الميلاد
            </button>
          </form>
        ) : (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--text-secondary)]">
              سنة الميلاد المسجلة:{" "}
              <strong dir="ltr">{formatDigits(birthYear, numeralStyle)}</strong>{" "}
              (
              {eligibility.isMinor
                ? "قاصر احتياطياً (١٨ عاماً فأقل بسنة الميلاد)"
                : "بالغ ١٩+ سنة"}
              ).
            </p>

            {eligibility.reason === "guardian_consent_retention_extended" && (
              <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                تم تمديد مدة الاحتفاظ بالتسجيلات الصوتية؛ يلزم إعادة تقديم
                موافقة ولي الأمر على المدة الجديدة واعتمادها قبل التسجيل.
              </p>
            )}

            {eligibility.isMinor && (
              <div className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-4">
                {latestConsent && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1">
                      <p className="font-semibold text-[var(--text-primary)]">
                        حالة موافقة ولي الأمر:{" "}
                        {latestConsent.status === "approved"
                          ? eligibility.reason ===
                            "guardian_consent_retention_extended"
                            ? "موافقة سابقة (يلزم التجديد لتمديد مدة الاحتفاظ)"
                            : "معتمدة من الإدارة"
                          : latestConsent.status === "pending"
                            ? "بانتظار اعتماد الإدارة"
                            : latestConsent.status === "rejected"
                              ? "مرفوضة"
                              : latestConsent.status === "superseded"
                                ? "محدّثة بموافقة جديدة"
                                : "تم سحب الموافقة"}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        ولي الأمر: {latestConsent.guardianName} (
                        {latestConsent.guardianRelation}) • نسخة الإقرار:{" "}
                        {latestConsent.consentTextVersion}
                      </p>
                      {latestConsent.adminNotes && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          ملاحظة الإدارة: {latestConsent.adminNotes}
                        </p>
                      )}
                    </div>

                    {(latestConsent.status === "approved" ||
                      latestConsent.status === "pending") && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            setFeedback(null);
                            const res = await withdrawGuardianConsentAction();
                            if (!res.ok) {
                              setFeedback({ type: "error", text: res.error });
                              return;
                            }
                            setFeedback({ type: "success", text: res.message });
                            router.refresh();
                          })
                        }
                        className="rounded-xl border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-300"
                      >
                        سحب موافقة ولي الأمر وحذف جميع التسجيلات
                      </button>
                    )}
                  </div>
                )}

                {(!latestConsent ||
                  latestConsent.status === "rejected" ||
                  latestConsent.status === "withdrawn" ||
                  latestConsent.status === "superseded" ||
                  eligibility.reason ===
                    "guardian_consent_retention_extended") && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!consentChecked) {
                        setFeedback({
                          type: "error",
                          text: "يرجى تأكيد موافقة ولي الأمر على نص الإقرار.",
                        });
                        return;
                      }
                      startTransition(async () => {
                        setFeedback(null);
                        const res = await submitGuardianConsentAction({
                          guardianName,
                          guardianRelation,
                          guardianContact,
                        });
                        if (!res.ok) {
                          setFeedback({ type: "error", text: res.error });
                          return;
                        }
                        setFeedback({ type: "success", text: res.message });
                        router.refresh();
                      });
                    }}
                    className="space-y-3"
                  >
                    <p className="font-semibold text-[var(--text-primary)]">
                      نموذج موافقة ولي الأمر (للطلاب ١٨ عاماً فأقل)
                    </p>
                    <blockquote className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 leading-relaxed text-[var(--text-secondary)]">
                      {activeConsentText}
                      <span className="mt-1 block text-[10px] text-[var(--text-muted)]">
                        إصدار النص: {activeConsentVersion}
                      </span>
                    </blockquote>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        type="text"
                        required
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        placeholder="اسم ولي الأمر الكامل"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={guardianRelation}
                        onChange={(e) => setGuardianRelation(e.target.value)}
                        placeholder="صلة القرابة (الأب/الأم...)"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        required
                        dir="ltr"
                        value={guardianContact}
                        onChange={(e) => setGuardianContact(e.target.value)}
                        placeholder="هاتف أو بريد ولي الأمر"
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        checked={consentChecked}
                        onChange={(e) => setConsentChecked(e.target.checked)}
                      />
                      <span>
                        أقرّ أنا ولي الأمر بالموافقة أعلاه وإرسالها لاعتماد إدارة
                        المنصة.
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={isPending || !consentChecked}
                      className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                    >
                      إرسال موافقة ولي الأمر للمراجعة
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Assignments & Due Spaced Reviews */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          الأوراد المكلّف بها وجدول المراجعة المتباعدة
        </h2>

        {assignments.length === 0 ? (
          <EmptyState
            title="لا توجد أوراد حفظ أو مراجعة مسندة لك حالياً"
            description="عند تكليفك بورد من معلمك سيظهر هنا مع مواعيد المراجعة المتباعدة وإمكانية تسليم التلاوة."
          />
        ) : (
          <div className="space-y-4">
            {assignments.map((a) => {
              const isDue = a.nextReviewDate && a.nextReviewDate <= todayKey;
              const isThisRecActive = activeRecAssignmentId === a.id;

              return (
                <article
                  key={a.id}
                  className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]">
                          {a.assignmentType === "murajaah"
                            ? "مراجعة"
                            : "حفظ جديد"}
                        </span>
                        {isDue && (
                          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                            مستحق للمراجعة الآن
                          </span>
                        )}
                        {a.consecutiveExcellent > 0 && (
                          <span className="rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-success-text)]">
                            تقدير ممتاز متتابع ×
                            {formatDigits(a.consecutiveExcellent, numeralStyle)}
                          </span>
                        )}
                      </div>

                      <h3 className="font-display mt-2 text-base font-bold text-[var(--text-primary)]">
                        سورة {a.fromSurahNameAr} (آية{" "}
                        {formatDigits(a.fromAyah, numeralStyle)}) ← سورة{" "}
                        {a.toSurahNameAr} (آية{" "}
                        {formatDigits(a.toAyah, numeralStyle)})
                      </h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        المعلم: {a.teacherName}
                        {a.dueDate ? ` • الاستحقاق: ${a.dueDate}` : ""}
                        {a.nextReviewDate
                          ? ` • المراجعة القادمة: ${a.nextReviewDate}`
                          : ""}
                      </p>
                      {a.teacherNotes && (
                        <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                          توجيهات المعلم: {a.teacherNotes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/mushaf?ayah=${a.fromSurah}:${a.fromAyah}`}
                        className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:border-[var(--border-gold)]"
                      >
                        فتح في المصحف
                      </Link>
                      {a.status !== "submitted" && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            startTransition(async () => {
                              setFeedback(null);
                              const res = await markAssignmentReadyAction(a.id);
                              if (!res.ok) {
                                setFeedback({ type: "error", text: res.error });
                                return;
                              }
                              setFeedback({
                                type: "success",
                                text: res.message,
                              });
                              router.refresh();
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>جاهز للمراجعة</span>
                        </button>
                      )}
                      {recordingModuleEnabled && eligibility.allowed && (
                        <button
                          type="button"
                          disabled={isRecording && !isThisRecActive}
                          onClick={() => {
                            if (isThisRecActive) {
                              setActiveRecAssignmentId(null);
                            } else {
                              setActiveRecAssignmentId(a.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                        >
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>تسجيل تلاوة</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Recorder Panel */}
                  {isThisRecActive &&
                    recordingModuleEnabled &&
                    eligibility.allowed && (
                      <div className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            تسجيل التلاوة الصوتية (الحد الأقصى ٥ دقائق • ١٠
                            ميجابايت)
                          </span>
                          <span
                            dir="ltr"
                            className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--accent-gold)]"
                          >
                            {formatClock(recordedSeconds, numeralStyle)} /{" "}
                            {formatClock(
                              MAX_RECITATION_DURATION_SECONDS,
                              numeralStyle
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!isRecording ? (
                            <button
                              type="button"
                              onClick={() => void startRecording(a.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white"
                            >
                              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>بدء التسجيل</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={stopRecording}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
                            >
                              <Square
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>إيقاف التسجيل</span>
                            </button>
                          )}

                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium hover:border-[var(--border-gold)]">
                            <Upload
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>أو اختيار ملف صوتي (WebM / M4A)</span>
                            <input
                              type="file"
                              accept="audio/webm,audio/mp4,audio/x-m4a,audio/aac,audio/ogg"
                              className="hidden"
                              onChange={(ev) => {
                                const file = ev.target.files?.[0];
                                if (!file) return;
                                setRecordedBlob(file);
                                setRecordedPreviewUrl(
                                  URL.createObjectURL(file)
                                );
                                setRecordedSeconds(15);
                              }}
                            />
                          </label>
                        </div>

                        {recordedPreviewUrl && recordedBlob && (
                          <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                            <audio
                              controls
                              src={recordedPreviewUrl}
                              className="w-full"
                            />
                            <input
                              type="text"
                              value={studentNoteInput}
                              onChange={(e) =>
                                setStudentNoteInput(e.target.value)
                              }
                              placeholder="ملاحظة اختيارية للمعلم حول هذه التلاوة..."
                              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                            />
                            <button
                              type="button"
                              disabled={isUploadingAudio}
                              onClick={() =>
                                void uploadRecordedAudio(
                                  a.id,
                                  recordedBlob,
                                  Math.max(1, recordedSeconds)
                                )
                              }
                              className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                            >
                              {isUploadingAudio
                                ? "جارٍ الرفع والتحقق..."
                                : "إرسال التلاوة للمعلم"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recitation Submissions & Teacher Evaluations */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          تلاواتك المرسلة وتقييمات المعلم
        </h2>

        {submissions.length === 0 ? (
          <EmptyState
            title="لم ترسل تلاوات صوتية بعد"
            description="تظهر هنا جميع تسجيلاتك المرسلة وملاحظات المعلم المرتبطة بالوقت والآية."
          />
        ) : (
          <div className="space-y-4">
            {submissions.map((sub) => {
              const playerUrl = signedUrls[sub.id];
              const gradeMeta = sub.grade
                ? RECITATION_GRADE_META[sub.grade]
                : null;

              return (
                <article
                  key={sub.id}
                  className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                        سورة {sub.surahNameAr} (آية{" "}
                        {formatDigits(sub.fromAyah, numeralStyle)}–
                        {formatDigits(sub.toAyah, numeralStyle)})
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        المعلم: {sub.teacherName} • المدة:{" "}
                        {formatClock(sub.durationSeconds, numeralStyle)}
                        {sub.reviewedAt
                          ? ` • روجعت: ${new Date(sub.reviewedAt).toLocaleDateString("ar-EG")}`
                          : " • بانتظار المراجعة"}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {gradeMeta && (
                        <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-bold text-[var(--accent-gold)]">
                          التقدير: {gradeMeta.labelAr}
                        </span>
                      )}
                      {sub.hasAudio ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void loadSignedAudioUrl(sub.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>استماع للتسجيل</span>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                setFeedback(null);
                                const res =
                                  await deleteMyRecitationRecordingAction(
                                    sub.id
                                  );
                                if (!res.ok) {
                                  setFeedback({
                                    type: "error",
                                    text: res.error,
                                  });
                                  return;
                                }
                                setFeedback({
                                  type: "success",
                                  text: res.message,
                                });
                                router.refresh();
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-red-500/35 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-300"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>حذف التسجيل الصوتي</span>
                          </button>
                        </>
                      ) : (
                        <span className="rounded-full bg-[var(--bg-primary)] px-3 py-1 text-[11px] text-[var(--text-muted)]">
                          تم حذف الملف الصوتي (التقييم والملاحظات محفوظة)
                        </span>
                      )}
                    </div>
                  </div>

                  {playerUrl && (
                    <audio
                      ref={(el) => {
                        audioPlayersRef.current[sub.id] = el;
                      }}
                      controls
                      src={playerUrl}
                      className="w-full"
                    />
                  )}

                  {sub.teacherFeedback && (
                    <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <strong>ملاحظة المعلم العامة:</strong>{" "}
                      {sub.teacherFeedback}
                    </p>
                  )}

                  {sub.teacherNotes.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        ملاحظات مرتبطة بالوقت والآية:
                      </p>
                      <ul className="space-y-1.5">
                        {sub.teacherNotes.map((note) => {
                          const voiceKey = note.voiceMediaId
                            ? `${sub.id}:${note.voiceMediaId}`
                            : "";
                          const voiceUrl = voiceKey
                            ? signedUrls[voiceKey]
                            : undefined;

                          return (
                            <li
                              key={note.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const url =
                                      playerUrl ??
                                      (sub.hasAudio
                                        ? await loadSignedAudioUrl(sub.id)
                                        : null);
                                    if (!url) return;
                                    window.setTimeout(() => {
                                      const el =
                                        audioPlayersRef.current[sub.id];
                                      if (el) {
                                        el.currentTime = note.timestampSec;
                                        void el.play();
                                      }
                                    }, 120);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--accent-gold)]"
                                >
                                  <CalendarClock
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  <span dir="ltr">
                                    {formatClock(
                                      note.timestampSec,
                                      numeralStyle
                                    )}
                                  </span>
                                </button>
                                {note.ayahNumber && (
                                  <span className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 text-[11px]">
                                    آية{" "}
                                    {formatDigits(
                                      note.ayahNumber,
                                      numeralStyle
                                    )}
                                  </span>
                                )}
                                <span className="text-[var(--text-secondary)]">
                                  {note.text}
                                </span>
                              </div>

                              {note.type === "voice" && note.voiceMediaId && (
                                <div>
                                  {voiceUrl ? (
                                    <audio
                                      controls
                                      src={voiceUrl}
                                      className="h-8"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void loadSignedAudioUrl(
                                          sub.id,
                                          note.voiceMediaId ?? undefined
                                        )
                                      }
                                      className="rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-gold)]"
                                    >
                                      سماع توجيه المعلم الصوتي
                                    </button>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Progress Map by 30 Juz & 114 Surahs (strictly derived from verified DB surahs/ayahs) */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            خريطة الحفظ والمراجعة حسب الأجزاء والسور
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            مبنية مباشرة من الأوراد المعتمدة والموكلة لك وجدول سور المصحف الموثق
            (١١٤ سورة / ٣٠ جزءاً).
          </p>
        </div>

        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {juzProgress.map((jp) => {
            const stateClass =
              jp.approvedSurahs > 0
                ? "border-[var(--accent-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : jp.inProgressSurahs > 0
                  ? "border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-muted)]";

            return (
              <div
                key={`juz-${jp.juz}`}
                className={`rounded-xl border p-2 text-center text-[11px] font-semibold ${stateClass}`}
                title={`الجزء ${jp.juz}: ${jp.approvedSurahs} منجزة / ${jp.totalSurahs}`}
              >
                <div>ج {formatDigits(jp.juz, numeralStyle)}</div>
              </div>
            );
          })}
        </div>

        <details className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
          <summary className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]">
            عرض خريطة السور الكاملة (١١٤ سورة)
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {surahs.map((s) => (
              <div
                key={`surah-map-${s.number}`}
                className={`rounded-xl border px-2.5 py-2 text-[11px] ${
                  s.state === "approved"
                    ? "border-[var(--border-gold)] bg-[var(--status-success-bg)] font-semibold text-[var(--status-success-text)]"
                    : s.state === "in_progress"
                      ? "border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                }`}
              >
                {formatDigits(s.number, numeralStyle)}. {s.nameAr}
              </div>
            ))}
          </div>
        </details>
      </section>
    </section>
  );
}
