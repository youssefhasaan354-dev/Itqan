import { redirect } from "next/navigation";
import { CommerceClient } from "@/features/admin/commerce-client";
import type {
  AdminCouponRow,
  AdminEnrollmentRow,
} from "@/features/admin/commerce/coupons-enrollments-tabs";
import type { AdminOrderRow } from "@/features/admin/commerce/orders-tab";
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
  const [ordersRes, paymentsRes, couponsRes, enrollRes, usersRes, coursesRes] =
    await Promise.all([
      canReadCommerce
        ? admin
            .from("orders")
            .select("*")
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
      canWriteCommerce
        ? admin
            .from("coupons")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(150)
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

  const initialOrders: AdminOrderRow[] = (ordersRes.data ?? []).map((o) => {
    const pay = paymentByOrder.get(o.id);
    return {
      id: o.id,
      orderNumber: o.order_number,
      userId: o.user_id,
      userLabel: userMap.get(o.user_id) ?? o.user_id,
      courseTitle: o.course_id ? (courseMap.get(o.course_id) ?? "") : "",
      totalCents: o.total_cents,
      currency: o.currency,
      status: o.status,
      refundReason: o.refund_reason ?? "",
      paymentId: pay?.id ?? null,
      paymentProvider: pay?.provider ?? "",
      paymentStatus: pay?.status ?? null,
      createdAt: o.created_at,
    };
  });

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

  return (
    <CommerceClient
      initialOrders={initialOrders}
      initialCoupons={initialCoupons}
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
