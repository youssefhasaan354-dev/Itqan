import {
  AuditLogClient,
  type AuditEntryItem,
} from "@/features/admin/audit-log-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminAuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    actor?: string;
    entity?: string;
    action?: string;
    from?: string;
    to?: string;
  }>;
}) {
  await requireAdminPageAccess("audit.read");
  const params = await searchParams;
  const admin = createSupabaseAdminClient();

  let query = admin
    .from("audit_log")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (params.actor) query = query.eq("actor_id", params.actor);
  if (params.entity) query = query.eq("entity_type", params.entity);
  if (params.action) query = query.eq("action", params.action);
  if (params.from) query = query.gte("created_at", `${params.from}T00:00:00Z`);
  if (params.to) query = query.lte("created_at", `${params.to}T23:59:59Z`);

  const [{ data: logs }, { data: profiles }] = await Promise.all([
    query,
    admin.from("profiles").select("id, full_name").is("deleted_at", null),
  ]);

  const nameMap = new Map(
    (profiles ?? []).map((p) => [p.id, p.full_name || p.id.slice(0, 8)])
  );

  const entries: AuditEntryItem[] = (logs ?? []).map((row) => ({
    id: row.id,
    actorName: row.actor_id
      ? (nameMap.get(row.actor_id) ?? row.actor_id)
      : "النظام",
    impersonatorName: row.impersonator_id
      ? (nameMap.get(row.impersonator_id) ?? row.impersonator_id)
      : null,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    beforeData: row.before_data,
    afterData: row.after_data,
    createdAt: row.created_at,
  }));

  const actors = (profiles ?? []).map((p) => ({
    id: p.id,
    label: p.full_name || p.id.slice(0, 8),
  }));

  return (
    <AuditLogClient
      entries={entries}
      actors={actors}
      initialFilters={{
        actorId: params.actor ?? "",
        entityType: params.entity ?? "",
        action: params.action ?? "",
        from: params.from ?? "",
        to: params.to ?? "",
      }}
    />
  );
}
