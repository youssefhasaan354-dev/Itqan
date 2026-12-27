"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  BookOpen,
  ClipboardList,
  Download,
  LifeBuoy,
  MessageSquareHeart,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  addHalaqaMemberAction,
  convertAdmissionToStudentAction,
  deleteLibraryItemAction,
  gradeAssignmentSubmissionAction,
  issueIjazahRecordAction,
  recordHalaqaAttendanceAction,
  replySupportTicketAction,
  reviewAdmissionApplicationAction,
  upsertAssignmentAction,
  upsertHalaqaAction,
  upsertLibraryItemAction,
  upsertSurveyAction,
} from "@/features/academy/academy-actions";
import { formatCairoDate, formatCairoDateTime } from "@/lib/academy/timezone";
import { buildCsvDocument } from "@/lib/security/csv";

export interface AdminAcademyData {
  admissions: Array<{
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    birth_year: number | null;
    is_minor: boolean;
    guardian_name: string | null;
    guardian_consent: boolean;
    desired_track_slug: string | null;
    level: string;
    status: string;
    review_notes: string | null;
    placement_test_url: string | null;
    created_at: string;
  }>;
  halaqat: Array<{
    id: string;
    slug: string;
    title_ar: string;
    teacher_id: string | null;
    capacity: number;
    schedule_ar: string | null;
    meeting_url: string | null;
    group_url: string | null;
    status: string;
  }>;
  members: Array<{
    id: string;
    halaqa_id: string;
    user_id: string;
    status: string;
  }>;
  assignments: Array<{
    id: string;
    title_ar: string;
    status: string;
    max_score: number;
    due_at: string | null;
  }>;
  submissions: Array<{
    id: string;
    assignment_id: string;
    user_id: string;
    submission_text: string | null;
    submission_url: string | null;
    status: string;
    score: number | null;
    teacher_note: string | null;
  }>;
  libraryItems: Array<{
    id: string;
    title_ar: string;
    author_ar: string | null;
    category: "books" | "mutun" | "tajweed" | "audio" | "other";
    external_url: string;
    source_license_note: string;
    status: "draft" | "published" | "archived";
  }>;
  ijazahRequests: Array<{
    id: string;
    user_id: string;
    riwaya_label_ar: string;
    status: string;
    created_at: string;
  }>;
  ijazahRecords: Array<{
    id: string;
    verification_code: string;
    student_name_snapshot: string;
    riwaya_label_ar: string;
    issued_at: string;
  }>;
  tickets: Array<{
    id: string;
    user_id: string;
    subject: string;
    category: string;
    message: string;
    status: string;
    created_at: string;
  }>;
  surveys: Array<{
    id: string;
    title_ar: string;
    status: string;
    created_at: string;
  }>;
  users: Array<{ id: string; label: string; isTeacher: boolean }>;
}

type AcademyTab =
  | "admissions"
  | "halaqat"
  | "assignments"
  | "library"
  | "ijazah"
  | "tickets"
  | "surveys";

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AcademyAdminClient({
  data,
  initialTab = "admissions",
}: {
  data: AdminAcademyData;
  initialTab?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const validTabs: AcademyTab[] = [
    "admissions",
    "halaqat",
    "assignments",
    "library",
    "ijazah",
    "tickets",
    "surveys",
  ];
  const [tab, setTab] = useState<AcademyTab>(
    validTabs.includes(initialTab as AcademyTab)
      ? (initialTab as AcademyTab)
      : "admissions"
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Halaqa form
  const [hTitle, setHTitle] = useState("");
  const [hSlug, setHSlug] = useState("");
  const [hTeacher, setHTeacher] = useState("");
  const [hSchedule, setHSchedule] = useState("");
  const [hMeetingUrl, setHMeetingUrl] = useState("");
  const [hGroupUrl, setHGroupUrl] = useState("");
  const [mHalaqaId, setMHalaqaId] = useState(data.halaqat[0]?.id ?? "");
  const [mUserId, setMUserId] = useState(data.users[0]?.id ?? "");
  const [attDate, setAttDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [attStatus, setAttStatus] = useState<
    "present" | "absent" | "excused" | "late"
  >("present");

  // Assignment form
  const [aTitle, setATitle] = useState("");
  const [aMaxScore, setAMaxScore] = useState(100);
  const [aDue, setADue] = useState("");

  // Library form
  const [lTitle, setLTitle] = useState("");
  const [lAuthor, setLAuthor] = useState("");
  const [lCategory, setLCategory] = useState<
    "books" | "mutun" | "tajweed" | "audio" | "other"
  >("books");
  const [lUrl, setLUrl] = useState("");
  const [lLicense, setLLicense] = useState("");

  // Ijazah issuer
  const [ijIssuer, setIjIssuer] = useState("إدارة أثر القرآن");

  // Ticket reply
  const [replyTextById, setReplyTextById] = useState<Record<string, string>>(
    {}
  );

  // Survey form
  const [sTitle, setSTitle] = useState("");
  const [sQuestion, setSQuestion] = useState("");

  const notify = (res: { ok: boolean; message?: string; error?: string }) => {
    setFeedback({
      ok: res.ok,
      text: res.ok ? (res.message ?? "تم بنجاح.") : (res.error ?? "حدث خطأ."),
    });
    if (res.ok) router.refresh();
  };

  const userLabel = (id: string | null) =>
    data.users.find((u) => u.id === id)?.label ?? id?.slice(0, 8) ?? "—";

  const filteredAdmissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.admissions.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.full_name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q)
      );
    });
  }, [data.admissions, search, statusFilter]);

  const filteredLibrary = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.libraryItems.filter((l) => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (!q) return true;
      return l.title_ar.toLowerCase().includes(q);
    });
  }, [data.libraryItems, search, statusFilter]);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.tickets.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!q) return true;
      return t.subject.toLowerCase().includes(q);
    });
  }, [data.tickets, search, statusFilter]);

  const tabs: Array<{ id: AcademyTab; label: string; icon: typeof Users }> = [
    {
      id: "admissions",
      label: `الالتحاق (${data.admissions.length})`,
      icon: UserCheck,
    },
    { id: "halaqat", label: `الحلقات (${data.halaqat.length})`, icon: Users },
    {
      id: "assignments",
      label: `الواجبات (${data.assignments.length})`,
      icon: ClipboardList,
    },
    {
      id: "library",
      label: `المكتبة (${data.libraryItems.length})`,
      icon: BookOpen,
    },
    {
      id: "ijazah",
      label: `الإجازة (${data.ijazahRequests.length})`,
      icon: ShieldCheck,
    },
    {
      id: "tickets",
      label: `تذاكر الدعم (${data.tickets.length})`,
      icon: LifeBuoy,
    },
    {
      id: "surveys",
      label: `الاستبيانات (${data.surveys.length})`,
      icon: MessageSquareHeart,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            إدارة الأكاديمية والحلقات
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            طلبات الالتحاق، الحلقات والحضور، الواجبات، المكتبة الخارجية،
            الإجازة، تذاكر الدعم للإدارة، والاستبيانات.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث سريع..."
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="تصفية بالحالة"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
          >
            <option value="all">كل الحالات</option>
            <option value="pending">pending</option>
            <option value="open">open</option>
            <option value="accepted">accepted</option>
            <option value="published">published</option>
            <option value="draft">draft</option>
            <option value="resolved">resolved</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-xs">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setStatusFilter("all");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 font-medium transition-colors ${
                tab === item.id
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl p-3.5 text-xs font-medium ${
            feedback.ok
              ? "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border border-red-500/30 bg-red-500/10 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Admissions */}
      {tab === "admissions" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const csv = buildCsvDocument(
                  [
                    "الاسم",
                    "البريد",
                    "الهاتف",
                    "قاصر؟",
                    "المستوى",
                    "الحالة",
                    "التاريخ",
                  ],
                  filteredAdmissions.map((a) => [
                    a.full_name,
                    a.email,
                    a.phone ?? "",
                    a.is_minor ? "نعم" : "لا",
                    a.level,
                    a.status,
                    formatCairoDate(a.created_at),
                  ])
                );
                downloadCsv("admissions.csv", csv);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تصدير CSV آمن</span>
            </button>
          </div>
          {filteredAdmissions.length === 0 ? (
            <EmptyState title="لا توجد طلبات التحاق" description="" />
          ) : (
            <div className="space-y-3">
              {filteredAdmissions.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-bold text-[var(--text-primary)]">
                      {a.full_name}{" "}
                      <span className="font-normal text-[var(--text-muted)]">
                        ({a.email}) · {a.status}
                        {a.is_minor ? " · قاصر بموافقة ولي أمر" : ""}
                      </span>
                    </p>
                    <p className="text-[var(--text-muted)]">
                      المستوى: {a.level} · {formatCairoDateTime(a.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () =>
                          notify(
                            await reviewAdmissionApplicationAction({
                              id: a.id,
                              status: "accepted",
                            })
                          )
                        )
                      }
                      className="rounded-lg border border-[var(--status-success-border)] px-2.5 py-1 text-[var(--status-success-text)]"
                    >
                      قبول
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () =>
                          notify(
                            await reviewAdmissionApplicationAction({
                              id: a.id,
                              status: "rejected",
                            })
                          )
                        )
                      }
                      className="rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600"
                    >
                      رفض
                    </button>
                    {a.status === "accepted" && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () =>
                            notify(await convertAdmissionToStudentAction(a.id))
                          )
                        }
                        className="rounded-lg bg-[var(--accent-primary)] px-3 py-1 font-semibold text-[var(--accent-primary-fg)]"
                      >
                        تحويل لحساب طالب
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Halaqat */}
      {tab === "halaqat" && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await upsertHalaqaAction({
                  titleAr: hTitle,
                  slug: hSlug,
                  teacherId: hTeacher || null,
                  scheduleAr: hSchedule,
                  meetingUrl: hMeetingUrl,
                  groupUrl: hGroupUrl,
                  status: "published",
                });
                if (res.ok) {
                  setHTitle("");
                  setHSlug("");
                  setHMeetingUrl("");
                  setHGroupUrl("");
                }
                notify(res);
              });
            }}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 text-xs sm:grid-cols-2 lg:grid-cols-3"
          >
            <input
              required
              value={hTitle}
              onChange={(e) => setHTitle(e.target.value)}
              placeholder="اسم الحلقة"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <input
              required
              dir="ltr"
              value={hSlug}
              onChange={(e) => setHSlug(e.target.value)}
              placeholder="halaqa-slug"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <select
              value={hTeacher}
              onChange={(e) => setHTeacher(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            >
              <option value="">اختر المعلم</option>
              {data.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
            <input
              value={hSchedule}
              onChange={(e) => setHSchedule(e.target.value)}
              placeholder="الموعد (بتوقيت القاهرة)"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <input
              type="url"
              dir="ltr"
              value={hMeetingUrl}
              onChange={(e) => setHMeetingUrl(e.target.value)}
              placeholder="رابط Zoom / Meet (محمي)"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <input
              type="url"
              dir="ltr"
              value={hGroupUrl}
              onChange={(e) => setHGroupUrl(e.target.value)}
              placeholder="رابط مجموعة Telegram"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] sm:col-span-2 lg:col-span-3"
            >
              إضافة حلقة
            </button>
          </form>

          {data.halaqat.length > 0 && data.users.length > 0 && (
            <div className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs sm:grid-cols-2 lg:grid-cols-5">
              <select
                value={mHalaqaId}
                onChange={(e) => setMHalaqaId(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
              >
                {data.halaqat.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title_ar}
                  </option>
                ))}
              </select>
              <select
                value={mUserId}
                onChange={(e) => setMUserId(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
              >
                {data.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () =>
                    notify(
                      await addHalaqaMemberAction({
                        halaqaId: mHalaqaId,
                        userId: mUserId,
                        status: "active",
                      })
                    )
                  )
                }
                className="rounded-xl border border-[var(--border-gold)] px-3 py-2 font-semibold text-[var(--accent-gold)]"
              >
                إضافة للحلقة
              </button>
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2"
              />
              <div className="flex gap-1">
                <select
                  value={attStatus}
                  onChange={(e) =>
                    setAttStatus(
                      e.target.value as
                        "present" | "absent" | "excused" | "late"
                    )
                  }
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2"
                >
                  <option value="present">حاضر</option>
                  <option value="absent">غائب</option>
                  <option value="late">متأخر</option>
                  <option value="excused">معذور</option>
                </select>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () =>
                      notify(
                        await recordHalaqaAttendanceAction({
                          halaqaId: mHalaqaId,
                          sessionDate: attDate,
                          userId: mUserId,
                          status: attStatus,
                        })
                      )
                    )
                  }
                  className="rounded-xl bg-[var(--accent-primary)] px-3 py-2 text-[var(--accent-primary-fg)]"
                >
                  رصد
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2 text-xs">
            {data.halaqat.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3"
              >
                <div>
                  <p className="font-bold">{h.title_ar}</p>
                  <p className="text-[var(--text-muted)]">
                    المعلم: {userLabel(h.teacher_id)} · الأعضاء:{" "}
                    {data.members.filter((m) => m.halaqa_id === h.id).length}/
                    {h.capacity}
                  </p>
                </div>
                <span className="rounded bg-[var(--bg-muted)] px-2 py-0.5">
                  {h.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assignments */}
      {tab === "assignments" && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await upsertAssignmentAction({
                  titleAr: aTitle,
                  maxScore: aMaxScore,
                  dueAt: aDue ? new Date(aDue).toISOString() : "",
                  status: "published",
                });
                if (res.ok) setATitle("");
                notify(res);
              });
            }}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 text-xs sm:grid-cols-4"
          >
            <input
              required
              value={aTitle}
              onChange={(e) => setATitle(e.target.value)}
              placeholder="عنوان الواجب"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 sm:col-span-2"
            />
            <input
              type="number"
              min={1}
              value={aMaxScore}
              onChange={(e) => setAMaxScore(Number(e.target.value))}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <input
              type="datetime-local"
              value={aDue}
              onChange={(e) => setADue(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] sm:col-span-4"
            >
              نشر واجب
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {data.submissions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
              >
                <div>
                  <p className="font-bold">
                    {userLabel(s.user_id)} · {s.status}
                  </p>
                  <p className="text-[var(--text-muted)]">
                    {s.submission_text || s.submission_url}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () =>
                      notify(
                        await gradeAssignmentSubmissionAction({
                          submissionId: s.id,
                          status: "graded",
                          score: s.score ?? 100,
                          teacherNote: "أحسنت، بارك الله فيك.",
                        })
                      )
                    )
                  }
                  className="rounded-lg border border-[var(--border-gold)] px-3 py-1 text-[var(--accent-gold)]"
                >
                  اعتماد الدرجة
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Library */}
      {tab === "library" && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await upsertLibraryItemAction({
                  titleAr: lTitle,
                  authorAr: lAuthor,
                  category: lCategory,
                  externalUrl: lUrl,
                  sourceLicenseNote: lLicense,
                  status: "published",
                });
                if (res.ok) {
                  setLTitle("");
                  setLAuthor("");
                  setLUrl("");
                  setLLicense("");
                }
                notify(res);
              });
            }}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 text-xs sm:grid-cols-2 lg:grid-cols-3"
          >
            <input
              required
              value={lTitle}
              onChange={(e) => setLTitle(e.target.value)}
              placeholder="اسم الكتاب / المتن"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <input
              value={lAuthor}
              onChange={(e) => setLAuthor(e.target.value)}
              placeholder="المؤلف / القارئ"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <select
              value={lCategory}
              onChange={(e) =>
                setLCategory(
                  e.target.value as
                    "books" | "mutun" | "tajweed" | "audio" | "other"
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            >
              <option value="books">كتب</option>
              <option value="mutun">متون</option>
              <option value="tajweed">تجويد</option>
              <option value="audio">صوتيات</option>
              <option value="other">أخرى</option>
            </select>
            <input
              required
              type="url"
              dir="ltr"
              value={lUrl}
              onChange={(e) => setLUrl(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <input
              value={lLicense}
              onChange={(e) => setLLicense(e.target.value)}
              placeholder="ملاحظة المصدر والترخيص"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 lg:col-span-2"
            />
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] sm:col-span-2 lg:col-span-3"
            >
              إضافة للمكتبة (رابط خارجي فقط)
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {filteredLibrary.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3"
              >
                <div>
                  <p className="font-bold">{item.title_ar}</p>
                  <p className="text-[var(--text-muted)]">
                    {item.category} · {item.status}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () =>
                      notify(await deleteLibraryItemAction(item.id))
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>حذف</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ijazah */}
      {tab === "ijazah" && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[var(--text-muted)]">
              اسم الجهة المانحة:
            </label>
            <input
              value={ijIssuer}
              onChange={(e) => setIjIssuer(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5"
            />
          </div>
          {data.ijazahRequests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div>
                <p className="font-bold">
                  {userLabel(req.user_id)} — {req.riwaya_label_ar}
                </p>
                <p className="text-[var(--text-muted)]">
                  الحالة: {req.status} · {formatCairoDate(req.created_at)}
                </p>
              </div>
              {req.status !== "issued" && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () =>
                      notify(
                        await issueIjazahRecordAction({
                          requestId: req.id,
                          userId: req.user_id,
                          riwayaLabelAr: req.riwaya_label_ar,
                          issuerNameAr: ijIssuer,
                          hideStudentName: false,
                        })
                      )
                    )
                  }
                  className="rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
                >
                  إصدار سجل إجازة
                </button>
              )}
            </div>
          ))}
          {data.ijazahRecords.length > 0 && (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <p className="font-bold">الإجازات الصادرة</p>
              {data.ijazahRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-4 py-2.5"
                >
                  <span>
                    {rec.student_name_snapshot} — {rec.riwaya_label_ar}
                  </span>
                  <Link
                    href={`/ijazah/${rec.verification_code}`}
                    className="font-mono text-[var(--accent-gold)] underline"
                  >
                    {rec.verification_code}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Support Tickets */}
      {tab === "tickets" && (
        <div className="space-y-3 text-xs">
          {filteredTickets.length === 0 ? (
            <EmptyState title="لا توجد تذاكر دعم" description="" />
          ) : (
            filteredTickets.map((t) => (
              <div
                key={t.id}
                className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{t.subject}</p>
                  <span className="text-[var(--text-muted)]">
                    {userLabel(t.user_id)} · {t.status}
                  </span>
                </div>
                <p className="text-[var(--text-muted)]">{t.message}</p>
                <div className="flex gap-2">
                  <input
                    value={replyTextById[t.id] ?? ""}
                    onChange={(e) =>
                      setReplyTextById((p) => ({
                        ...p,
                        [t.id]: e.target.value,
                      }))
                    }
                    placeholder="رد الإدارة..."
                    className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const body = replyTextById[t.id] ?? "";
                        if (!body.trim()) return;
                        const res = await replySupportTicketAction({
                          ticketId: t.id,
                          body,
                          status: "resolved",
                        });
                        if (res.ok) {
                          setReplyTextById((p) => ({ ...p, [t.id]: "" }));
                        }
                        notify(res);
                      })
                    }
                    className="rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
                  >
                    رد وإغلاق
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Surveys */}
      {tab === "surveys" && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await upsertSurveyAction({
                  titleAr: sTitle,
                  questions: [{ id: "q1", labelAr: sQuestion }],
                  status: "published",
                });
                if (res.ok) {
                  setSTitle("");
                  setSQuestion("");
                }
                notify(res);
              });
            }}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 sm:grid-cols-2"
          >
            <input
              required
              value={sTitle}
              onChange={(e) => setSTitle(e.target.value)}
              placeholder="عنوان الاستبيان"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <input
              required
              value={sQuestion}
              onChange={(e) => setSQuestion(e.target.value)}
              placeholder="نص السؤال الأول"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] sm:col-span-2"
            >
              نشر استبيان
            </button>
          </form>
          {data.surveys.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3"
            >
              <span className="font-bold">{s.title_ar}</span>
              <span className="text-[var(--text-muted)]">{s.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
