import { CommunicationClient } from "@/features/admin/communication-client";
import type {
  AdminAnnouncementRow,
  AdminEmailTemplateRow,
  AdminNotificationRow,
} from "@/features/admin/communication/announcements-templates-tabs";
import type { AdminContactMessageRow } from "@/features/admin/communication/inbox-tab";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminCommunicationPage() {
  await requireAdminPageAccess("communication.write");
  const admin = createSupabaseAdminClient();

  const [msgRes, annRes, notifRes, tplRes, verRes, rolesRes, usersRes] =
    await Promise.all([
      admin
        .from("contact_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(150),
      admin
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("notifications")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("email_templates")
        .select("*")
        .is("deleted_at", null)
        .order("template_key", { ascending: true }),
      admin
        .from("email_template_versions")
        .select("*")
        .order("version_number", { ascending: false })
        .limit(200),
      admin
        .from("roles")
        .select("id, name_ar")
        .is("deleted_at", null)
        .order("name_ar", { ascending: true }),
      admin
        .from("profiles")
        .select("id, full_name")
        .is("deleted_at", null)
        .order("full_name", { ascending: true })
        .limit(200),
    ]);

  const userMap = new Map(
    (usersRes.data ?? []).map((u) => [u.id, u.full_name || u.id])
  );

  const initialMessages: AdminContactMessageRow[] = (msgRes.data ?? []).map(
    (m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      phone: m.phone ?? "",
      subject: m.subject,
      message: m.message,
      status: m.status,
      replyStatus:
        m.reply_status === "replied" || m.reply_status === "closed"
          ? m.reply_status
          : "pending",
      assignedTo: m.assigned_to,
      adminNotes: m.admin_notes ?? "",
      createdAt: m.created_at,
      deletedAt: m.deleted_at,
    })
  );

  const initialAnnouncements: AdminAnnouncementRow[] = (annRes.data ?? []).map(
    (a) => ({
      id: a.id,
      titleAr: a.title_ar,
      bodyAr: a.body_ar,
      targetRoleId: a.target_role_id,
      isBanner: a.is_banner,
      status: a.status,
      deletedAt: a.deleted_at,
    })
  );

  const initialNotifications: AdminNotificationRow[] = (
    notifRes.data ?? []
  ).map((n) => ({
    id: n.id,
    userId: n.user_id,
    userLabel: userMap.get(n.user_id) ?? n.user_id,
    titleAr: n.title_ar,
    bodyAr: n.body_ar,
    category: n.category,
    isRead: n.is_read,
    createdAt: n.created_at,
  }));

  const initialTemplates: AdminEmailTemplateRow[] = (tplRes.data ?? []).map(
    (t) => ({
      id: t.id,
      templateKey: t.template_key,
      subjectAr: t.subject_ar,
      bodyHtml: t.body_html,
      variables: t.variables ?? [],
      descriptionAr: t.description_ar ?? "",
      versions: (verRes.data ?? [])
        .filter((v) => v.template_id === t.id)
        .map((v) => ({
          id: v.id,
          versionNumber: v.version_number,
          subjectAr: v.subject_ar,
          bodyHtml: v.body_html,
          noteAr: v.note_ar ?? "",
          createdAt: v.created_at,
        })),
    })
  );

  const userOptions = (usersRes.data ?? []).map((u) => ({
    id: u.id,
    label: u.full_name || u.id,
  }));

  return (
    <CommunicationClient
      initialMessages={initialMessages}
      initialAnnouncements={initialAnnouncements}
      initialNotifications={initialNotifications}
      initialTemplates={initialTemplates}
      assignees={userOptions}
      roles={(rolesRes.data ?? []).map((r) => ({ id: r.id, label: r.name_ar }))}
      users={userOptions}
    />
  );
}
