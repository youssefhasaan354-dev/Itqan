import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { NotificationsClient } from "@/features/account/notifications-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "الإشعارات",
};

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_notifications")) {
    notFound();
  }
  if (!ctx) {
    redirect("/login?redirect=/notifications");
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("notifications")
    .select("id, title_ar, body_ar, action_url, category, is_read, created_at")
    .eq("user_id", ctx.effectiveUser.userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <NotificationsClient
      initialItems={(data ?? []).map((n) => ({
        id: n.id,
        titleAr: n.title_ar,
        bodyAr: n.body_ar,
        actionUrl: n.action_url,
        category: n.category,
        isRead: n.is_read,
        createdAt: n.created_at,
      }))}
    />
  );
}
