import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "بوابة المعلم",
};
import { redirect } from "next/navigation";
import { BookOpen, Users, Video } from "lucide-react";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const supabase = await createSupabaseServerClient();
  const teacherId = ctx.effectiveUser.userId;

  // Uses RLS-scoped user client: teachers see ONLY their own courses, sessions, and enrolled students.
  const [coursesRes, sessionsRes, studentsRes] = supabase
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
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const courses = coursesRes.data ?? [];
  const sessions = sessionsRes.data ?? [];
  const students = studentsRes.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            بوابة المعلم
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            أهلاً بك، {ctx.effectiveUser.fullName}. تعرض هذه المساحة دوراتك
            وحلقاتك وطلابك المسجلين معك فقط.
          </p>
        </div>

        <Link
          href="/"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
        >
          العودة للموقع
        </Link>
      </div>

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
    </div>
  );
}
