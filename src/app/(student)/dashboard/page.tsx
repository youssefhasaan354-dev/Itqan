import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/(auth)/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function StudentDashboardPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect("/login");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/dashboard");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, streak_count, daily_goal_minutes")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            أهلاً بك{profile?.full_name ? `، ${profile.full_name}` : ""}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            تم التحقق من جلستك بنجاح. لوحة الطالب الكاملة ستُستكمل في المرحلة
            الثالثة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/courses"
            className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-sm font-medium text-[var(--accent-primary-fg)]"
          >
            تصفح الدورات
          </Link>
          <Link
            href="/orders"
            className="rounded-full border border-[var(--border-gold)] px-5 py-2 text-sm font-medium text-[var(--text-primary)]"
          >
            طلباتي
          </Link>
          <form action={signOutAction}>
            <button
              type="submit"
              className="rounded-full border border-[var(--border-gold)] px-5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)]"
            >
              تسجيل الخروج
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
