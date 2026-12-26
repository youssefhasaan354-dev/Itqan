import "server-only";

import { notFound, redirect } from "next/navigation";
import { isVisibilityEnabled } from "@/config/site";
import type { HifzTimestampNote } from "@/features/hifz/hifz-client";
import type {
  TeacherAssignmentRow,
  TeacherPendingRecitationItem,
  TeacherStudentOption,
} from "@/features/hifz/teacher-hifz-section";
import {
  getAuthSessionContext,
  type AuthSessionContext,
} from "@/lib/auth/session";
import type { RecitationGrade } from "@/lib/hifz/spaced-review";
import { getTeacherAccessibleStudentIds } from "@/lib/hifz/teacher-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export interface TeacherScopedStudentSummary {
  studentId: string;
  studentName: string;
  courses: Array<{
    courseId: string;
    courseTitle: string;
    completedLessons: number;
    totalLessons: number;
  }>;
  quizAttemptsCount: number;
  quizPassedCount: number;
  averageQuizScore: number | null;
  hifzTotalCount: number;
  hifzApprovedCount: number;
  nextReviewDate: string | null;
  presentSessionsCount: number;
  totalBookedSessionsCount: number;
}

export interface TeacherSessionAttendanceRow {
  bookingId: string;
  studentId: string;
  studentName: string;
  bookingStatus: string;
  attendanceStatus: "pending" | "present" | "absent" | "excused";
  attendanceNotes: string;
  markedAt: string | null;
}

export interface TeacherSessionDetailRow {
  id: string;
  titleAr: string;
  courseTitle: string | null;
  startsAt: string;
  endsAt: string;
  status: string;
  teacherSessionNotes: string;
  attendees: TeacherSessionAttendanceRow[];
}

export interface TeacherCourseDetailRow {
  id: string;
  slug: string;
  titleAr: string;
  status: string;
  isFree: boolean;
  modulesCount: number;
  lessonsCount: number;
  activeStudentsCount: number;
  completedLessonsTotal: number;
  modules: Array<{
    id: string;
    titleAr: string;
    lessons: Array<{
      id: string;
      titleAr: string;
      lessonType: string;
      status: string;
      isFreePreview: boolean;
    }>;
  }>;
}

export async function requireTeacherRouteContext(
  redirectPath: string,
  requireExpandedModule: boolean
): Promise<{
  ctx: AuthSessionContext;
  teacherId: string;
  hifzTrackerEnabled: boolean;
  moduleTeacherAreaEnabled: boolean;
  liveSessionsEnabled: boolean;
}> {
  const [ctx, siteConfig] = await Promise.all([
    getAuthSessionContext(),
    getSiteConfig(),
  ]);

  if (!ctx) {
    redirect(`/login?redirect=${encodeURIComponent(redirectPath)}`);
  }

  if (
    !ctx.effectiveUser.isTeacher &&
    ctx.effectiveUser.roleSlug !== "super_admin"
  ) {
    redirect("/dashboard");
  }

  const moduleTeacherAreaEnabled = isVisibilityEnabled(
    siteConfig,
    "module_teacher_area"
  );
  if (requireExpandedModule && !moduleTeacherAreaEnabled) {
    notFound();
  }

  return {
    ctx,
    teacherId: ctx.effectiveUser.userId,
    hifzTrackerEnabled: isVisibilityEnabled(siteConfig, "module_hifz_tracker"),
    moduleTeacherAreaEnabled,
    liveSessionsEnabled: isVisibilityEnabled(
      siteConfig,
      "live_sessions_enabled"
    ),
  };
}

/**
 * Loads strict teacher-scoped student summaries: ONLY active students enrolled in this teacher's
 * non-deleted courses OR actively assigned in `teacher_student_assignments`. Zero PII (no emails).
 */
export async function loadTeacherScopedStudentsSummary(
  teacherId: string
): Promise<TeacherScopedStudentSummary[]> {
  const admin = createSupabaseAdminClient();
  const accessibleIds = await getTeacherAccessibleStudentIds(admin, teacherId);
  if (accessibleIds.length === 0) return [];

  const [
    profilesRes,
    coursesRes,
    lessonsRes,
    enrollmentsRes,
    hifzRes,
    sessionsRes,
    quizzesRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("id, full_name")
      .in("id", accessibleIds)
      .is("deleted_at", null),
    admin
      .from("courses")
      .select("id, title_ar")
      .eq("teacher_id", teacherId)
      .is("deleted_at", null),
    admin.from("lessons").select("id, course_id").is("deleted_at", null),
    admin
      .from("enrollments")
      .select("user_id, course_id, expires_at")
      .in("user_id", accessibleIds)
      .eq("status", "active")
      .is("deleted_at", null),
    admin
      .from("hifz_assignments")
      .select("id, student_id, status, next_review_date")
      .eq("teacher_id", teacherId)
      .in("student_id", accessibleIds)
      .is("deleted_at", null),
    admin
      .from("live_sessions")
      .select("id")
      .eq("teacher_id", teacherId)
      .is("deleted_at", null),
    admin.from("quizzes").select("id, course_id").is("deleted_at", null),
  ]);

  const teacherCourses = coursesRes.data ?? [];
  const teacherCourseIdSet = new Set(teacherCourses.map((c) => c.id));
  const courseTitleMap = new Map(teacherCourses.map((c) => [c.id, c.title_ar]));

  const lessonCountByCourse = new Map<string, number>();
  for (const l of lessonsRes.data ?? []) {
    if (!teacherCourseIdSet.has(l.course_id)) continue;
    lessonCountByCourse.set(
      l.course_id,
      (lessonCountByCourse.get(l.course_id) ?? 0) + 1
    );
  }

  const teacherQuizIds = (quizzesRes.data ?? [])
    .filter((q) => teacherCourseIdSet.has(q.course_id))
    .map((q) => q.id);
  const teacherSessionIds = (sessionsRes.data ?? []).map((s) => s.id);
  const teacherCourseIdList = Array.from(teacherCourseIdSet);

  const [progressRes, attemptsRes, bookingsRes] = await Promise.all([
    teacherCourseIdList.length > 0
      ? admin
          .from("progress")
          .select("user_id, course_id, completed")
          .in("user_id", accessibleIds)
          .in("course_id", teacherCourseIdList)
          .eq("completed", true)
      : Promise.resolve({ data: [] }),
    teacherQuizIds.length > 0
      ? admin
          .from("attempts")
          .select("user_id, score_percentage, passed")
          .in("user_id", accessibleIds)
          .in("quiz_id", teacherQuizIds)
          .not("submitted_at", "is", null)
      : Promise.resolve({ data: [] }),
    teacherSessionIds.length > 0
      ? admin
          .from("bookings")
          .select("user_id, status, attendance_status")
          .in("user_id", accessibleIds)
          .in("session_id", teacherSessionIds)
          .in("status", ["confirmed", "attended"])
      : Promise.resolve({ data: [] }),
  ]);

  const nowMs = Date.now();
  return (profilesRes.data ?? [])
    .map((profile) => {
      const studentEnrollments = (enrollmentsRes.data ?? []).filter(
        (e) =>
          e.user_id === profile.id &&
          teacherCourseIdSet.has(e.course_id) &&
          (!e.expires_at || new Date(e.expires_at).getTime() > nowMs)
      );

      const courseSummaries = studentEnrollments.map((enr) => {
        const completedCount = (progressRes.data ?? []).filter(
          (p) => p.user_id === profile.id && p.course_id === enr.course_id
        ).length;
        return {
          courseId: enr.course_id,
          courseTitle: courseTitleMap.get(enr.course_id) ?? "دورة",
          completedLessons: completedCount,
          totalLessons: lessonCountByCourse.get(enr.course_id) ?? 0,
        };
      });

      const stuAttempts = (attemptsRes.data ?? []).filter(
        (a) => a.user_id === profile.id
      );
      const passedCount = stuAttempts.filter((a) => a.passed).length;
      const avgScore =
        stuAttempts.length > 0
          ? Math.round(
              stuAttempts.reduce(
                (acc, a) => acc + (a.score_percentage ?? 0),
                0
              ) / stuAttempts.length
            )
          : null;

      const stuHifz = (hifzRes.data ?? []).filter(
        (h) => h.student_id === profile.id
      );
      const hifzApprovedCount = stuHifz.filter(
        (h) => h.status === "approved"
      ).length;
      const sortedDates = stuHifz
        .map((h) => h.next_review_date)
        .filter((d): d is string => Boolean(d))
        .sort();

      const stuBookings = (bookingsRes.data ?? []).filter(
        (b) => b.user_id === profile.id
      );
      const presentCount = stuBookings.filter(
        (b) => b.attendance_status === "present"
      ).length;

      return {
        studentId: profile.id,
        studentName: profile.full_name,
        courses: courseSummaries,
        quizAttemptsCount: stuAttempts.length,
        quizPassedCount: passedCount,
        averageQuizScore: avgScore,
        hifzTotalCount: stuHifz.length,
        hifzApprovedCount,
        nextReviewDate: sortedDates[0] ?? null,
        presentSessionsCount: presentCount,
        totalBookedSessionsCount: stuBookings.length,
      };
    })
    .sort((a, b) => a.studentName.localeCompare(b.studentName, "ar"));
}

export async function loadTeacherRecitationsWorkspace(
  teacherId: string,
  teacherFullName: string
): Promise<{
  students: TeacherStudentOption[];
  assignments: TeacherAssignmentRow[];
  submissions: TeacherPendingRecitationItem[];
}> {
  const admin = createSupabaseAdminClient();
  const accessibleIds = await getTeacherAccessibleStudentIds(admin, teacherId);

  const [profilesRes, assignmentsRes, submissionsRes, surahsRes] =
    await Promise.all([
      accessibleIds.length > 0
        ? admin
            .from("profiles")
            .select("id, full_name")
            .in("id", accessibleIds)
            .is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      accessibleIds.length > 0
        ? admin
            .from("hifz_assignments")
            .select("*")
            .eq("teacher_id", teacherId)
            .in("student_id", accessibleIds)
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .limit(120)
        : Promise.resolve({ data: [] }),
      accessibleIds.length > 0
        ? admin
            .from("recitation_submissions")
            .select("*")
            .eq("teacher_id", teacherId)
            .in("student_id", accessibleIds)
            .is("deleted_at", null)
            .order("created_at", { ascending: true })
            .limit(120)
        : Promise.resolve({ data: [] }),
      admin
        .from("surahs")
        .select("number, name_ar")
        .order("number", { ascending: true }),
    ]);

  const students: TeacherStudentOption[] = (profilesRes.data ?? [])
    .map((p) => ({ id: p.id, fullName: p.full_name }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "ar"));

  const nameMap = new Map(students.map((s) => [s.id, s.fullName]));
  const surahNameMap = new Map(
    (surahsRes.data ?? []).map((s) => [s.number, s.name_ar])
  );
  const streakMap = new Map<string, number>();

  const assignments: TeacherAssignmentRow[] = (assignmentsRes.data ?? []).map(
    (a) => {
      streakMap.set(a.id, a.consecutive_excellent ?? 0);
      return {
        id: a.id,
        studentId: a.student_id,
        studentName: nameMap.get(a.student_id) ?? "طالب مكلّف",
        teacherName: teacherFullName,
        assignmentType: a.assignment_type,
        fromSurah: a.from_surah,
        fromSurahNameAr:
          surahNameMap.get(a.from_surah) ?? `سورة ${a.from_surah}`,
        fromAyah: a.from_ayah,
        toSurah: a.to_surah,
        toSurahNameAr: surahNameMap.get(a.to_surah) ?? `سورة ${a.to_surah}`,
        toAyah: a.to_ayah,
        dueDate: a.due_date,
        nextReviewDate: a.next_review_date,
        status: a.status,
        teacherNotes: a.teacher_notes ?? "",
        consecutiveExcellent: a.consecutive_excellent ?? 0,
        createdAt: a.created_at,
      };
    }
  );

  const submissions: TeacherPendingRecitationItem[] = (
    submissionsRes.data ?? []
  ).map((r) => {
    const rawNotes = Array.isArray(r.teacher_feedback_notes)
      ? r.teacher_feedback_notes
      : [];
    const parsedNotes: HifzTimestampNote[] = [];
    for (const item of rawNotes) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const n = item as Record<string, unknown>;
      parsedNotes.push({
        id: typeof n.id === "string" ? n.id : "",
        type: n.type === "voice" ? "voice" : "text",
        timestampSec: typeof n.timestampSec === "number" ? n.timestampSec : 0,
        ayahNumber: typeof n.ayahNumber === "number" ? n.ayahNumber : null,
        text: typeof n.text === "string" ? n.text : "",
        voiceMediaId:
          typeof n.voiceMediaId === "string" ? n.voiceMediaId : null,
        createdAt: typeof n.createdAt === "string" ? n.createdAt : r.created_at,
      });
    }

    return {
      id: r.id,
      assignmentId: r.assignment_id,
      studentId: r.student_id,
      studentName: nameMap.get(r.student_id) ?? "طالب مسلّم",
      teacherName: teacherFullName,
      surahNumber: r.surah_number,
      surahNameAr: surahNameMap.get(r.surah_number) ?? `سورة ${r.surah_number}`,
      fromAyah: r.from_ayah,
      toAyah: r.to_ayah,
      hasAudio: Boolean(r.audio_media_id) && !r.audio_deleted_at,
      audioDeletedAt: r.audio_deleted_at,
      durationSeconds: r.duration_seconds ?? 0,
      sizeBytes: r.size_bytes ?? 0,
      mimeType: r.mime_type ?? null,
      studentNotes: r.student_notes ?? "",
      teacherFeedback: r.teacher_feedback ?? "",
      teacherNotes: parsedNotes,
      grade: (r.grade as RecitationGrade | null) ?? null,
      status: r.status,
      reviewedAt: r.reviewed_at,
      createdAt: r.created_at,
      consecutiveExcellent: r.assignment_id
        ? (streakMap.get(r.assignment_id) ?? 0)
        : 0,
    };
  });

  return { students, assignments, submissions };
}

export async function loadTeacherSessionsDetail(
  teacherId: string
): Promise<TeacherSessionDetailRow[]> {
  const admin = createSupabaseAdminClient();
  const [sessionsRes, accessibleIds] = await Promise.all([
    admin
      .from("live_sessions")
      .select(
        "id, title_ar, course_id, starts_at, ends_at, status, teacher_session_notes"
      )
      .eq("teacher_id", teacherId)
      .is("deleted_at", null)
      .order("starts_at", { ascending: false })
      .limit(50),
    getTeacherAccessibleStudentIds(admin, teacherId),
  ]);

  const sessions = sessionsRes.data ?? [];
  if (sessions.length === 0) return [];

  const sessionIds = sessions.map((s) => s.id);
  const courseIds = Array.from(
    new Set(
      sessions.map((s) => s.course_id).filter((id): id is string => Boolean(id))
    )
  );
  const accessibleSet = new Set(accessibleIds);

  const [coursesRes, bookingsRes] = await Promise.all([
    courseIds.length > 0
      ? admin.from("courses").select("id, title_ar").in("id", courseIds)
      : Promise.resolve({ data: [] }),
    admin
      .from("bookings")
      .select(
        "id, session_id, user_id, status, attendance_status, attendance_notes, attendance_marked_at"
      )
      .in("session_id", sessionIds)
      .in("status", ["confirmed", "attended"]),
  ]);

  const courseMap = new Map(
    (coursesRes.data ?? []).map((c) => [c.id, c.title_ar])
  );
  const confirmedBookings = (bookingsRes.data ?? []).filter((b) => {
    const sess = sessions.find((s) => s.id === b.session_id);
    // If session belongs to a course, keep strict active-relationship scope
    if (sess?.course_id) {
      return accessibleSet.has(b.user_id);
    }
    return true;
  });

  const bookedUserIds = Array.from(
    new Set(confirmedBookings.map((b) => b.user_id))
  );
  const { data: studentProfiles } =
    bookedUserIds.length > 0
      ? await admin
          .from("profiles")
          .select("id, full_name")
          .in("id", bookedUserIds)
          .is("deleted_at", null)
      : { data: [] };

  const studentNameMap = new Map(
    (studentProfiles ?? []).map((p) => [p.id, p.full_name])
  );

  return sessions.map((s) => ({
    id: s.id,
    titleAr: s.title_ar,
    courseTitle: s.course_id ? (courseMap.get(s.course_id) ?? null) : null,
    startsAt: s.starts_at,
    endsAt: s.ends_at,
    status: s.status,
    teacherSessionNotes: s.teacher_session_notes ?? "",
    attendees: confirmedBookings
      .filter((b) => b.session_id === s.id)
      .map((b) => ({
        bookingId: b.id,
        studentId: b.user_id,
        studentName: studentNameMap.get(b.user_id) ?? "طالب مسجل",
        bookingStatus: b.status,
        attendanceStatus: b.attendance_status,
        attendanceNotes: b.attendance_notes ?? "",
        markedAt: b.attendance_marked_at,
      })),
  }));
}

export async function loadTeacherCoursesDetail(
  teacherId: string
): Promise<TeacherCourseDetailRow[]> {
  const admin = createSupabaseAdminClient();
  const { data: courses } = await admin
    .from("courses")
    .select("id, slug, title_ar, status, is_free")
    .eq("teacher_id", teacherId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  const list = courses ?? [];
  if (list.length === 0) return [];

  const courseIds = list.map((c) => c.id);
  const [modulesRes, lessonsRes, enrollmentsRes, progressRes] =
    await Promise.all([
      admin
        .from("modules")
        .select("id, course_id, title_ar, sort_order")
        .in("course_id", courseIds)
        .is("deleted_at", null)
        .order("sort_order", { ascending: true }),
      admin
        .from("lessons")
        .select(
          "id, course_id, module_id, title_ar, lesson_type, status, is_free_preview, sort_order"
        )
        .in("course_id", courseIds)
        .is("deleted_at", null)
        .order("sort_order", { ascending: true }),
      admin
        .from("enrollments")
        .select("id, course_id, expires_at")
        .in("course_id", courseIds)
        .eq("status", "active")
        .is("deleted_at", null),
      admin
        .from("progress")
        .select("id, course_id")
        .in("course_id", courseIds)
        .eq("completed", true),
    ]);

  const nowMs = Date.now();
  return list.map((course) => {
    const cModules = (modulesRes.data ?? []).filter(
      (m) => m.course_id === course.id
    );
    const cLessons = (lessonsRes.data ?? []).filter(
      (l) => l.course_id === course.id
    );
    const activeEnrCount = (enrollmentsRes.data ?? []).filter(
      (e) =>
        e.course_id === course.id &&
        (!e.expires_at || new Date(e.expires_at).getTime() > nowMs)
    ).length;
    const completedCount = (progressRes.data ?? []).filter(
      (p) => p.course_id === course.id
    ).length;

    return {
      id: course.id,
      slug: course.slug,
      titleAr: course.title_ar,
      status: course.status,
      isFree: course.is_free,
      modulesCount: cModules.length,
      lessonsCount: cLessons.length,
      activeStudentsCount: activeEnrCount,
      completedLessonsTotal: completedCount,
      modules: cModules.map((mod) => ({
        id: mod.id,
        titleAr: mod.title_ar,
        lessons: cLessons
          .filter((l) => l.module_id === mod.id)
          .map((l) => ({
            id: l.id,
            titleAr: l.title_ar,
            lessonType: l.lesson_type,
            status: l.status,
            isFreePreview: l.is_free_preview,
          })),
      })),
    };
  });
}
