"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Eye, EyeOff, FileDown, XCircle } from "lucide-react";
import {
  getTeacherCvSignedUrlAction,
  reviewTeacherApplicationAction,
} from "@/features/extensions/extensions-actions";
import {
  updateTeacherProfileAction,
  uploadTeacherPhotoAction,
} from "@/features/admin/teachers-actions";

export interface AdminTeacherRow {
  userId: string;
  fullName: string;
  email: string;
  teacherSlug: string;
  teacherTitleAr: string;
  teacherTitleEn: string;
  bioAr: string;
  bioEn: string;
  qualificationsAr: string;
  qualificationsEn: string;
  ijazahAr: string;
  ijazahEn: string;
  experienceYears: number | null;
  experienceAr: string;
  experienceEn: string;
  riwayat: string[];
  languages: string[];
  teacherPhotoUrl: string | null;
  teacherSortOrder: number;
  teacherPublicVisible: boolean;
}

export interface AdminTeacherAppRow {
  id: string;
  userId: string | null;
  fullName: string;
  email: string;
  qualificationsAr: string;
  ijazahAr: string;
  experienceYears: number | null;
  experienceAr: string;
  riwayat: string[];
  languages: string[];
  hasCv: boolean;
  status: string;
  reviewNotes: string;
  createdAt: string;
}

export function TeachersAdminClient({
  initialTeachers,
  initialApplications,
}: {
  initialTeachers: AdminTeacherRow[];
  initialApplications: AdminTeacherAppRow[];
}) {
  const [tab, setTab] = useState<"teachers" | "applications">("applications");
  const [teachers, setTeachers] = useState(initialTeachers);
  const [apps, setApps] = useState(initialApplications);
  const [editing, setEditing] = useState<AdminTeacherRow | null>(null);
  const [rejectNoteById, setRejectNoteById] = useState<Record<string, string>>(
    {}
  );
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleReviewApp(id: string, status: "approved" | "rejected") {
    const notes = rejectNoteById[id] ?? "";
    startTransition(async () => {
      const res = await reviewTeacherApplicationAction({
        id,
        status,
        reviewNotes: notes,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setApps((prev) =>
        prev.map((a) =>
          a.id === id ? { ...a, status, reviewNotes: notes } : a
        )
      );
      setFeedback({ type: "ok", text: res.message });
    });
  }

  function handleOpenCv(id: string) {
    startTransition(async () => {
      const res = await getTeacherCvSignedUrlAction(id);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      window.open(res.data.url, "_blank", "noopener,noreferrer");
    });
  }

  function handleSaveTeacher(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    startTransition(async () => {
      const res = await updateTeacherProfileAction({
        userId: editing.userId,
        fullName: editing.fullName,
        teacherSlug: editing.teacherSlug,
        teacherTitleAr: editing.teacherTitleAr,
        teacherTitleEn: editing.teacherTitleEn,
        bioAr: editing.bioAr,
        bioEn: editing.bioEn,
        qualificationsAr: editing.qualificationsAr,
        qualificationsEn: editing.qualificationsEn,
        ijazahAr: editing.ijazahAr,
        ijazahEn: editing.ijazahEn,
        experienceYears: editing.experienceYears,
        experienceAr: editing.experienceAr,
        experienceEn: editing.experienceEn,
        riwayat: editing.riwayat,
        languages: editing.languages,
        teacherSortOrder: editing.teacherSortOrder,
        teacherPublicVisible: editing.teacherPublicVisible,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setTeachers((prev) =>
        prev
          .map((t) => (t.userId === editing.userId ? editing : t))
          .sort((a, b) => a.teacherSortOrder - b.teacherSortOrder)
      );
      setEditing(null);
      setFeedback({ type: "ok", text: res.message });
    });
  }

  function handlePhotoUpload(userId: string, file: File | null) {
    if (!file) return;
    const fd = new FormData();
    fd.set("userId", userId);
    fd.set("photo", file);
    startTransition(async () => {
      const res = await uploadTeacherPhotoAction(fd);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          المعلمون وطلبات الانضمام
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          مراجعة طلبات الانضمام الجديدة (مع السيرة الذاتية الخاصة)، وإدارة
          الملفات الشخصية وترتيب المعلمين وإظهارهم للجمهور.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        <button
          type="button"
          onClick={() => setTab("applications")}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "applications"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          طلبات الانضمام ({apps.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("teachers")}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "teachers"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          ملفات المعلمين ({teachers.length})
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === "applications" && (
        <div className="space-y-3">
          {apps.length === 0 ? (
            <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-sm text-[var(--text-muted)]">
              لا توجد طلبات انضمام معلمين حالياً.
            </p>
          ) : (
            apps.map((app) => (
              <div
                key={app.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      {app.fullName}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]" dir="ltr">
                      {app.email}
                    </p>
                  </div>
                  <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-semibold">
                    {app.status}
                  </span>
                </div>

                <div className="grid gap-2 text-xs text-[var(--text-secondary)] sm:grid-cols-2">
                  <p>
                    <strong>المؤهلات:</strong> {app.qualificationsAr || "—"}
                  </p>
                  <p>
                    <strong>الإجازة:</strong> {app.ijazahAr || "—"}
                  </p>
                  <p>
                    <strong>الخبرة:</strong>{" "}
                    {app.experienceYears !== null
                      ? `${app.experienceYears} سنوات`
                      : "—"}{" "}
                    {app.experienceAr ? `— ${app.experienceAr}` : ""}
                  </p>
                  <p>
                    <strong>الروايات / اللغات:</strong>{" "}
                    {[...app.riwayat, ...app.languages].join(" · ") || "—"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {app.hasCv && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleOpenCv(app.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 text-xs font-semibold"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>عرض السيرة الذاتية (رابط مؤقت)</span>
                    </button>
                  )}
                  <input
                    type="text"
                    placeholder="ملاحظة المراجعة أو سبب الرفض..."
                    value={rejectNoteById[app.id] ?? app.reviewNotes}
                    onChange={(e) =>
                      setRejectNoteById((p) => ({
                        ...p,
                        [app.id]: e.target.value,
                      }))
                    }
                    className="min-w-[200px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleReviewApp(app.id, "approved")}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>اعتماد كمعلم</span>
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleReviewApp(app.id, "rejected")}
                    className="inline-flex items-center gap-1 rounded-xl bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>رفض</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "teachers" && (
        <div className="space-y-4">
          {teachers.length === 0 ? (
            <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-sm text-[var(--text-muted)]">
              لا يوجد معلمون معتمدون بعد. اعتمد طلباً من التبويب السابق أو رقِّ
              حساباً من صفحة المستخدمين.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {teachers.map((t) => (
                <div
                  key={t.userId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="min-w-0">
                    <p className="font-display truncate text-base font-bold">
                      {t.fullName}
                    </p>
                    <p className="truncate text-xs text-[var(--accent-gold)]">
                      {t.teacherTitleAr || "معلم"} · ترتيب {t.teacherSortOrder}
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      {t.teacherPublicVisible ? (
                        <>
                          <Eye className="h-3 w-3" />
                          <span>ظاهر للجمهور</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" />
                          <span>مخفي</span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <label className="cursor-pointer rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px]">
                      صورة
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handlePhotoUpload(
                            t.userId,
                            e.target.files?.[0] ?? null
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditing({ ...t })}
                      className="rounded-lg bg-[var(--accent-primary)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)]"
                    >
                      تعديل
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {editing && (
            <form
              onSubmit={handleSaveTeacher}
              className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold">
                  تعديل ملف المعلم: {editing.fullName}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="text-xs text-[var(--text-muted)] hover:underline"
                >
                  إغلاق
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="الاسم الكامل"
                  value={editing.fullName}
                  onChange={(e) =>
                    setEditing({ ...editing, fullName: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  required
                  placeholder="teacher-slug"
                  value={editing.teacherSlug}
                  onChange={(e) =>
                    setEditing({ ...editing, teacherSlug: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="اللقب / التخصص (عربي)"
                  value={editing.teacherTitleAr}
                  onChange={(e) =>
                    setEditing({ ...editing, teacherTitleAr: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  placeholder="Title (EN)"
                  value={editing.teacherTitleEn}
                  onChange={(e) =>
                    setEditing({ ...editing, teacherTitleEn: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="المؤهلات (عربي)"
                  value={editing.qualificationsAr}
                  onChange={(e) =>
                    setEditing({ ...editing, qualificationsAr: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  placeholder="Qualifications (EN)"
                  value={editing.qualificationsEn}
                  onChange={(e) =>
                    setEditing({ ...editing, qualificationsEn: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="الإجازة (عربي)"
                  value={editing.ijazahAr}
                  onChange={(e) =>
                    setEditing({ ...editing, ijazahAr: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  placeholder="Ijazah (EN)"
                  value={editing.ijazahEn}
                  onChange={(e) =>
                    setEditing({ ...editing, ijazahEn: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  max={80}
                  placeholder="سنوات الخبرة"
                  value={editing.experienceYears ?? ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      experienceYears: e.target.value
                        ? Number(e.target.value)
                        : null,
                    })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="ترتيب العرض"
                  value={editing.teacherSortOrder}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      teacherSortOrder: Number(e.target.value) || 0,
                    })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="الروايات (مفصولة بفاصلة)"
                  value={editing.riwayat.join(", ")}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      riwayat: e.target.value
                        .split(/[,،]/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="اللغات (مفصولة بفاصلة)"
                  value={editing.languages.join(", ")}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      languages: e.target.value
                        .split(/[,،]/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
              </div>
              <textarea
                rows={3}
                placeholder="النبذة التعريفية (عربي)"
                value={editing.bioAr}
                onChange={(e) =>
                  setEditing({ ...editing, bioAr: e.target.value })
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
              <textarea
                rows={3}
                dir="ltr"
                placeholder="Bio (English)"
                value={editing.bioEn}
                onChange={(e) =>
                  setEditing({ ...editing, bioEn: e.target.value })
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={editing.teacherPublicVisible}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      teacherPublicVisible: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-[var(--accent-primary)]"
                />
                <span>إظهار ملف المعلم في صفحة /teachers للجمهور</span>
              </label>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
              >
                {isPending ? "جارٍ الحفظ..." : "حفظ ملف المعلم"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
