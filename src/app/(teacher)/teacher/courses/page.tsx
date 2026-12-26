import type { Metadata } from "next";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { TeacherCoursesClient } from "@/features/teacher/teacher-courses-client";
import {
  loadTeacherCoursesDetail,
  requireTeacherRouteContext,
} from "@/lib/teacher/teacher-data";

export const metadata: Metadata = {
  title: "دوراتي | بوابة المعلم",
};

export const dynamic = "force-dynamic";

export default async function TeacherCoursesPage() {
  const { ctx, teacherId, moduleTeacherAreaEnabled } =
    await requireTeacherRouteContext("/teacher/courses", true);

  const courses = await loadTeacherCoursesDetail(teacherId);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <TeacherShell
        teacherName={ctx.effectiveUser.fullName}
        activeTab="courses"
        moduleTeacherAreaEnabled={moduleTeacherAreaEnabled}
        subtitle="استعراض دوراتك المسندة إليك، محاورها، دروسها، وأعداد الطلاب النشطين."
      />

      <TeacherCoursesClient courses={courses} />
    </div>
  );
}
