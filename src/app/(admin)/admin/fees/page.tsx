import { FeesAdminClient } from "@/features/admin/fees-admin-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminFeesPage() {
  await requireAdminPageAccess("commerce.read");
  const admin = createSupabaseAdminClient();

  const [invRes, payRes, usersRes] = await Promise.all([
    admin
      .from("student_fee_invoices")
      .select("*")
      .is("deleted_at", null)
      .order("due_date", { ascending: true })
      .limit(200),
    admin
      .from("manual_fee_payments")
      .select("*")
      .order("paid_at", { ascending: false })
      .limit(200),
    admin
      .from("profiles")
      .select("id, full_name")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return (
    <FeesAdminClient
      invoices={invRes.data ?? []}
      payments={payRes.data ?? []}
      users={(usersRes.data ?? []).map((u) => ({
        id: u.id,
        label: u.full_name || u.id.slice(0, 8),
      }))}
    />
  );
}
