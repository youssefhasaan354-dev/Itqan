"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { BookOpenCheck, CalendarClock, Mic, Play, Square } from "lucide-react";
import { AdminAyahPicker } from "@/components/admin/admin-ayah-picker";
import { EmptyState } from "@/components/shared/empty-state";
import {
  addTimestampTextNoteAction,
  createHifzAssignmentAction,
  reviewRecitationAction,
  updateHifzNextReviewAction,
} from "@/features/hifz/hifz-actions";
import type {
  HifzAssignmentItem,
  HifzSubmissionItem,
} from "@/features/hifz/hifz-client";
import {
  computeSpacedReviewSchedule,
  RECITATION_GRADE_META,
  type RecitationGrade,
} from "@/lib/hifz/spaced-review";
import { formatDigits } from "@/lib/numerals";
import type { AyahReference } from "@/lib/quran/refs";

export interface TeacherStudentOption {
  id: string;
  fullName: string;
}

export interface TeacherPendingRecitationItem extends HifzSubmissionItem {
  studentId: string;
  studentName: string;
  consecutiveExcellent: number;
}

export interface TeacherAssignmentRow extends HifzAssignmentItem {
  studentId: string;
  studentName: string;
}

interface TeacherHifzSectionProps {
  students: TeacherStudentOption[];
  assignments: TeacherAssignmentRow[];
  submissions: TeacherPendingRecitationItem[];
}

export function TeacherHifzSection({
  students,
  assignments,
  submissions,
}: TeacherHifzSectionProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Create Assignment State
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [assignmentType, setAssignmentType] = useState<"hifz" | "murajaah">(
    "hifz"
  );
  const [pickedRefs, setPickedRefs] = useState<AyahReference[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [nextReviewDate, setNextReviewDate] = useState("");
  const [teacherNotes, setTeacherNotes] = useState("");

  // Review Queue State per submission
  const [gradesBySub, setGradesBySub] = useState<
    Record<string, RecitationGrade>
  >({});
  const [feedbackBySub, setFeedbackBySub] = useState<Record<string, string>>(
    {}
  );
  const [overrideDateBySub, setOverrideDateBySub] = useState<
    Record<string, string>
  >({});
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});

  // Timestamped & Ayah-attached Note state
  const [noteSecBySub, setNoteSecBySub] = useState<Record<string, string>>({});
  const [noteAyahBySub, setNoteAyahBySub] = useState<Record<string, string>>(
    {}
  );
  const [noteTextBySub, setNoteTextBySub] = useState<Record<string, string>>(
    {}
  );

  // Teacher voice note recording state
  const [voiceRecordingSubId, setVoiceRecordingSubId] = useState<string | null>(
    null
  );
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);

  // Spaced review manual override on assignments
  const [assignDateEdits, setAssignDateEdits] = useState<
    Record<string, string>
  >({});

  // Sort pending waiting submissions oldest first (FIFO queue)
  const pendingQueue = useMemo(
    () =>
      submissions
        .filter((s) => s.status === "pending")
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        ),
    [submissions]
  );

  const reviewedHistory = useMemo(
    () => submissions.filter((s) => s.status !== "pending").slice(0, 12),
    [submissions]
  );

  async function loadSubmissionAudio(submissionId: string) {
    if (signedUrls[submissionId]) return;
    try {
      const res = await fetch(
        `/api/hifz/recitation-url?submissionId=${encodeURIComponent(submissionId)}`
      );
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setFeedback({
          type: "error",
          text: data.error ?? "تعذر فتح ملف التلاوة الصوتي.",
        });
        return;
      }
      setSignedUrls((prev) => ({ ...prev, [submissionId]: data.url! }));
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء تحميل الرابط المؤقت للتسجيل.",
      });
    }
  }

  async function startTeacherVoiceNote(submissionId: string) {
    setFeedback(null);
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setFeedback({
        type: "error",
        text: "متصفحك لا يدعم تسجيل الملاحظات الصوتية المباشرة.",
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      voiceChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setVoiceRecordingSubId(null);
        const blob = new Blob(voiceChunksRef.current, { type: mime });
        const ext = mime.includes("mp4") ? "m4a" : "webm";
        const formData = new FormData();
        formData.append(
          "file",
          new File([blob], `teacher-note.${ext}`, { type: mime })
        );
        formData.append("submissionId", submissionId);
        const secVal = Number(
          noteSecBySub[submissionId] ??
            Math.floor(audioRefs.current[submissionId]?.currentTime ?? 0)
        );
        formData.append("timestampSec", String(Math.max(0, secVal)));
        if (noteAyahBySub[submissionId]) {
          formData.append("ayahNumber", noteAyahBySub[submissionId]);
        }
        if (noteTextBySub[submissionId]?.trim()) {
          formData.append("text", noteTextBySub[submissionId].trim());
        }

        const res = await fetch("/api/hifz/teacher-voice-note", {
          method: "POST",
          body: formData,
        });
        const json = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) {
          setFeedback({
            type: "error",
            text: json.error ?? "تعذر حفظ الملاحظة الصوتية.",
          });
          return;
        }
        setFeedback({
          type: "success",
          text: "تم إرفاق الملاحظة الصوتية المرتبطة بالوقت والآية بنجاح.",
        });
        router.refresh();
      };
      voiceRecorderRef.current = rec;
      setVoiceRecordingSubId(submissionId);
      rec.start(250);
    } catch {
      setFeedback({
        type: "error",
        text: "تعذر الوصول إلى الميكروفون لتسجيل الملاحظة الصوتية.",
      });
    }
  }

  function stopTeacherVoiceNote() {
    if (
      voiceRecorderRef.current &&
      voiceRecorderRef.current.state !== "inactive"
    ) {
      voiceRecorderRef.current.stop();
    }
  }

  return (
    <div
      id="recitations"
      className="space-y-8 border-t border-[var(--border-subtle)] pt-8"
    >
      <div>
        <h2 className="font-display flex items-center gap-2 text-xl font-bold text-[var(--text-primary)]">
          <BookOpenCheck
            className="h-5 w-5 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span>متابعة الحفظ وتصحيح التلاوات (تقييم بشري فقط)</span>
        </h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          عيّن أوراد الحفظ والمراجعة عبر منتقي الآيات الموثّق، وصحّح تلاوات طلابك
          بتوجيهات مكتوبة أو صوتية مرتبطة بالوقت والآية مع جدولة المراجعة
          المتباعدة.
        </p>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl border p-3.5 text-xs font-medium ${
            feedback.type === "error"
              ? "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Assign New Hifz / Murajaah Portion */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <h3 className="font-display text-base font-bold text-[var(--accent-gold)]">
          تكليف طالب بورد حفظ أو مراجعة جديد
        </h3>

        {students.length === 0 ? (
          <EmptyState
            title="لا يوجد طلاب متاحون للتكليف حالياً"
            description="يظهر هنا طلابك المسجلون في دوراتك فور التحاقهم."
          />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const ref = pickedRefs[0];
              if (!ref) {
                setFeedback({
                  type: "error",
                  text: "يرجى اختيار السورة ونطاق الآيات من منتقي الآيات الموثّق.",
                });
                return;
              }
              startTransition(async () => {
                setFeedback(null);
                const res = await createHifzAssignmentAction({
                  studentId,
                  assignmentType,
                  fromSurah: ref.surah,
                  fromAyah: ref.from_ayah,
                  toSurah: ref.surah,
                  toAyah: ref.to_ayah,
                  dueDate: dueDate || null,
                  nextReviewDate: nextReviewDate || null,
                  teacherNotes,
                });
                if (!res.ok) {
                  setFeedback({ type: "error", text: res.error });
                  return;
                }
                setPickedRefs([]);
                setTeacherNotes("");
                setFeedback({ type: "success", text: res.message });
                router.refresh();
              });
            }}
            className="space-y-4 text-xs"
          >
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label
                  htmlFor="hifz-assign-student"
                  className="mb-1 block font-medium"
                >
                  الطالب
                </label>
                <select
                  id="hifz-assign-student"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="hifz-assign-type"
                  className="mb-1 block font-medium"
                >
                  نوع التكليف
                </label>
                <select
                  id="hifz-assign-type"
                  value={assignmentType}
                  onChange={(e) =>
                    setAssignmentType(e.target.value as "hifz" | "murajaah")
                  }
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  <option value="hifz">حفظ جديد</option>
                  <option value="murajaah">مراجعة</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="hifz-assign-due-date"
                  className="mb-1 block font-medium"
                >
                  تاريخ الاستحقاق
                </label>
                <input
                  id="hifz-assign-due-date"
                  type="date"
                  dir="ltr"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                />
              </div>
              <div>
                <label
                  htmlFor="hifz-assign-next-review"
                  className="mb-1 block font-medium"
                >
                  موعد المراجعة المجدول (اختياري)
                </label>
                <input
                  id="hifz-assign-next-review"
                  type="date"
                  dir="ltr"
                  value={nextReviewDate}
                  onChange={(e) => setNextReviewDate(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                />
              </div>
            </div>

            <div className="space-y-2">
              <AdminAyahPicker
                mode="single"
                selectedRefs={pickedRefs}
                onChange={setPickedRefs}
                buttonLabel="اختيار نطاق الآيات من المصحف الموثّق"
              />
            </div>

            <div>
              <label
                htmlFor="hifz-assign-notes"
                className="mb-1 block font-medium"
              >
                توجيهات المعلم للورد
              </label>
              <input
                id="hifz-assign-notes"
                type="text"
                value={teacherNotes}
                onChange={(e) => setTeacherNotes(e.target.value)}
                placeholder="مثال: ركّز على أحكام الغنة ومخارج الحروف عند التسميع..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
            >
              إسناد الورد للطالب
            </button>
          </form>
        )}
      </section>

      {/* Pending Review Queue (Oldest Waiting First) */}
      <section className="space-y-4">
        <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
          طابور التلاوات بانتظار التصحيح — الأقدم انتظاراً أولاً (
          {formatDigits(pendingQueue.length)})
        </h3>

        {pendingQueue.length === 0 ? (
          <EmptyState
            title="لا توجد تلاوات منتظرة للتصحيح حالياً"
            description="عند إرسال الطلاب تلاواتهم الصوتية ستظهر هنا مرتبة حسب الأقدم انتظاراً."
          />
        ) : (
          <div className="space-y-4">
            {pendingQueue.map((sub) => {
              const selectedGrade = gradesBySub[sub.id] ?? "excellent";
              const computed = computeSpacedReviewSchedule({
                grade: selectedGrade,
                previousConsecutiveExcellent: sub.consecutiveExcellent,
                overrideNextReviewDate: overrideDateBySub[sub.id] || null,
              });
              const audioUrl = signedUrls[sub.id];

              return (
                <article
                  key={sub.id}
                  className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-base font-bold text-[var(--text-primary)]">
                        {sub.studentName} — سورة {sub.surahNameAr} (آية{" "}
                        {formatDigits(sub.fromAyah)}–{formatDigits(sub.toAyah)})
                      </h4>
                      <p className="text-xs text-[var(--text-muted)]">
                        أُرسلت: {new Date(sub.createdAt).toLocaleString("ar-EG")}{" "}
                        • بانتظار المراجعة منذ{" "}
                        {(() => {
                          const mins = Math.max(
                            0,
                            Math.floor(
                              (Date.now() - new Date(sub.createdAt).getTime()) /
                                60000
                            )
                          );
                          if (mins < 60) {
                            return `${formatDigits(Math.max(1, mins))} دقيقة`;
                          }
                          const hrs = Math.floor(mins / 60);
                          if (hrs < 24) return `${formatDigits(hrs)} ساعة`;
                          const days = Math.floor(hrs / 24);
                          return `${formatDigits(days)} يوم`;
                        })()}{" "}
                        • المدة: {formatDigits(sub.durationSeconds)} ثانية
                      </p>
                      {sub.studentNotes && (
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          ملاحظة الطالب: {sub.studentNotes}
                        </p>
                      )}
                    </div>

                    {sub.hasAudio && (
                      <button
                        type="button"
                        onClick={() => void loadSubmissionAudio(sub.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-gold)]"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>تشغيل التلاوة</span>
                      </button>
                    )}
                  </div>

                  {audioUrl && (
                    <audio
                      ref={(el) => {
                        audioRefs.current[sub.id] = el;
                      }}
                      controls
                      src={audioUrl}
                      className="w-full"
                    />
                  )}

                  {/* Timestamped & Ayah-attached Written or Voice Note */}
                  <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      إضافة ملاحظة مرتبطة بالثانية والآية:
                    </p>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <input
                        type="number"
                        min={0}
                        max={300}
                        dir="ltr"
                        aria-label="الزمن بالثواني للملاحظة"
                        value={noteSecBySub[sub.id] ?? ""}
                        onChange={(e) =>
                          setNoteSecBySub((p) => ({
                            ...p,
                            [sub.id]: e.target.value,
                          }))
                        }
                        placeholder="الثانية (مثال: 12)"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                      />
                      <input
                        type="number"
                        min={sub.fromAyah}
                        max={sub.toAyah}
                        dir="ltr"
                        aria-label="رقم الآية المرتبطة بالملاحظة"
                        value={noteAyahBySub[sub.id] ?? ""}
                        onChange={(e) =>
                          setNoteAyahBySub((p) => ({
                            ...p,
                            [sub.id]: e.target.value,
                          }))
                        }
                        placeholder={`رقم الآية (${sub.fromAyah}-${sub.toAyah})`}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                      />
                      <input
                        type="text"
                        aria-label="نص الملاحظة الزمنية"
                        value={noteTextBySub[sub.id] ?? ""}
                        onChange={(e) =>
                          setNoteTextBySub((p) => ({
                            ...p,
                            [sub.id]: e.target.value,
                          }))
                        }
                        placeholder="نص الملاحظة عند هذا الموضع..."
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 sm:col-span-2"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const cur = Math.floor(
                            audioRefs.current[sub.id]?.currentTime ?? 0
                          );
                          setNoteSecBySub((p) => ({
                            ...p,
                            [sub.id]: String(cur),
                          }));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1"
                      >
                        <CalendarClock className="h-3 w-3" aria-hidden="true" />
                        <span>التقاط الزمن الحالي</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          isPending || !(noteTextBySub[sub.id] ?? "").trim()
                        }
                        onClick={() =>
                          startTransition(async () => {
                            const res = await addTimestampTextNoteAction({
                              submissionId: sub.id,
                              timestampSec: Number(noteSecBySub[sub.id] ?? 0),
                              ayahNumber: noteAyahBySub[sub.id]
                                ? Number(noteAyahBySub[sub.id])
                                : null,
                              text: noteTextBySub[sub.id] ?? "",
                            });
                            if (!res.ok) {
                              setFeedback({ type: "error", text: res.error });
                              return;
                            }
                            setNoteTextBySub((p) => ({ ...p, [sub.id]: "" }));
                            setFeedback({ type: "success", text: res.message });
                            router.refresh();
                          })
                        }
                        className="rounded-lg border border-[var(--border-gold)] px-3 py-1 font-semibold text-[var(--accent-gold)]"
                      >
                        إضافة ملاحظة نصية
                      </button>

                      {voiceRecordingSubId === sub.id ? (
                        <button
                          type="button"
                          onClick={stopTeacherVoiceNote}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1 font-semibold text-white"
                        >
                          <Square className="h-3 w-3" aria-hidden="true" />
                          <span>إيقاف وحفظ التوجيه الصوتي</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={voiceRecordingSubId !== null}
                          onClick={() => void startTeacherVoiceNote(sub.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1"
                        >
                          <Mic className="h-3 w-3" aria-hidden="true" />
                          <span>تسجيل توجيه صوتي</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Grade & Spaced Review Form */}
                  <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`sub-grade-${sub.id}`}
                          className="mb-1 block font-medium"
                        >
                          التقدير (يحسب جدول المراجعة المتباعدة تلقائياً)
                        </label>
                        <select
                          id={`sub-grade-${sub.id}`}
                          value={selectedGrade}
                          onChange={(e) =>
                            setGradesBySub((p) => ({
                              ...p,
                              [sub.id]: e.target.value as RecitationGrade,
                            }))
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                        >
                          <option value="excellent">
                            ممتاز (٧ أيام — وتتصاعد لـ ١٤ ثم ٣٠ يوماً)
                          </option>
                          <option value="very_good">جيد جداً (٣ أيام)</option>
                          <option value="needs_review">
                            يحتاج مراجعة (١ يوم)
                          </option>
                          <option value="repeat">إعادة (نفس اليوم)</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`sub-next-date-${sub.id}`}
                          className="mb-1 block font-medium"
                        >
                          تخصيص تاريخ المراجعة القادمة (اختياري — المحسوب:{" "}
                          <span dir="ltr">{computed.nextReviewDate}</span>)
                        </label>
                        <input
                          id={`sub-next-date-${sub.id}`}
                          type="date"
                          dir="ltr"
                          value={overrideDateBySub[sub.id] ?? ""}
                          onChange={(e) =>
                            setOverrideDateBySub((p) => ({
                              ...p,
                              [sub.id]: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                        />
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      aria-label="الملاحظات التربوية وتوجيهات الأداء"
                      value={feedbackBySub[sub.id] ?? ""}
                      onChange={(e) =>
                        setFeedbackBySub((p) => ({
                          ...p,
                          [sub.id]: e.target.value,
                        }))
                      }
                      placeholder="الملاحظات التربوية وتوجيهات الأداء..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5"
                    />

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          setFeedback(null);
                          const res = await reviewRecitationAction({
                            submissionId: sub.id,
                            grade: selectedGrade,
                            teacherFeedback: feedbackBySub[sub.id] ?? "",
                            overrideNextReviewDate:
                              overrideDateBySub[sub.id] || null,
                          });
                          if (!res.ok) {
                            setFeedback({ type: "error", text: res.error });
                            return;
                          }
                          setFeedback({ type: "success", text: res.message });
                          router.refresh();
                        })
                      }
                      className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                    >
                      اعتماد التقييم وحفظ جدول المراجعة
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Editable Spaced Review Dates on Active Assignments */}
      {assignments.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
            أوراد الطلاب وتعديل مواعيد المراجعة المتباعدة
          </h3>
          <div className="space-y-2 text-xs">
            {assignments.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
              >
                <div>
                  <p className="font-semibold">
                    {a.studentName} • سورة {a.fromSurahNameAr} ({a.fromAyah}–
                    {a.toAyah})
                  </p>
                  <p className="text-[var(--text-muted)]">
                    الحالة: {a.status} • ممتاز متتابع: {a.consecutiveExcellent}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    dir="ltr"
                    value={assignDateEdits[a.id] ?? a.nextReviewDate ?? ""}
                    onChange={(e) =>
                      setAssignDateEdits((p) => ({
                        ...p,
                        [a.id]: e.target.value,
                      }))
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await updateHifzNextReviewAction({
                          assignmentId: a.id,
                          nextReviewDate:
                            assignDateEdits[a.id] || a.nextReviewDate || null,
                        });
                        if (!res.ok) {
                          setFeedback({ type: "error", text: res.error });
                          return;
                        }
                        setFeedback({ type: "success", text: res.message });
                        router.refresh();
                      })
                    }
                    className="rounded-lg border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--accent-gold)]"
                  >
                    حفظ الموعد
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {reviewedHistory.length > 0 && (
        <details className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-xs">
          <summary className="cursor-pointer font-semibold">
            سجل التلاوات المصحّحة مؤخراً ({formatDigits(reviewedHistory.length)})
          </summary>
          <ul className="mt-3 space-y-2">
            {reviewedHistory.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5"
              >
                <span>
                  {item.studentName} — سورة {item.surahNameAr} ({item.fromAyah}–
                  {item.toAyah})
                </span>
                <span className="font-semibold text-[var(--accent-gold)]">
                  {item.grade
                    ? RECITATION_GRADE_META[item.grade].labelAr
                    : item.status}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
