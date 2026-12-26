"use client";

import { useMemo, useState, useTransition } from "react";
import { CalendarClock, CheckCircle2, FileText, Users } from "lucide-react";
import {
  markSessionAttendanceAction,
  updateSessionNotesAction,
} from "@/features/teacher/teacher-actions";
import type {
  TeacherSessionAttendanceRow,
  TeacherSessionDetailRow,
} from "@/lib/teacher/teacher-data";

interface TeacherSessionsClientProps {
  sessions: TeacherSessionDetailRow[];
  liveSessionsEnabled: boolean;
}

const ATTENDANCE_LABELS: Record<
  TeacherSessionAttendanceRow["attendanceStatus"],
  string
> = {
  pending: "قيد الانتظار",
  present: "حاضر",
  absent: "غائب",
  excused: "بعذر",
};

const SESSION_STATUS_LABELS: Record<string, string> = {
  scheduled: "مجدولة",
  live: "جارية الآن",
  completed: "مكتملة",
  cancelled: "ملغاة",
};

export function TeacherSessionsClient({
  sessions,
  liveSessionsEnabled,
}: TeacherSessionsClientProps) {
  const [filter, setFilter] = useState<"all" | "upcoming" | "past">("all");
  const [notesBySession, setNotesBySession] = useState<Record<string, string>>(
    () => Object.fromEntries(sessions.map((s) => [s.id, s.teacherSessionNotes]))
  );
  const [attendanceState, setAttendanceState] = useState<
    Record<
      string,
      {
        status: TeacherSessionAttendanceRow["attendanceStatus"];
        notes: string;
        markedAt: string | null;
      }
    >
  >(() => {
    const entries: Array<
      [
        string,
        {
          status: TeacherSessionAttendanceRow["attendanceStatus"];
          notes: string;
          markedAt: string | null;
        },
      ]
    > = [];
    for (const s of sessions) {
      for (const a of s.attendees) {
        entries.push([
          a.bookingId,
          {
            status: a.attendanceStatus,
            notes: a.attendanceNotes,
            markedAt: a.markedAt,
          },
        ]);
      }
    }
    return Object.fromEntries(entries);
  });

  const [feedback, setFeedback] = useState<
    Record<string, { type: "success" | "error"; message: string }>
  >({});
  const [isPending, startTransition] = useTransition();

  const filteredSessions = useMemo(() => {
    const now = Date.now();
    return sessions.filter((s) => {
      if (filter === "upcoming") {
        return (
          s.status !== "completed" &&
          s.status !== "cancelled" &&
          new Date(s.endsAt).getTime() >= now
        );
      }
      if (filter === "past") {
        return s.status === "completed" || new Date(s.endsAt).getTime() < now;
      }
      return true;
    });
  }, [sessions, filter]);

  function handleSaveSessionNotes(sessionId: string) {
    startTransition(async () => {
      const res = await updateSessionNotesAction({
        sessionId,
        teacherSessionNotes: notesBySession[sessionId] ?? "",
      });
      setFeedback((prev) => ({
        ...prev,
        [`session-${sessionId}`]: res.ok
          ? { type: "success", message: "تم حفظ ملاحظات الحلقة." }
          : { type: "error", message: res.error },
      }));
    });
  }

  function handleSaveAttendance(
    sessionId: string,
    bookingId: string,
    nextStatus?: TeacherSessionAttendanceRow["attendanceStatus"]
  ) {
    const current = attendanceState[bookingId] ?? {
      status: "pending" as const,
      notes: "",
      markedAt: null,
    };
    const statusToSave = nextStatus ?? current.status;

    setAttendanceState((prev) => ({
      ...prev,
      [bookingId]: { ...current, status: statusToSave },
    }));

    startTransition(async () => {
      const res = await markSessionAttendanceAction({
        sessionId,
        bookingId,
        attendanceStatus: statusToSave,
        attendanceNotes: current.notes,
      });

      if (res.ok) {
        setAttendanceState((prev) => ({
          ...prev,
          [bookingId]: {
            status: statusToSave,
            notes: current.notes,
            markedAt: new Date().toISOString(),
          },
        }));
      }

      setFeedback((prev) => ({
        ...prev,
        [`booking-${bookingId}`]: res.ok
          ? { type: "success", message: "تم تحديث سجل الحضور." }
          : { type: "error", message: res.error },
      }));
    });
  }

  return (
    <div className="space-y-6">
      {!liveSessionsEnabled && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]"
        >
          الحلقات المباشرة مخفية عن العرض العام حالياً؛ يمكنك من هنا مراجعة
          الحلقات المسجلة لك وتدوين ملاحظات الحلقة وتحديث سجل الحضور.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "all", label: `الكل (${sessions.length})` },
            { key: "upcoming", label: "القادمة" },
            { key: "past", label: "السابقة والمكتملة" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              filter === tab.key
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-gold)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredSessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 text-center text-sm text-[var(--text-muted)]">
          لا توجد حلقات في هذا التبويب حالياً.
        </div>
      ) : (
        <div className="space-y-5">
          {filteredSessions.map((session) => {
            const noteMsg = feedback[`session-${session.id}`];
            const activeAttendees = session.attendees.filter(
              (a) => a.bookingStatus !== "cancelled"
            );

            return (
              <article
                key={session.id}
                className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CalendarClock
                        className="h-4 w-4 text-[var(--accent-gold)]"
                        aria-hidden="true"
                      />
                      <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                        {session.titleAr}
                      </h2>
                      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {SESSION_STATUS_LABELS[session.status] ??
                          session.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {session.courseTitle
                        ? `الدورة: ${session.courseTitle} • `
                        : ""}
                      {new Date(session.startsAt).toLocaleString("ar-EG")}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
                    <Users
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>المسجلون الفعليون: {activeAttendees.length}</span>
                  </span>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor={`session-notes-${session.id}`}
                    className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    <FileText
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>ملاحظات المعلم للحلقة</span>
                  </label>
                  <textarea
                    id={`session-notes-${session.id}`}
                    rows={2}
                    value={notesBySession[session.id] ?? ""}
                    onChange={(e) =>
                      setNotesBySession((prev) => ({
                        ...prev,
                        [session.id]: e.target.value,
                      }))
                    }
                    placeholder="أضف ملخص ما تم تغطيته أو توجيهات عامة للحلقة..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-gold)] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {noteMsg ? (
                      <p
                        className={`text-xs ${
                          noteMsg.type === "success"
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {noteMsg.message}
                      </p>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSaveSessionNotes(session.id)}
                      className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-95 disabled:opacity-50"
                    >
                      حفظ ملاحظات الحلقة
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>سجل حضور الطلاب ({session.attendees.length})</span>
                  </h3>

                  {session.attendees.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-center text-xs text-[var(--text-muted)]">
                      لا يوجد طلاب حاجزون في هذه الحلقة حتى الآن.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {session.attendees.map((attendee) => {
                        const state = attendanceState[attendee.bookingId] ?? {
                          status: attendee.attendanceStatus,
                          notes: attendee.attendanceNotes,
                          markedAt: attendee.markedAt,
                        };
                        const bookingMsg =
                          feedback[`booking-${attendee.bookingId}`];
                        const isCancelled =
                          attendee.bookingStatus === "cancelled";

                        return (
                          <div
                            key={attendee.bookingId}
                            className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[var(--text-primary)]">
                                  {attendee.studentName}
                                </p>
                                <p className="text-[11px] text-[var(--text-muted)]">
                                  حالة الحجز: {isCancelled ? "ملغى" : "مؤكد"}
                                  {state.markedAt
                                    ? ` • آخر تحديث: ${new Date(
                                        state.markedAt
                                      ).toLocaleDateString("ar-EG")}`
                                    : ""}
                                </p>
                              </div>

                              {!isCancelled && (
                                <div
                                  role="group"
                                  aria-label={`حالة حضور ${attendee.studentName}`}
                                  className="flex flex-wrap gap-1.5"
                                >
                                  {(
                                    [
                                      "present",
                                      "absent",
                                      "excused",
                                      "pending",
                                    ] as const
                                  ).map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={isPending}
                                      onClick={() =>
                                        handleSaveAttendance(
                                          session.id,
                                          attendee.bookingId,
                                          st
                                        )
                                      }
                                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                        state.status === st
                                          ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                                          : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-gold)]"
                                      }`}
                                    >
                                      {ATTENDANCE_LABELS[st]}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            {!isCancelled && (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={state.notes}
                                  onChange={(e) =>
                                    setAttendanceState((prev) => ({
                                      ...prev,
                                      [attendee.bookingId]: {
                                        ...state,
                                        notes: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="ملاحظة خاصة بالطالب في هذه الحلقة..."
                                  aria-label={`ملاحظة حضور ${attendee.studentName}`}
                                  className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-gold)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleSaveAttendance(
                                      session.id,
                                      attendee.bookingId
                                    )
                                  }
                                  className="rounded-lg border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] disabled:opacity-50"
                                >
                                  حفظ الملاحظة
                                </button>
                              </div>
                            )}

                            {bookingMsg && (
                              <p
                                className={`text-xs ${
                                  bookingMsg.type === "success"
                                    ? "text-emerald-700 dark:text-emerald-300"
                                    : "text-rose-700 dark:text-rose-300"
                                }`}
                              >
                                {bookingMsg.message}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
