import type { Metadata } from "next";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { TeacherStudentsClient } from "@/features/teacher/teacher-students-client";
import {
  loadTeacherScopedStudentsSummary,
  requireTeacherRouteContext,
} from "@/lib/teacher/teacher-data";

export const metadata: Metadata = {
  title: "طلابي | بوابة المعلم",
};

export const dynamic = "force-dynamic";

export default async function TeacherStudentsPage() {
  const { ctx, teacherId, moduleTeacherAreaEnabled } =
    await requireTeacherRouteContext("/teacher/students", true);

  const students = await loadTeacherScopedStudentsSummary(teacherId);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <TeacherShell
        teacherName={ctx.effectiveUser.fullName}
        activeTab="students"
        moduleTeacherAreaEnabled={moduleTeacherAreaEnabled}
        subtitle="متابعة تقدم طلابك المسجلين في دوراتك أو المسندين إليك دون عرض أي بيانات بريدية."
      />

      <TeacherStudentsClient students={students} />
    </div>
  );
}
