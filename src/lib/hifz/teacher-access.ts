import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

/**
 * Verifies whether a student currently has an active relationship with a teacher:
 * 1) Active, non-expired, non-deleted enrollment in any non-deleted course taught by `teacherId`, OR
 * 2) Active explicit `teacher_student_assignments` row linking `teacherId` and `studentId`.
 */
export async function hasActiveTeacherStudentRelationship(
  admin: SupabaseClient<Database>,
  teacherId: string,
  studentId: string
): Promise<boolean> {
  if (!teacherId || !studentId) return false;

  const [explicitRes, teacherCoursesRes] = await Promise.all([
    admin
      .from("teacher_student_assignments")
      .select("id")
      .eq("teacher_id", teacherId)
      .eq("student_id", studentId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle(),
    admin
      .from("courses")
      .select("id")
      .eq("teacher_id", teacherId)
      .is("deleted_at", null),
  ]);

  if (explicitRes.data?.id) {
    return true;
  }

  const courseIds = (teacherCoursesRes.data ?? []).map((c) => c.id);
  if (courseIds.length === 0) {
    return false;
  }

  const { data: enrRows } = await admin
    .from("enrollments")
    .select("id, expires_at")
    .eq("user_id", studentId)
    .eq("status", "active")
    .is("deleted_at", null)
    .in("course_id", courseIds);

  const nowMs = Date.now();
  return (enrRows ?? []).some(
    (e) => !e.expires_at || new Date(e.expires_at).getTime() > nowMs
  );
}

/**
 * Returns the exact deduplicated set of student IDs currently linked to a teacher
 * via active course enrollments OR active explicit `teacher_student_assignments`.
 */
export async function getTeacherAccessibleStudentIds(
  admin: SupabaseClient<Database>,
  teacherId: string
): Promise<string[]> {
  if (!teacherId) return [];

  const [explicitRes, coursesRes] = await Promise.all([
    admin
      .from("teacher_student_assignments")
      .select("student_id")
      .eq("teacher_id", teacherId)
      .eq("status", "active"),
    admin
      .from("courses")
      .select("id")
      .eq("teacher_id", teacherId)
      .is("deleted_at", null),
  ]);

  const studentSet = new Set<string>(
    (explicitRes.data ?? []).map((r) => r.student_id)
  );

  const courseIds = (coursesRes.data ?? []).map((c) => c.id);
  if (courseIds.length > 0) {
    const { data: enrRows } = await admin
      .from("enrollments")
      .select("user_id, expires_at")
      .eq("status", "active")
      .is("deleted_at", null)
      .in("course_id", courseIds);

    const nowMs = Date.now();
    for (const row of enrRows ?? []) {
      if (!row.expires_at || new Date(row.expires_at).getTime() > nowMs) {
        studentSet.add(row.user_id);
      }
    }
  }

  return Array.from(studentSet);
}
