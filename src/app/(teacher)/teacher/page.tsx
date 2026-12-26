import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "بوابة المعلم",
};
import { redirect } from "next/navigation";
import { BookOpen, Users, Video } from "lucide-react";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { isVisibilityEnabled } from "@/config/site";
import type { HifzTimestampNote } from "@/features/hifz/hifz-client";
import {
  TeacherHifzSection,
  type TeacherAssignmentRow,
  type TeacherPendingRecitationItem,
  type TeacherStudentOption,
} from "@/features/hifz/teacher-hifz-section";
import { getAuthSessionContext } from "@/lib/auth/session";
import type { RecitationGrade } from "@/lib/hifz/spaced-review";
import { getTeacherAccessibleStudentIds } from "@/lib/hifz/teacher-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function TeacherWorkspacePage() {
  const ctx = await getAuthSessionContext();
  if (!ctx) {
    redirect("/login?redirect=/teacher");
  }

  if (
    !ctx.effectiveUser.isTeacher &&
    ctx.effectiveUser.roleSlug !== "super_admin"
  ) {
    redirect("/dashboard");
  }

  const [supabase, siteConfig] = await Promise.all([
    createSupabaseServerClient(),
    getSiteConfig(),
  ]);
  const teacherId = ctx.effectiveUser.userId;
  const hifzTrackerEnabled = isVisibilityEnabled(
    siteConfig,
    "module_hifz_tracker"
  );
  const moduleTeacherAreaEnabled = isVisibilityEnabled(
    siteConfig,
    "module_teacher_area"
  );

  // Uses RLS-scoped user client: teachers see ONLY their own courses, sessions, and enrolled students.
  const [
    coursesRes,
    sessionsRes,
    studentsRes,
    hifzAssignmentsRes,
    recitationsRes,
    surahsRes,
  ] = supabase
    ? await Promise.all([
        supabase
          .from("courses")
          .select("id, slug, title_ar, status")
          .eq("teacher_id", teacherId)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false }),
        supabase
          .from("live_sessions")
          .select("id, title_ar, starts_at, ends_at, status, meeting_provider")
          .eq("teacher_id", teacherId)
          .is("deleted_at", null)
          .order("starts_at", { ascending: false })
          .limit(50),
        supabase.rpc("get_teacher_enrolled_students"),
        hifzTrackerEnabled
          ? supabase
              .from("hifz_assignments")
              .select("*")
              .eq("teacher_id", teacherId)
              .is("deleted_at", null)
              .order("created_at", { ascending: false })
              .limit(100)
          : Promise.resolve({ data: [] }),
        hifzTrackerEnabled
          ? supabase
              .from("recitation_submissions")
              .select("*")
              .eq("teacher_id", teacherId)
              .is("deleted_at", null)
              .order("created_at", { ascending: true })
              .limit(100)
          : Promise.resolve({ data: [] }),
        hifzTrackerEnabled
          ? supabase
              .from("surahs")
              .select("number, name_ar")
              .order("number", { ascending: true })
          : Promise.resolve({ data: [] }),
      ])
    : [
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
      ];

  const courses = coursesRes.data ?? [];
  const sessions = sessionsRes.data ?? [];
  const students = studentsRes.data ?? [];
  const surahNameMap = new Map(
    (surahsRes.data ?? []).map((s) => [s.number, s.name_ar])
  );
  const admin = createSupabaseAdminClient();
  const accessibleStudentIds = await getTeacherAccessibleStudentIds(
    admin,
    teacherId
  );
  const accessibleSet = new Set(accessibleStudentIds);

  const studentOptionsMap = new Map<string, TeacherStudentOption>();
  for (const st of students) {
    if (st.student_id && st.student_name && accessibleSet.has(st.student_id)) {
      studentOptionsMap.set(st.student_id, {
        id: st.student_id,
        fullName: st.student_name,
      });
    }
  }
  const missingStudentIds = accessibleStudentIds.filter(
    (sid) => !studentOptionsMap.has(sid)
  );
  if (missingStudentIds.length > 0 && hifzTrackerEnabled) {
    const { data: extraProfiles } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", missingStudentIds)
      .is("deleted_at", null);
    for (const p of extraProfiles ?? []) {
      studentOptionsMap.set(p.id, { id: p.id, fullName: p.full_name });
    }
  }
  const assignmentStreakMap = new Map<string, number>();
  const teacherAssignments: TeacherAssignmentRow[] = (
    hifzAssignmentsRes.data ?? []
  ).map((a) => {
    assignmentStreakMap.set(a.id, a.consecutive_excellent ?? 0);
    return {
      id: a.id,
      studentId: a.student_id,
      studentName: studentOptionsMap.get(a.student_id)?.fullName ?? "طالب مكلّف",
      teacherName: ctx.effectiveUser.fullName,
      assignmentType: a.assignment_type,
      fromSurah: a.from_surah,
      fromSurahNameAr: surahNameMap.get(a.from_surah) ?? `سورة ${a.from_surah}`,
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
  });

  const teacherSubmissions: TeacherPendingRecitationItem[] = (
    recitationsRes.data ?? []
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
      studentName: studentOptionsMap.get(r.student_id)?.fullName ?? "طالب مسلّم",
      teacherName: ctx.effectiveUser.fullName,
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
        ? (assignmentStreakMap.get(r.assignment_id) ?? 0)
        : 0,
    };
  });

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <TeacherShell
        teacherName={ctx.effectiveUser.fullName}
        activeTab="overview"
        moduleTeacherAreaEnabled={moduleTeacherAreaEnabled}
        subtitle="تعرض هذه المساحة دوراتك وحلقاتك وطلابك المسجلين معك أو المسندين إليك فقط."
      />

      {moduleTeacherAreaEnabled && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/teacher/students"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs transition-colors hover:border-[var(--border-gold)]"
          >
            <p className="font-bold text-[var(--text-primary)]">ملخص طلابي</p>
            <p className="mt-1 text-[var(--text-muted)]">
              التقدم في الدورات، الاختبارات، الحفظ، والحضور.
            </p>
          </Link>
          <Link
            href="/teacher/recitations"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs transition-colors hover:border-[var(--border-gold)]"
          >
            <p className="font-bold text-[var(--text-primary)]">
              مراجعة التلاوات والأوراد
            </p>
            <p className="mt-1 text-[var(--text-muted)]">
              طابور المراجعة مرتباً بالأقدم انتظاراً وتكليف الأوراد.
            </p>
          </Link>
          <Link
            href="/teacher/sessions"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs transition-colors hover:border-[var(--border-gold)]"
          >
            <p className="font-bold text-[var(--text-primary)]">
              الحلقات والحضور
            </p>
            <p className="mt-1 text-[var(--text-muted)]">
              تسجيل حضور الطلاب وملاحظات كل حلقة.
            </p>
          </Link>
          <Link
            href="/teacher/courses"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs transition-colors hover:border-[var(--border-gold)]"
          >
            <p className="font-bold text-[var(--text-primary)]">إدارة دوراتي</p>
            <p className="mt-1 text-[var(--text-muted)]">
              تفاصيل المحاور والدروس وإحصائيات الإتمام.
            </p>
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="flex items-center gap-2">
            <BookOpen
              className="h-4 w-4 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold">
              دوراتي ({courses.length})
            </h2>
          </div>
          {courses.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
              لا توجد دورات مسندة لك بعد.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {courses.map((c) => (
                <li
                  key={c.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                >
                  <p className="font-semibold">{c.title_ar}</p>
                  <p className="mt-0.5 text-[var(--text-muted)]">
                    /{c.slug} • {c.status}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="flex items-center gap-2">
            <Video
              className="h-4 w-4 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold">
              حلقاتي المباشرة ({sessions.length})
            </h2>
          </div>
          {sessions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
              لا توجد حلقات مباشرة مجدولة لك بعد.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {sessions.map((s) => (
                <li
                  key={s.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                >
                  <p className="font-semibold">{s.title_ar}</p>
                  <p className="mt-0.5 text-[var(--text-muted)]">
                    {new Date(s.starts_at).toLocaleString("ar-EG")} • {s.status}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="flex items-center gap-2">
            <Users
              className="h-4 w-4 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold">
              طلابي المسجلون ({students.length})
            </h2>
          </div>
          {students.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
              لا يوجد طلاب مسجلون في دوراتك حالياً.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {students.map((st) => (
                <li
                  key={st.enrollment_id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                >
                  <p className="font-semibold">{st.student_name}</p>
                  <p className="mt-0.5 text-[var(--text-muted)]">
                    {st.course_title_ar} • الدروس المكتملة:{" "}
                    {st.completed_lessons_count}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {hifzTrackerEnabled && (
        <TeacherHifzSection
          students={Array.from(studentOptionsMap.values())}
          assignments={teacherAssignments}
          submissions={teacherSubmissions}
        />
      )}
    </div>
  );
}
