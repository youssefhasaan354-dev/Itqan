import { AcademyAdminClient } from "@/features/admin/academy-admin-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminAcademyPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireAdminPageAccess();
  const sp = await searchParams;
  const admin = createSupabaseAdminClient();

  const [
    admissionsRes,
    halaqatRes,
    membersRes,
    assignmentsRes,
    submissionsRes,
    libraryRes,
    ijazahReqRes,
    ijazahRecRes,
    ticketsRes,
    surveysRes,
    usersRes,
  ] = await Promise.all([
    admin
      .from("admission_applications")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("halaqat")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    admin.from("halaqa_members").select("id, halaqa_id, user_id, status"),
    admin
      .from("assignments")
      .select("id, title_ar, status, max_score, due_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("assignment_submissions")
      .select("*")
      .order("submitted_at", { ascending: false })
      .limit(100),
    admin
      .from("library_items")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .limit(100),
    admin
      .from("ijazah_requests")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("ijazah_records")
      .select("*")
      .order("issued_at", { ascending: false })
      .limit(100),
    admin
      .from("support_tickets")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("surveys")
      .select("id, title_ar, status, created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("profiles")
      .select("id, full_name, is_teacher")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return (
    <AcademyAdminClient
      initialTab={sp.tab}
      data={{
        admissions: admissionsRes.data ?? [],
        halaqat: halaqatRes.data ?? [],
        members: membersRes.data ?? [],
        assignments: assignmentsRes.data ?? [],
        submissions: submissionsRes.data ?? [],
        libraryItems: libraryRes.data ?? [],
        ijazahRequests: ijazahReqRes.data ?? [],
        ijazahRecords: ijazahRecRes.data ?? [],
        tickets: ticketsRes.data ?? [],
        surveys: surveysRes.data ?? [],
        users: (usersRes.data ?? []).map((u) => ({
          id: u.id,
          label: u.full_name || u.id.slice(0, 8),
          isTeacher: u.is_teacher,
        })),
      }}
    />
  );
}
