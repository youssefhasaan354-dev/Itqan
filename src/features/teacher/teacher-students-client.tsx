"use client";

import { useMemo, useState } from "react";
import { Award, BookOpen, CalendarCheck, Search, Sparkles } from "lucide-react";
import type { TeacherScopedStudentSummary } from "@/lib/teacher/teacher-data";

interface TeacherStudentsClientProps {
  students: TeacherScopedStudentSummary[];
}

export function TeacherStudentsClient({
  students,
}: TeacherStudentsClientProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.courses.some((c) => c.courseTitle.toLowerCase().includes(q))
    );
  }, [students, query]);

  const totals = useMemo(() => {
    let totalCompletedLessons = 0;
    let totalAllLessons = 0;
    let totalPresent = 0;
    let totalBooked = 0;
    let withUpcomingReview = 0;

    for (const s of students) {
      for (const c of s.courses) {
        totalCompletedLessons += c.completedLessons;
        totalAllLessons += c.totalLessons;
      }
      totalPresent += s.presentSessionsCount;
      totalBooked += s.totalBookedSessionsCount;
      if (s.nextReviewDate) withUpcomingReview += 1;
    }

    const avgCompletion =
      totalAllLessons > 0
        ? Math.round((totalCompletedLessons / totalAllLessons) * 100)
        : 0;
    const attendanceRate =
      totalBooked > 0 ? Math.round((totalPresent / totalBooked) * 100) : null;

    return {
      totalStudents: students.length,
      avgCompletion,
      withUpcomingReview,
      attendanceRate,
    };
  }, [students]);

  return (
    <div className="space-y-6">
      <section
        aria-label="ملخص طلابي"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">طلابي النشطون</p>
          <p className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {totals.totalStudents}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">نسبة إنجاز الدروس</p>
          <p className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {totals.avgCompletion}%
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">
            طلاب لديهم مراجعة مجدولة
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {totals.withUpcomingReview}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">نسبة حضور الحلقات</p>
          <p className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {totals.attendanceRate !== null ? `${totals.attendanceRate}%` : "—"}
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative max-w-md min-w-[260px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم الطالب أو الدورة..."
            aria-label="بحث في طلابي"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 pr-10 pl-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-gold)] focus:outline-none"
          />
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          يعرض هذا التبويب الطلاب المرتبطين بدوراتك أو المسندين إليك فقط.
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 text-center text-sm text-[var(--text-muted)]">
          {students.length === 0
            ? "لا يوجد طلاب مسجلون في دوراتك أو مسندون إليك حالياً."
            : "لا توجد نتائج مطابقة لبحثك."}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((student) => (
            <article
              key={student.studentId}
              className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  {student.studentName}
                </h2>
                <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1 text-xs text-[var(--text-secondary)]">
                  {student.courses.length > 0
                    ? `${student.courses.length} دورة نشطة`
                    : "إشراف حفظ مباشر"}
                </span>
              </div>

              {student.courses.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <BookOpen
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>تقدم الدورات</span>
                  </div>
                  {student.courses.map((course) => {
                    const pct =
                      course.totalLessons > 0
                        ? Math.round(
                            (course.completedLessons / course.totalLessons) *
                              100
                          )
                        : 0;
                    return (
                      <div
                        key={course.courseId}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--text-primary)]">
                            {course.courseTitle}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {course.completedLessons} / {course.totalLessons} (
                            {pct}%)
                          </span>
                        </div>
                        <div
                          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]"
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid gap-2.5 text-xs sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
                  <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                    <Award
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>الاختبارات</span>
                  </div>
                  <p className="mt-1 font-semibold text-[var(--text-primary)]">
                    {student.quizAttemptsCount > 0
                      ? `${student.quizPassedCount}/${student.quizAttemptsCount} ناجح`
                      : "لا توجد محاولات"}
                  </p>
                  <p className="mt-0.5 text-[var(--text-muted)]">
                    {student.averageQuizScore !== null
                      ? `المتوسط: ${student.averageQuizScore}%`
                      : "—"}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
                  <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                    <Sparkles
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>الأوراد والحفظ</span>
                  </div>
                  <p className="mt-1 font-semibold text-[var(--text-primary)]">
                    {student.hifzApprovedCount} / {student.hifzTotalCount} مجاز
                  </p>
                  <p className="mt-0.5 text-[var(--text-muted)]">
                    {student.nextReviewDate
                      ? `المراجعة: ${student.nextReviewDate}`
                      : "لا توجد مراجعة مجدولة"}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
                  <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                    <CalendarCheck
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>حضور الحلقات</span>
                  </div>
                  <p className="mt-1 font-semibold text-[var(--text-primary)]">
                    {student.totalBookedSessionsCount > 0
                      ? `${student.presentSessionsCount} من ${student.totalBookedSessionsCount}`
                      : "لا توجد حجوزات"}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
