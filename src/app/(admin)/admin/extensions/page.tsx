import { redirect } from "next/navigation";
import {
  ExtensionsAdminClient,
  type ExtensionTabKey,
} from "@/features/admin/extensions/extensions-admin-client";
import { hasPermission, requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const VALID_TABS = new Set<ExtensionTabKey>([
  "events",
  "competitions",
  "teachers",
  "kids",
  "placements",
  "plans",
]);

export default async function AdminExtensionsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const ctx = await requireAdminPageAccess();
  const canEvents = hasPermission(ctx.effectiveUser, "sessions.write");
  const canCourses = hasPermission(ctx.effectiveUser, "courses.write");
  const canUsers = hasPermission(ctx.effectiveUser, "users.manage");

  if (!canEvents && !canCourses && !canUsers) {
    redirect("/admin");
  }

  const sp = await searchParams;
  const initialTab =
    sp.tab && VALID_TABS.has(sp.tab as ExtensionTabKey)
      ? (sp.tab as ExtensionTabKey)
      : undefined;

  const admin = createSupabaseAdminClient();

  const [
    eventsRes,
    regRes,
    compsRes,
    compResultsRes,
    teacherAppsRes,
    kidsRes,
    placementsRes,
    plansRes,
    usersRes,
    halaqatRes,
  ] = await Promise.all([
    canEvents
      ? admin
          .from("events")
          .select("*")
          .order("starts_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    canEvents
      ? admin
          .from("event_registrations")
          .select("event_id, status")
          .eq("status", "registered")
      : Promise.resolve({ data: [] }),
    canCourses
      ? admin
          .from("competitions")
          .select("*")
          .order("starts_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    canCourses
      ? admin
          .from("competition_results")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] }),
    canUsers
      ? admin
          .from("teacher_applications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    canCourses
      ? admin
          .from("kids_resources")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    canUsers
      ? admin
          .from("placement_results")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    canCourses
      ? admin
          .from("student_memorisation_plans")
          .select("*")
          .order("plan_date", { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] }),
    admin
      .from("profiles")
      .select("id, full_name")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
    canUsers
      ? admin
          .from("halaqat")
          .select("id, title_ar")
          .is("deleted_at", null)
          .order("title_ar", { ascending: true })
          .limit(100)
      : Promise.resolve({ data: [] }),
  ]);

  const countByEvent = new Map<string, number>();
  for (const r of regRes.data ?? []) {
    countByEvent.set(r.event_id, (countByEvent.get(r.event_id) ?? 0) + 1);
  }

  return (
    <ExtensionsAdminClient
      canEvents={canEvents}
      canCourses={canCourses}
      canUsers={canUsers}
      initialTab={initialTab}
      events={(eventsRes.data ?? []).map((ev) => ({
        ...ev,
        registeredCount: countByEvent.get(ev.id) ?? 0,
      }))}
      competitions={compsRes.data ?? []}
      competitionResults={compResultsRes.data ?? []}
      teacherApplications={teacherAppsRes.data ?? []}
      kidsResources={kidsRes.data ?? []}
      placementResults={placementsRes.data ?? []}
      memorisationPlans={plansRes.data ?? []}
      users={(usersRes.data ?? []).map((u) => ({
        id: u.id,
        label: u.full_name || u.id.slice(0, 8),
      }))}
      halaqat={halaqatRes.data ?? []}
    />
  );
}
