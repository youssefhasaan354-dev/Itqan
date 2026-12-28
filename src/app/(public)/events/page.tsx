import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays, ExternalLink } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { EventRegisterButton } from "@/features/extensions/extensions-clients";
import { formatCairoDateTime } from "@/lib/academy/timezone";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الفعاليات والندوات",
};

export default async function EventsPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_events")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data: events } = await admin
    .from("events")
    .select("*")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("starts_at", { ascending: true });

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <CalendarDays className="mx-auto h-10 w-10 text-[var(--accent-gold)]" />
        <h1 className="font-display text-3xl font-bold">الفعاليات والندوات</h1>
        <p className="text-sm text-[var(--text-muted)]">
          مواعيد اللقاءات والفعاليات القادمة بتوقيت القاهرة مع روابط خارجية
          آمنة.
        </p>
      </div>

      {!events || events.length === 0 ? (
        <EmptyState
          title="لا توجد فعاليات منشورة حالياً"
          description="تابع هذه الصفحة للتعرف على الندوات والملتقيات القادمة."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {events.map((ev) => (
            <article
              key={ev.id}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            >
              <h2 className="font-display text-lg font-bold">{ev.title_ar}</h2>
              <p className="text-xs text-[var(--accent-gold)]">
                {formatCairoDateTime(ev.starts_at)} · السعة: {ev.capacity}
              </p>
              {ev.description_ar && (
                <p className="text-xs text-[var(--text-muted)]">
                  {ev.description_ar}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {ctx && <EventRegisterButton eventId={ev.id} />}
                {ev.external_url && (
                  <a
                    href={ev.external_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-gold)] px-3 py-2 text-xs font-semibold text-[var(--accent-gold)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>الرابط الخارجي</span>
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
