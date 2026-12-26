"use client";

import Link from "next/link";
import {
  Award,
  BookOpen,
  Bookmark,
  CalendarClock,
  Flame,
  PlayCircle,
  Target,
} from "lucide-react";
import { useState, useTransition } from "react";
import { signOutAction } from "@/app/(auth)/actions";
import {
  toggleCertificateNameVisibilityAction,
  updateDailyGoalAction,
} from "@/features/learn/learn-actions";
import { formatDigits } from "@/lib/numerals";

export interface DashboardCourseItem {
  courseId: string;
  slug: string;
  titleAr: string;
  totalLessons: number;
  completedLessons: number;
  resumeLessonId: string | null;
  resumeLessonTitle: string | null;
  certificateCode: string | null;
  certificateHideName: boolean;
}

export interface DashboardSessionItem {
  id: string;
  titleAr: string;
  startsAt: string;
  status: string;
  courseTitle: string | null;
}

export interface DashboardBookmarkItem {
  id: string;
  lessonId: string;
  courseSlug: string;
  labelAr: string;
}

function ProgressRing({
  percentage,
  size = 64,
  strokeWidth = 6,
  label,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label: string;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-[11px] font-bold text-[var(--text-primary)]">
        {label}
      </span>
    </div>
  );
}

export function StudentDashboardClient({
  fullName,
  streakCount,
  initialDailyGoalMinutes,
  studiedMinutesToday,
  continueCourse,
  courses,
  upcomingSessions,
  bookmarks,
  liveSessionsEnabled = false,
  onlinePaymentsEnabled = false,
  showProfileLink = false,
  showNotificationsLink = false,
  showCertificatesLink = false,
  hifzTrackerEnabled = false,
}: {
  fullName: string;
  streakCount: number;
  initialDailyGoalMinutes: number;
  studiedMinutesToday: number;
  continueCourse: DashboardCourseItem | null;
  courses: DashboardCourseItem[];
  upcomingSessions: DashboardSessionItem[];
  bookmarks: DashboardBookmarkItem[];
  liveSessionsEnabled?: boolean;
  onlinePaymentsEnabled?: boolean;
  showProfileLink?: boolean;
  showNotificationsLink?: boolean;
  showCertificatesLink?: boolean;
  hifzTrackerEnabled?: boolean;
}) {
  const [dailyGoal, setDailyGoal] = useState(initialDailyGoalMinutes);
  const [goalInput, setGoalInput] = useState(String(initialDailyGoalMinutes));
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalFeedback, setGoalFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const dailyPct =
    dailyGoal > 0
      ? Math.min(100, Math.round((studiedMinutesToday / dailyGoal) * 100))
      : 0;

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 sm:p-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            أهلاً بك{fullName ? `، ${fullName}` : ""}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {liveSessionsEnabled
              ? "تابع رحلتك التعليمية، وراقب تقدمك وهدفك اليومي وحلقاتك المباشرة."
              : "تابع رحلتك التعليمية في الدورات المسجلة وراقب تقدمك وهدفك اليومي."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/courses"
            className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            تصفح الدورات
          </Link>
          {showProfileLink && (
            <Link
              href="/profile"
              className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
            >
              الملف الشخصي
            </Link>
          )}
          {showNotificationsLink && (
            <Link
              href="/notifications"
              className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
            >
              الإشعارات
            </Link>
          )}
          {showCertificatesLink && (
            <Link
              href="/certificates"
              className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
            >
              الشهادات
            </Link>
          )}
          {hifzTrackerEnabled && (
            <Link
              href="/hifz"
              className="rounded-full border border-[var(--border-gold)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold)] hover:bg-[var(--bg-secondary)]"
            >
              الحفظ والمراجعة
            </Link>
          )}
          {liveSessionsEnabled && (
            <Link
              href="/sessions"
              className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
            >
              الحلقات المباشرة
            </Link>
          )}
          {onlinePaymentsEnabled && (
            <Link
              href="/orders"
              className="rounded-full border border-[var(--border-gold)] px-5 py-2 text-xs font-semibold text-[var(--accent-gold)]"
            >
              طلباتي
            </Link>
          )}
          <form action={signOutAction}>
            <button
              type="submit"
              className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)]"
            >
              تسجيل الخروج
            </button>
          </form>
        </div>
      </div>

      {/* Top Metrics Row: Continue Learning + Streak + Daily Goal */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 md:col-span-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            <span>متابعة التعلم من حيث توقفت</span>
          </div>

          {continueCourse && continueCourse.resumeLessonId ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  {continueCourse.titleAr}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  الدرس التالي:{" "}
                  {continueCourse.resumeLessonTitle ?? "متابعة الدرس"} •{" "}
                  {formatDigits(continueCourse.completedLessons)} من{" "}
                  {formatDigits(continueCourse.totalLessons)} درس مكتمل
                </p>
              </div>
              <Link
                href={`/learn/${continueCourse.slug}/${continueCourse.resumeLessonId}`}
                className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
              >
                متابعة الدرس الآن
              </Link>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-muted)]">
                لم تسجّل في أي دورة بعد. استكشف مسارات القرآن والتجويد وابدأ أول
                درس.
              </p>
              <Link
                href="/courses"
                className="rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold)]"
              >
                استكشاف الدورات
              </Link>
            </div>
          )}
        </div>

        {/* Streak & Daily Goal */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Flame className="h-4 w-4 text-amber-500" aria-hidden="true" />
                <span>سلسلة الالتزام</span>
              </div>
              <p className="font-display text-2xl font-bold text-[var(--text-primary)]">
                {formatDigits(streakCount)} يوم
              </p>
              <div className="flex items-center gap-1.5 pt-1 text-[11px] text-[var(--text-muted)]">
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  الهدف اليومي: {formatDigits(studiedMinutesToday)} /{" "}
                  {formatDigits(dailyGoal)} د
                </span>
              </div>
            </div>

            <ProgressRing
              percentage={dailyPct}
              size={68}
              label={`${formatDigits(dailyPct)}%`}
            />
          </div>

          {editingGoal ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                startTransition(async () => {
                  const res = await updateDailyGoalAction({
                    dailyGoalMinutes: Number(goalInput),
                  });
                  if (!res.ok) {
                    setGoalFeedback(res.error);
                    return;
                  }
                  setDailyGoal(res.data.dailyGoalMinutes);
                  setEditingGoal(false);
                  setGoalFeedback(res.message);
                });
              }}
              className="flex items-center gap-2 text-xs"
            >
              <input
                type="number"
                min={5}
                max={240}
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1"
              />
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-[var(--accent-primary)] px-3 py-1 font-semibold text-[var(--accent-primary-fg)]"
              >
                حفظ
              </button>
              <button
                type="button"
                onClick={() => setEditingGoal(false)}
                className="text-[var(--text-muted)]"
              >
                إلغاء
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingGoal(true)}
              className="self-start text-[11px] font-medium text-[var(--accent-gold)] hover:underline"
            >
              تعديل الهدف اليومي
            </button>
          )}
          {goalFeedback && (
            <p className="text-[11px] text-[var(--text-muted)]">
              {goalFeedback}
            </p>
          )}
        </div>
      </div>

      {/* Enrolled Courses Grid with Progress Rings */}
      <div className="space-y-3">
        <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
          <BookOpen
            className="h-5 w-5 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span>دوراتي المسجّلة ({formatDigits(courses.length)})</span>
        </h2>

        {courses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 text-center text-xs text-[var(--text-muted)]">
            لا توجد اشتراكات نشطة في الدورات حالياً.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => {
              const pct =
                course.totalLessons > 0
                  ? Math.round(
                      (course.completedLessons / course.totalLessons) * 100
                    )
                  : 0;
              return (
                <div
                  key={course.courseId}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                        {course.titleAr}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">
                        {formatDigits(course.completedLessons)} من{" "}
                        {formatDigits(course.totalLessons)} دروس مكتملة
                      </p>
                    </div>
                    <ProgressRing
                      percentage={pct}
                      size={56}
                      strokeWidth={5}
                      label={`${formatDigits(pct)}%`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {course.resumeLessonId && (
                      <Link
                        href={`/learn/${course.slug}/${course.resumeLessonId}`}
                        className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
                      >
                        {pct > 0 ? "متابعة التعلم" : "ابدأ التعلم"}
                      </Link>
                    )}
                    {course.certificateCode && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/certificates/${course.certificateCode}`}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-2 text-xs font-semibold text-[var(--status-success-text)]"
                        >
                          <Award className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>الشهادة</span>
                        </Link>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            startTransition(async () => {
                              const nextHide = !course.certificateHideName;
                              const res =
                                await toggleCertificateNameVisibilityAction({
                                  courseId: course.courseId,
                                  hideName: nextHide,
                                });
                              if (res.ok) {
                                setGoalFeedback(res.message);
                              } else {
                                setGoalFeedback(res.error);
                              }
                            });
                          }}
                          className="rounded-xl border border-[var(--border-subtle)] px-2.5 py-2 text-[11px] text-[var(--text-muted)] hover:border-[var(--border-gold)]"
                        >
                          {course.certificateHideName
                            ? "إظهار اسمي بالشهادة"
                            : "إخفاء اسمي بالشهادة"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Row: Bookmarks (+ Upcoming Live Sessions ONLY when enabled) */}
      <div
        className={`grid gap-6 ${liveSessionsEnabled ? "md:grid-cols-2" : ""}`}
      >
        {liveSessionsEnabled && (
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display flex items-center gap-2 text-base font-bold">
                <CalendarClock
                  className="h-4 w-4 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <span>الحلقات المباشرة القادمة</span>
              </h2>
              <Link
                href="/live-sessions"
                className="text-xs text-[var(--accent-gold)] hover:underline"
              >
                عرض الكل
              </Link>
            </div>

            {upcomingSessions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                لا توجد حلقات مباشرة قادمة لدوراتك أو حجوزاتك حالياً.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {upcomingSessions.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {s.titleAr}
                      </p>
                      {s.courseTitle && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {s.courseTitle}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--accent-gold)]">
                      {new Date(s.startsAt).toLocaleString("ar-EG", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display flex items-center gap-2 text-base font-bold">
            <Bookmark
              className="h-4 w-4 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>الدروس المحفوظة بالعلامات المرجعية</span>
          </h2>

          {bookmarks.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              لم تحفظ أي دروس في العلامات المرجعية بعد.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {bookmarks.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/learn/${b.courseSlug}/${b.lessonId}`}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 hover:border-[var(--border-gold)]"
                  >
                    <span className="font-semibold">{b.labelAr}</span>
                    <span className="text-[var(--accent-gold)]">فتح ←</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
