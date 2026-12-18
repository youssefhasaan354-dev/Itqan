import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isVisibilityEnabled } from "@/config/site";
import { LiveSessionJoinButton } from "@/features/sessions/live-sessions-join-button";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "الحلقات المباشرة",
  description: "جدول الحلقات التفاعلية المباشرة للتلاوة والتصحيح والمدارسة.",
};

export const dynamic = "force-dynamic";

export default async function PublicLiveSessionsPage() {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_live_sessions")) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const { data: sessions } = supabase
    ? await supabase
        .from("public_live_sessions_view")
        .select("*")
        .order("starts_at", { ascending: true })
        .limit(50)
    : { data: [] };

  const visibleSessions = sessions ?? [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          الحلقات المباشرة
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          جدول الحلقات التفاعلية المباشرة. تفتح روابط الدخول تلقائياً للمشتركين
          قبيل بدء الحلقة بـ ١٥ دقيقة.
        </p>
      </div>

      {visibleSessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 text-center text-sm text-[var(--text-muted)]">
          لا توجد حلقات مجدولة حالياً.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {visibleSessions.map((session) => (
            <div
              key={session.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
            >
              <p className="text-xs font-medium text-[var(--accent-gold)]">
                {new Date(session.starts_at).toLocaleString("ar-EG")}
              </p>
              <h2 className="font-display mt-2 text-xl font-bold text-[var(--text-primary)]">
                {session.title_ar}
              </h2>
              {session.description_ar && (
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  {session.description_ar}
                </p>
              )}
              <LiveSessionJoinButton sessionId={session.id} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
