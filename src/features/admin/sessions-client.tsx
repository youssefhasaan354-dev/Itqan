"use client";

import { RotateCcw, Trash2, Video } from "lucide-react";
import { useState, useTransition } from "react";
import {
  restoreLiveSessionAction,
  softDeleteLiveSessionAction,
  upsertLiveSessionAction,
} from "@/features/admin/session-actions";
import { listMeetingProviders } from "@/lib/meetings/provider";

export interface AdminSessionRow {
  id: string;
  courseId: string | null;
  teacherId: string;
  teacherName: string;
  titleAr: string;
  descriptionAr: string;
  startsAt: string;
  endsAt: string;
  maxCapacity: number | null;
  meetingProvider: string;
  hasMeetingUrl: boolean;
  recordingMediaId: string | null;
  recordingUrl: string;
  isPublicPreview: boolean;
  status: "scheduled" | "live" | "completed" | "cancelled";
  deletedAt: string | null;
}

export interface SessionTeacherOption {
  id: string;
  fullName: string;
}

export interface SessionCourseOption {
  id: string;
  titleAr: string;
}

const STATUS_LABELS: Record<AdminSessionRow["status"], string> = {
  scheduled: "مجدولة",
  live: "مباشرة الآن",
  completed: "مكتملة",
  cancelled: "ملغاة",
};

function toLocalDatetimeInput(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SessionsClient({
  initialSessions,
  teachers,
  courses,
  defaultTeacherId,
}: {
  initialSessions: AdminSessionRow[];
  teachers: SessionTeacherOption[];
  courses: SessionCourseOption[];
  defaultTeacherId: string;
}) {
  const providers = listMeetingProviders();
  const [sessions, setSessions] = useState(initialSessions);
  const [showDeleted, setShowDeleted] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [courseId, setCourseId] = useState("");
  const [teacherId, setTeacherId] = useState(
    teachers[0]?.id ?? defaultTeacherId
  );
  const [titleAr, setTitleAr] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [maxCapacity, setMaxCapacity] = useState("");
  const [meetingProvider, setMeetingProvider] = useState("external_link");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [recordingUrl, setRecordingUrl] = useState("");
  const [isPublicPreview, setIsPublicPreview] = useState(false);
  const [status, setStatus] = useState<AdminSessionRow["status"]>("scheduled");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetForm() {
    setEditingId(undefined);
    setCourseId("");
    setTeacherId(teachers[0]?.id ?? defaultTeacherId);
    setTitleAr("");
    setDescriptionAr("");
    setStartsAt("");
    setEndsAt("");
    setMaxCapacity("");
    setMeetingProvider("external_link");
    setMeetingUrl("");
    setRecordingUrl("");
    setIsPublicPreview(false);
    setStatus("scheduled");
  }

  function loadSession(s: AdminSessionRow) {
    setEditingId(s.id);
    setCourseId(s.courseId ?? "");
    setTeacherId(s.teacherId);
    setTitleAr(s.titleAr);
    setDescriptionAr(s.descriptionAr);
    setStartsAt(toLocalDatetimeInput(s.startsAt));
    setEndsAt(toLocalDatetimeInput(s.endsAt));
    setMaxCapacity(s.maxCapacity ? String(s.maxCapacity) : "");
    setMeetingProvider(s.meetingProvider);
    setMeetingUrl("");
    setRecordingUrl(s.recordingUrl);
    setIsPublicPreview(s.isPublicPreview);
    setStatus(s.status);
    setFeedback(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      const res = await upsertLiveSessionAction({
        id: editingId,
        courseId: courseId || null,
        teacherId,
        titleAr,
        descriptionAr,
        startsAt: startsAt ? new Date(startsAt).toISOString() : "",
        endsAt: endsAt ? new Date(endsAt).toISOString() : "",
        maxCapacity: maxCapacity ? Number(maxCapacity) : null,
        meetingProvider,
        meetingUrl,
        recordingMediaId: null,
        recordingUrl,
        isPublicPreview,
        status,
      });

      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }

      const teacherName =
        teachers.find((t) => t.id === teacherId)?.fullName ?? "المعلم";
      const next: AdminSessionRow = {
        id: res.data.id,
        courseId: courseId || null,
        teacherId,
        teacherName,
        titleAr: titleAr.trim(),
        descriptionAr: descriptionAr.trim(),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        maxCapacity: maxCapacity ? Number(maxCapacity) : null,
        meetingProvider,
        hasMeetingUrl: Boolean(meetingUrl) || Boolean(editingId),
        recordingMediaId: null,
        recordingUrl: recordingUrl.trim(),
        isPublicPreview,
        status,
        deletedAt: null,
      };

      setSessions((prev) =>
        editingId
          ? prev.map((x) => (x.id === editingId ? next : x))
          : [next, ...prev]
      );
      setFeedback({
        type: "ok",
        text: editingId
          ? "تم تحديث الحلقة المباشرة بنجاح."
          : "تمت جدولة الحلقة المباشرة بنجاح.",
      });
      resetForm();
    });
  }

  const visible = sessions.filter((s) =>
    showDeleted ? Boolean(s.deletedAt) : !s.deletedAt
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            الحلقات المباشرة والبث التفاعلي
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            جدولة الحلقات وتعيين المعلمين عبر مزوّد البث، مع إخفاء روابط الدخول
            عن غير المشاركين المؤهلين حتى قبيل بدء الحلقة بـ ١٥ دقيقة.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowDeleted((v) => !v)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
        >
          {showDeleted ? "عرض الحلقات النشطة" : "عرض سلة المحذوفات"}
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">
              {editingId ? "تعديل الحلقة المباشرة" : "جدولة حلقة جديدة"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[var(--text-muted)] underline"
              >
                إلغاء
              </button>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              عنوان الحلقة
            </label>
            <input
              type="text"
              required
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              placeholder="مثال: حلقة تصحيح التلاوة الأسبوعية"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">المعلم</label>
              <select
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                الدورة المرتبطة (اختياري)
              </label>
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                <option value="">حلقة مفتوحة للحجز</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.titleAr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">
                وقت البدء
              </label>
              <input
                type="datetime-local"
                required
                dir="ltr"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                وقت الانتهاء
              </label>
              <input
                type="datetime-local"
                required
                dir="ltr"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">
                مزوّد البث (MeetingProvider)
              </label>
              <select
                value={meetingProvider}
                onChange={(e) => setMeetingProvider(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.labelAr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                السعة القصوى
              </label>
              <input
                type="number"
                min={1}
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(e.target.value)}
                placeholder="مفتوح"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">الحالة</label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as AdminSessionRow["status"])
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                <option value="scheduled">مجدولة</option>
                <option value="live">مباشرة الآن</option>
                <option value="completed">مكتملة</option>
                <option value="cancelled">ملغاة</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              رابط الاجتماع السري (HTTPS فقط){" "}
              {editingId ? "— اتركه فارغاً للإبقاء على الرابط الحالي" : ""}
            </label>
            <input
              type="url"
              dir="ltr"
              required={!editingId && status !== "cancelled"}
              value={meetingUrl}
              onChange={(e) => setMeetingUrl(e.target.value)}
              placeholder="https://meet.google.com/xxx-xxxx-xxx"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              رابط التسجيل بعد انتهاء الحلقة (اختياري)
            </label>
            <input
              type="url"
              dir="ltr"
              value={recordingUrl}
              onChange={(e) => setRecordingUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">الوصف</label>
            <textarea
              rows={2}
              value={descriptionAr}
              onChange={(e) => setDescriptionAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={isPublicPreview}
              onChange={(e) => setIsPublicPreview(e.target.checked)}
            />
            <span>إظهار تفاصيل الموعد للزوار في جدول الحلقات العام</span>
          </label>

          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            {isPending
              ? "جارٍ الحفظ..."
              : editingId
                ? "حفظ التعديلات"
                : "إنشاء الحلقة"}
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-lg font-bold">
            {showDeleted
              ? "الحلقات المحذوفة"
              : `جدول الحلقات (${visible.length})`}
          </h2>

          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">
              <Video className="mb-2 h-6 w-6 opacity-60" aria-hidden="true" />
              <p>لا توجد حلقات مسجلة في هذه القائمة.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {visible.map((s) => (
                <li
                  key={s.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{s.titleAr}</p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        المعلم: {s.teacherName} • {STATUS_LABELS[s.status]}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--accent-gold)]">
                        {new Date(s.startsAt).toLocaleString("ar-EG")} • المزوّد:{" "}
                        {s.meetingProvider}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {s.deletedAt ? (
                        <button
                          type="button"
                          onClick={() =>
                            startTransition(async () => {
                              const res = await restoreLiveSessionAction(s.id);
                              if (res.ok) {
                                setSessions((p) =>
                                  p.map((x) =>
                                    x.id === s.id
                                      ? { ...x, deletedAt: null }
                                      : x
                                  )
                                );
                              }
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs"
                        >
                          <RotateCcw
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>استعادة</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => loadSession(s)}
                            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                const res = await softDeleteLiveSessionAction(
                                  s.id
                                );
                                if (res.ok) {
                                  setSessions((p) =>
                                    p.map((x) =>
                                      x.id === s.id
                                        ? {
                                            ...x,
                                            deletedAt: new Date().toISOString(),
                                          }
                                        : x
                                    )
                                  );
                                }
                              })
                            }
                            aria-label="حذف الحلقة"
                            className="rounded-lg border border-red-500/30 p-1.5 text-red-600"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
