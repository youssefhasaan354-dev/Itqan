import { redirect } from "next/navigation";
import { CommerceClient } from "@/features/admin/commerce-client";
import type {
  AdminCouponRow,
  AdminEnrollmentRow,
} from "@/features/admin/commerce/coupons-enrollments-tabs";
import type {
  AdminManualReceiptRow,
  AdminPaymentMethodRow,
} from "@/features/admin/commerce/methods-approvals-tabs";
import type { AdminOrderRow } from "@/features/admin/commerce/orders-tab";
import type { AdminPricingPlanRow } from "@/features/admin/commerce/pricing-plans-tab";
import { hasPermission, requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminCommercePage() {
  const ctx = await requireAdminPageAccess();
  const canReadCommerce = hasPermission(ctx.effectiveUser, "commerce.read");
  const canWriteCommerce = hasPermission(ctx.effectiveUser, "commerce.write");
  const canWriteEnrollments = hasPermission(
    ctx.effectiveUser,
    "enrollments.write"
  );

  if (!canReadCommerce && !canWriteCommerce && !canWriteEnrollments) {
    redirect("/admin");
  }

  const admin = createSupabaseAdminClient();
  const [
    ordersRes,
    paymentsRes,
    receiptsRes,
    methodsRes,
    couponsRes,
    plansRes,
    enrollRes,
    usersRes,
    coursesRes,
  ] = await Promise.all([
    canReadCommerce
      ? admin
          .from("orders")
          .select("*")
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(150)
      : Promise.resolve({ data: [] }),
    canReadCommerce
      ? admin
          .from("payments")
          .select("id, order_id, provider, status")
          .order("created_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    canReadCommerce
      ? admin
          .from("manual_payment_receipts")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(150)
      : Promise.resolve({ data: [] }),
    canWriteCommerce || canReadCommerce
      ? admin
          .from("payment_methods")
          .select("*")
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: [] }),
    canWriteCommerce
      ? admin
          .from("coupons")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(150)
      : Promise.resolve({ data: [] }),
    canWriteCommerce || canReadCommerce
      ? admin
          .from("pricing_plans")
          .select("*")
          .order("sort_order", { ascending: true })
          .limit(100)
      : Promise.resolve({ data: [] }),
    canWriteEnrollments
      ? admin
          .from("enrollments")
          .select("*")
          .is("deleted_at", null)
          .order("enrolled_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    admin
      .from("profiles")
      .select("id, full_name")
      .is("deleted_at", null)
      .order("full_name", { ascending: true })
      .limit(200),
    admin
      .from("courses")
      .select("id, title_ar")
      .is("deleted_at", null)
      .order("title_ar", { ascending: true }),
  ]);

  const userMap = new Map(
    (usersRes.data ?? []).map((u) => [u.id, u.full_name || u.id])
  );
  const courseMap = new Map(
    (coursesRes.data ?? []).map((c) => [c.id, c.title_ar])
  );
  const paymentByOrder = new Map(
    (paymentsRes.data ?? []).map((p) => [p.order_id, p])
  );
  const orderById = new Map((ordersRes.data ?? []).map((o) => [o.id, o]));
  const methodById = new Map((methodsRes.data ?? []).map((m) => [m.id, m]));

  const initialOrders: AdminOrderRow[] = (ordersRes.data ?? []).map((o) => {
    const pay = paymentByOrder.get(o.id);
    return {
      id: o.id,
      orderNumber: o.order_number,
      userId: o.user_id,
      userLabel: userMap.get(o.user_id) ?? o.user_id,
      courseTitle: o.course_id ? (courseMap.get(o.course_id) ?? "") : "",
      totalCents: o.total_cents,
      refundedCents: o.refunded_cents,
      currency: o.currency,
      status: o.status,
      refundReason: o.refund_reason ?? "",
      paymentId: pay?.id ?? null,
      paymentProvider: pay?.provider ?? "",
      paymentStatus: pay?.status ?? null,
      createdAt: o.created_at,
    };
  });

  const initialReceipts: AdminManualReceiptRow[] = (receiptsRes.data ?? []).map(
    (r) => {
      const ord = orderById.get(r.order_id);
      const meth = r.payment_method_id
        ? methodById.get(r.payment_method_id)
        : undefined;
      return {
        id: r.id,
        orderId: r.order_id,
        orderNumber: ord?.order_number ?? r.order_id,
        studentName: userMap.get(r.user_id) ?? r.user_id,
        courseTitle: ord?.course_id ? (courseMap.get(ord.course_id) ?? "") : "",
        amountCents: ord?.total_cents ?? 0,
        currency: ord?.currency ?? "EGP",
        methodNameAr: meth?.name_ar ?? "دفع يدوي",
        fileName: r.file_name,
        senderReference: r.sender_reference ?? "",
        uploadStatus: r.upload_status,
        reviewStatus: r.review_status,
        reviewReason: r.review_reason ?? "",
        createdAt: r.created_at,
      };
    }
  );

  const initialMethods: AdminPaymentMethodRow[] = (methodsRes.data ?? []).map(
    (m) => ({
      id: m.id,
      code: m.code,
      provider: m.provider,
      nameAr: m.name_ar,
      nameEn: m.name_en,
      instructionsAr: m.instructions_ar,
      accountIdentifier: m.account_identifier ?? "",
      currency: m.currency,
      requiresReceipt: m.requires_receipt,
      isEnabled: m.is_enabled,
      sortOrder: m.sort_order,
      deletedAt: m.deleted_at,
    })
  );

  const initialCoupons: AdminCouponRow[] = (couponsRes.data ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    discountType: c.discount_type,
    discountValue: c.discount_value,
    maxUses: c.max_uses,
    usedCount: c.used_count,
    validFrom: c.valid_from,
    validUntil: c.valid_until,
    courseId: c.course_id,
    isActive: c.is_active,
    deletedAt: c.deleted_at,
  }));

  const initialEnrollments: AdminEnrollmentRow[] = (enrollRes.data ?? []).map(
    (e) => ({
      id: e.id,
      userId: e.user_id,
      studentName: userMap.get(e.user_id) ?? e.user_id,
      courseId: e.course_id,
      courseTitle: courseMap.get(e.course_id) ?? e.course_id,
      source: e.source,
      status: e.status,
      grantReason: e.grant_reason ?? "",
      enrolledAt: e.enrolled_at,
      expiresAt: e.expires_at,
    })
  );

  const initialPlans: AdminPricingPlanRow[] = (plansRes.data ?? []).map(
    (p) => ({
      id: p.id,
      slug: p.slug,
      nameAr: p.name_ar,
      descriptionAr: p.description_ar ?? "",
      priceCents: p.price_cents,
      currency: p.currency,
      billingPeriod: p.billing_period,
      features: Array.isArray(p.features)
        ? p.features.filter((f): f is string => typeof f === "string")
        : [],
      includedCourseIds: p.included_course_ids ?? [],
      isHighlighted: p.is_highlighted,
      sortOrder: p.sort_order,
      status: p.status,
      deletedAt: p.deleted_at,
    })
  );

  return (
    <CommerceClient
      initialOrders={initialOrders}
      initialReceipts={initialReceipts}
      initialMethods={initialMethods}
      initialCoupons={initialCoupons}
      initialPlans={initialPlans}
      initialEnrollments={initialEnrollments}
      users={(usersRes.data ?? []).map((u) => ({
        id: u.id,
        label: u.full_name || u.id,
      }))}
      courses={(coursesRes.data ?? []).map((c) => ({
        id: c.id,
        label: c.title_ar,
      }))}
      canReadCommerce={canReadCommerce}
      canWriteCommerce={canWriteCommerce}
      canWriteEnrollments={canWriteEnrollments}
    />
  );
}
