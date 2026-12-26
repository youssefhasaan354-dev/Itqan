"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, ChevronDown, ChevronUp, Users } from "lucide-react";
import type { TeacherCourseDetailRow } from "@/lib/teacher/teacher-data";

interface TeacherCoursesClientProps {
  courses: TeacherCourseDetailRow[];
}

const COURSE_STATUS_LABELS: Record<string, string> = {
  published: "منشورة",
  draft: "مسودة",
  archived: "مؤرشفة",
};

export function TeacherCoursesClient({ courses }: TeacherCoursesClientProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (courses.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 text-center text-sm text-[var(--text-muted)]">
        لا توجد دورات مسندة إليك حالياً.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {courses.map((course) => {
        const isOpen = Boolean(expanded[course.id]);
        return (
          <article
            key={course.id}
            className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <BookOpen
                    className="h-4 w-4 text-[var(--accent-gold)]"
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    {course.titleAr}
                  </h2>
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    {COURSE_STATUS_LABELS[course.status] ?? course.status}
                  </span>
                  <span className="rounded-full border border-[var(--border-gold)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                    {course.isFree ? "مجانية" : "مدفوعة"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  <span dir="ltr">/{course.slug}</span> • {course.modulesCount}{" "}
                  محاور • {course.lessonsCount} درساً • إجمالي الدروس المكتملة:{" "}
                  {course.completedLessonsTotal}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
                  <Users
                    className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>{course.activeStudentsCount} طالب نشط</span>
                </span>

                {course.status === "published" && (
                  <Link
                    href={`/courses/${course.slug}`}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium hover:border-[var(--border-gold)]"
                  >
                    عرض الصفحة العامة
                  </Link>
                )}

                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setExpanded((prev) => ({
                      ...prev,
                      [course.id]: !isOpen,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-95"
                >
                  <span>{isOpen ? "إخفاء المنهج" : "عرض المنهج"}</span>
                  {isOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                {course.modules.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    لم تُضف محاور أو دروس لهذه الدورة بعد.
                  </p>
                ) : (
                  course.modules.map((mod) => (
                    <div
                      key={mod.id}
                      className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
                    >
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {mod.titleAr} ({mod.lessons.length})
                      </h3>
                      {mod.lessons.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)]">
                          لا توجد دروس في هذا المحور.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {mod.lessons.map((lesson) => (
                            <li
                              key={lesson.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                            >
                              <span className="font-medium text-[var(--text-primary)]">
                                {lesson.titleAr}
                              </span>
                              <span className="text-[var(--text-muted)]">
                                {lesson.lessonType} •{" "}
                                {COURSE_STATUS_LABELS[lesson.status] ??
                                  lesson.status}
                                {lesson.isFreePreview ? " • معاينة مجانية" : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
