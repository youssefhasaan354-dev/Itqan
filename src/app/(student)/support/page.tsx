import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LifeBuoy } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import {
  SupportReplyForm,
  SupportTicketForm,
} from "@/features/academy/academy-student-clients";
import { formatCairoDateTime } from "@/lib/academy/timezone";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الدعم وتذاكر الإدارة",
};

export default async function StudentSupportPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "module_support_tickets")) {
    notFound();
  }
  if (!ctx) redirect("/login?redirect=/support");

  const admin = createSupabaseAdminClient();
  const { data: tickets } = await admin
    .from("support_tickets")
    .select("*")
    .eq("user_id", ctx.effectiveUser.userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  const ticketIds = (tickets ?? []).map((t) => t.id);
  const { data: replies } =
    ticketIds.length > 0
      ? await admin
          .from("support_ticket_replies")
          .select("*")
          .in("ticket_id", ticketIds)
          .order("created_at", { ascending: true })
      : { data: [] };

  const replyMap = new Map<string, typeof replies>();
  for (const r of replies ?? []) {
    const arr = replyMap.get(r.ticket_id) ?? [];
    arr.push(r);
    replyMap.set(r.ticket_id, arr);
  }

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6"
    >
      <div className="space-y-1">
        <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
          <LifeBuoy className="h-6 w-6 text-[var(--accent-gold)]" />
          <span>الدعم والاستفسارات لإدارة الأكاديمية</span>
        </h1>
      </div>

      <SupportTicketForm />

      {!tickets || tickets.length === 0 ? (
        <EmptyState
          title="لا توجد تذاكر دعم مفتوحة"
          description="يمكنك فتح تذكرة في الأعلى لأي استفسار أكاديمي أو تقني أو إداري."
        />
      ) : (
        <div className="space-y-4">
          {tickets.map((t) => {
            const list = replyMap.get(t.id) ?? [];
            return (
              <article
                key={t.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold">
                    {t.subject}
                  </h2>
                  <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-[11px]">
                    {t.status} · {formatCairoDateTime(t.created_at)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {t.message}
                </p>

                {list.length > 0 && (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                    {list.map((rep) => (
                      <div
                        key={rep.id}
                        className={`rounded-xl p-3 text-xs ${
                          rep.author_is_admin
                            ? "border border-[var(--border-gold)] bg-[var(--bg-primary)]"
                            : "bg-[var(--bg-muted)]"
                        }`}
                      >
                        <p className="mb-1 text-[10px] font-bold text-[var(--accent-gold)]">
                          {rep.author_is_admin ? "رد الإدارة" : "متابعتك"} ·{" "}
                          {formatCairoDateTime(rep.created_at)}
                        </p>
                        <p>{rep.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                {t.status !== "closed" && <SupportReplyForm ticketId={t.id} />}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
