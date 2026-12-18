import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import {
  DEFAULT_SITE_CONFIG,
  isOnlinePaymentsEnabled,
  isVisibilityEnabled,
} from "@/config/site";
import {
  MyOrdersClient,
  type StudentOrderRow,
} from "@/features/checkout/my-orders-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "طلباتي واشتراكاتي",
};

export const dynamic = "force-dynamic";

export default async function StudentOrdersPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (
    !isOnlinePaymentsEnabled(siteConfig) ||
    !isVisibilityEnabled(siteConfig, "page_orders_checkout")
  ) {
    notFound();
  }

  const ctx = await getAuthSessionContext();
  if (!ctx) {
    redirect("/login?redirect=/orders");
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login");
  const [ordersRes, receiptsRes, methodsRes] = await Promise.all([
    supabase
      .from("orders")
      .select("*")
      .eq("user_id", ctx.effectiveUser.userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("manual_payment_receipts")
      .select("*")
      .eq("user_id", ctx.effectiveUser.userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("payment_methods")
      .select(
        "id, name_ar, instructions_ar, account_identifier, requires_receipt"
      )
      .is("deleted_at", null),
  ]);

  const courseIds = Array.from(
    new Set(
      (ordersRes.data ?? [])
        .map((o) => o.course_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const coursesRes =
    courseIds.length > 0
      ? await supabase
          .from("courses")
          .select("id, slug, title_ar")
          .in("id", courseIds)
      : { data: [] };

  const courseMap = new Map((coursesRes.data ?? []).map((c) => [c.id, c]));
  const methodMap = new Map((methodsRes.data ?? []).map((m) => [m.id, m]));
  const receiptByOrder = new Map<
    string,
    NonNullable<typeof receiptsRes.data>[number]
  >();
  for (const r of receiptsRes.data ?? []) {
    if (!receiptByOrder.has(r.order_id)) {
      receiptByOrder.set(r.order_id, r);
    }
  }

  const initialOrders: StudentOrderRow[] = (ordersRes.data ?? []).map((o) => {
    const course = o.course_id ? courseMap.get(o.course_id) : undefined;
    const method = o.payment_method_id
      ? methodMap.get(o.payment_method_id)
      : undefined;
    const rec = receiptByOrder.get(o.id);
    return {
      id: o.id,
      orderNumber: o.order_number,
      courseTitle: course?.title_ar ?? `دورة ${siteConfig.platformNameAr}`,
      courseSlug: course?.slug ?? null,
      totalCents: o.total_cents,
      refundedCents: o.refunded_cents,
      currency: o.currency,
      status: o.status,
      provider: o.payment_provider ?? "manual",
      methodNameAr: method?.name_ar ?? o.payment_provider ?? "دفع إلكتروني",
      instructionsAr: method?.instructions_ar ?? "",
      accountIdentifier: method?.account_identifier ?? "",
      requiresReceipt:
        method?.requires_receipt ?? o.payment_provider === "manual",
      latestReceipt: rec
        ? {
            id: rec.id,
            fileName: rec.file_name,
            uploadStatus: rec.upload_status,
            reviewStatus: rec.review_status,
            reviewReason: rec.review_reason ?? "",
          }
        : null,
      createdAt: o.created_at,
    };
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <MyOrdersClient initialOrders={initialOrders} />
    </div>
  );
}
