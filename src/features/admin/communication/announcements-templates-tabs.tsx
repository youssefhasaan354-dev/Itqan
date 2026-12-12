"use client";

import { Bell, History, RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import {
  restoreAnnouncementAction,
  restoreEmailTemplateVersionAction,
  saveEmailTemplateVersionAction,
  sendNotificationAction,
  softDeleteAnnouncementAction,
  softDeleteNotificationAction,
  upsertAnnouncementAction,
} from "@/features/admin/communication-actions";
import { sanitizeRichHtml } from "@/lib/security/html-sanitizer";

export interface AdminAnnouncementRow {
  id: string;
  titleAr: string;
  bodyAr: string;
  targetRoleId: string | null;
  isBanner: boolean;
  status: "draft" | "published" | "scheduled" | "archived";
  deletedAt: string | null;
}

export interface AdminNotificationRow {
  id: string;
  userId: string;
  userLabel: string;
  titleAr: string;
  bodyAr: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface EmailTemplateVersionRow {
  id: string;
  versionNumber: number;
  subjectAr: string;
  bodyHtml: string;
  noteAr: string;
  createdAt: string;
}

export interface AdminEmailTemplateRow {
  id: string;
  templateKey: string;
  subjectAr: string;
  bodyHtml: string;
  variables: string[];
  descriptionAr: string;
  versions: EmailTemplateVersionRow[];
}

export interface SimpleIdLabel {
  id: string;
  label: string;
}

export function AnnouncementsNotificationsTab({
  initialAnnouncements,
  initialNotifications,
  roles,
  users,
  showDeleted,
  onFeedback,
}: {
  initialAnnouncements: AdminAnnouncementRow[];
  initialNotifications: AdminNotificationRow[];
  roles: SimpleIdLabel[];
  users: SimpleIdLabel[];
  showDeleted: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [titleAr, setTitleAr] = useState("");
  const [bodyAr, setBodyAr] = useState("");
  const [targetRoleId, setTargetRoleId] = useState("");
  const [status, setStatus] =
    useState<AdminAnnouncementRow["status"]>("published");

  const [notifUserId, setNotifUserId] = useState(users[0]?.id ?? "");
  const [notifTitle, setNotifTitle] = useState("");
  const [notifBody, setNotifBody] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSaveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertAnnouncementAction({
        titleAr,
        bodyAr,
        targetRoleId: targetRoleId || null,
        isBanner: true,
        startsAt: null,
        endsAt: null,
        status,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setAnnouncements((prev) => [
        {
          id: res.data.id,
          titleAr: titleAr.trim(),
          bodyAr: bodyAr.trim(),
          targetRoleId: targetRoleId || null,
          isBanner: true,
          status,
          deletedAt: null,
        },
        ...prev,
      ]);
      setTitleAr("");
      setBodyAr("");
      onFeedback({ type: "ok", text: res.message });
    });
  }

  function handleSendNotif(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await sendNotificationAction({
        userId: notifUserId,
        titleAr: notifTitle,
        bodyAr: notifBody,
        actionUrl: "/dashboard",
        category: "admin_notice",
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      const userLabel =
        users.find((u) => u.id === notifUserId)?.label ?? "مستخدم";
      setNotifications((prev) => [
        {
          id: res.data.id,
          userId: notifUserId,
          userLabel,
          titleAr: notifTitle.trim(),
          bodyAr: notifBody.trim(),
          category: "admin_notice",
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setNotifTitle("");
      setNotifBody("");
      onFeedback({ type: "ok", text: res.message });
    });
  }

  const visibleAnnouncements = announcements.filter((a) =>
    showDeleted ? Boolean(a.deletedAt) : !a.deletedAt
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <h2 className="font-display text-lg font-bold">الإعلانات العامة</h2>
        <form onSubmit={handleSaveAnnouncement} className="space-y-3 text-xs">
          <input
            type="text"
            required
            placeholder="عنوان الإعلان"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <textarea
            rows={2}
            required
            placeholder="نص الإعلان"
            value={bodyAr}
            onChange={(e) => setBodyAr(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={targetRoleId}
              onChange={(e) => setTargetRoleId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            >
              <option value="">كل المستخدمين</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as AdminAnnouncementRow["status"])
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            >
              <option value="published">منشور</option>
              <option value="draft">مسودة</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            إضافة إعلان
          </button>
        </form>

        <ul className="space-y-2 pt-2">
          {visibleAnnouncements.map((a) => (
            <li
              key={a.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs"
            >
              <div>
                <p className="font-semibold">{a.titleAr}</p>
                <p className="text-[var(--text-muted)]">{a.bodyAr}</p>
              </div>
              {a.deletedAt ? (
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await restoreAnnouncementAction(a.id);
                      if (res.ok) {
                        setAnnouncements((p) =>
                          p.map((x) =>
                            x.id === a.id ? { ...x, deletedAt: null } : x
                          )
                        );
                      }
                    })
                  }
                  className="rounded-lg border border-[var(--border-gold)] px-2 py-1"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await softDeleteAnnouncementAction(a.id);
                      if (res.ok) {
                        setAnnouncements((p) =>
                          p.map((x) =>
                            x.id === a.id
                              ? { ...x, deletedAt: new Date().toISOString() }
                              : x
                          )
                        );
                      }
                    })
                  }
                  aria-label="حذف الإعلان"
                  className="rounded-lg border border-red-500/30 p-1 text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <div className="flex items-center gap-2">
          <Bell
            className="h-4 w-4 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <h2 className="font-display text-lg font-bold">إشعارات المستخدمين</h2>
        </div>
        <form onSubmit={handleSendNotif} className="space-y-3 text-xs">
          <select
            value={notifUserId}
            onChange={(e) => setNotifUserId(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="عنوان الإشعار"
            value={notifTitle}
            onChange={(e) => setNotifTitle(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <textarea
            rows={2}
            required
            placeholder="محتوى الإشعار"
            value={notifBody}
            onChange={(e) => setNotifBody(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            إرسال الإشعار
          </button>
        </form>

        <ul className="space-y-2 pt-2">
          {notifications.map((n) => (
            <li
              key={n.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs"
            >
              <div>
                <p className="font-semibold">
                  {n.titleAr} —{" "}
                  <span className="font-normal">{n.userLabel}</span>
                </p>
                <p className="text-[var(--text-muted)]">{n.bodyAr}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  startTransition(async () => {
                    const res = await softDeleteNotificationAction(n.id);
                    if (res.ok) {
                      setNotifications((p) => p.filter((x) => x.id !== n.id));
                    }
                  })
                }
                aria-label="حذف الإشعار"
                className="rounded-lg border border-red-500/30 p-1 text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function EmailTemplatesTab({
  initialTemplates,
  onFeedback,
}: {
  initialTemplates: AdminEmailTemplateRow[];
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [templates, setTemplates] = useState(initialTemplates);
  const [editingId, setEditingId] = useState<string | undefined>(
    initialTemplates[0]?.id
  );
  const current = templates.find((t) => t.id === editingId);

  const [templateKey, setTemplateKey] = useState(
    current?.templateKey ?? "welcome_student"
  );
  const [subjectAr, setSubjectAr] = useState(
    current?.subjectAr ?? "مرحباً بك في أثر القرآن"
  );
  const [bodyHtml, setBodyHtml] = useState(
    current?.bodyHtml ??
      "<p>أهلاً بكم في أثر القرآن — أكاديمية تعليم القرآن الكريم.</p>"
  );
  const [variablesRaw, setVariablesRaw] = useState(
    (current?.variables ?? ["full_name"]).join(", ")
  );
  const [noteAr, setNoteAr] = useState("");
  const [isPending, startTransition] = useTransition();

  function selectTemplate(tpl: AdminEmailTemplateRow) {
    setEditingId(tpl.id);
    setTemplateKey(tpl.templateKey);
    setSubjectAr(tpl.subjectAr);
    setBodyHtml(tpl.bodyHtml);
    setVariablesRaw(tpl.variables.join(", "));
    setNoteAr("");
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const vars = variablesRaw
      .split(/[،,]/)
      .map((v) => v.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await saveEmailTemplateVersionAction({
        id: editingId,
        templateKey,
        subjectAr,
        bodyHtml,
        variables: vars,
        descriptionAr: "",
        noteAr,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }

      const cleanBody = sanitizeRichHtml(bodyHtml);
      const newVer: EmailTemplateVersionRow = {
        id: res.data.versionId,
        versionNumber: res.data.versionNumber,
        subjectAr: subjectAr.trim(),
        bodyHtml: cleanBody,
        noteAr: noteAr.trim() || `إصدار رقم ${res.data.versionNumber}`,
        createdAt: new Date().toISOString(),
      };

      setTemplates((prev) => {
        const exists = prev.some((t) => t.id === res.data.id);
        if (!exists) {
          return [
            {
              id: res.data.id,
              templateKey: templateKey.trim().toLowerCase(),
              subjectAr: subjectAr.trim(),
              bodyHtml: cleanBody,
              variables: vars,
              descriptionAr: "",
              versions: [newVer],
            },
            ...prev,
          ];
        }
        return prev.map((t) =>
          t.id === res.data.id
            ? {
                ...t,
                templateKey: templateKey.trim().toLowerCase(),
                subjectAr: subjectAr.trim(),
                bodyHtml: cleanBody,
                variables: vars,
                versions: [newVer, ...t.versions],
              }
            : t
        );
      });
      setEditingId(res.data.id);
      setNoteAr("");
      onFeedback({ type: "ok", text: res.message });
    });
  }

  function handleRestore(tplId: string, ver: EmailTemplateVersionRow) {
    startTransition(async () => {
      const res = await restoreEmailTemplateVersionAction({
        templateId: tplId,
        versionId: ver.id,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setSubjectAr(ver.subjectAr);
      setBodyHtml(ver.bodyHtml);
      const restoredVer: EmailTemplateVersionRow = {
        id: res.data.versionId,
        versionNumber: res.data.versionNumber,
        subjectAr: ver.subjectAr,
        bodyHtml: ver.bodyHtml,
        noteAr: `استعادة الإصدار رقم ${ver.versionNumber}`,
        createdAt: new Date().toISOString(),
      };
      setTemplates((prev) =>
        prev.map((t) =>
          t.id === tplId
            ? {
                ...t,
                subjectAr: ver.subjectAr,
                bodyHtml: ver.bodyHtml,
                versions: [restoredVer, ...t.versions],
              }
            : t
        )
      );
      onFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">
            قوالب البريد الإلكتروني (مع سجل الإصدارات)
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditingId(undefined);
              setTemplateKey("");
              setSubjectAr("");
              setBodyHtml("<p></p>");
              setVariablesRaw("");
            }}
            className="text-xs text-[var(--accent-gold)] underline"
          >
            + قالب جديد
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">
              مفتاح القالب (template_key)
            </label>
            <input
              type="text"
              required
              dir="ltr"
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              عنوان البريد
            </label>
            <input
              type="text"
              required
              value={subjectAr}
              onChange={(e) => setSubjectAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">
            محتوى البريد (HTML منقّح)
          </label>
          <textarea
            rows={6}
            required
            value={bodyHtml}
            onChange={(e) => setBodyHtml(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-xs"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">المتغيرات</label>
            <input
              type="text"
              dir="ltr"
              value={variablesRaw}
              onChange={(e) => setVariablesRaw(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              وصف الإصدار
            </label>
            <input
              type="text"
              value={noteAr}
              onChange={(e) => setNoteAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          حفظ القالب وإصدار نسخة جديدة
        </button>
      </form>

      <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <h2 className="font-display text-lg font-bold">
          القوالب وسجل الإصدارات ({templates.length})
        </h2>
        {templates.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            لم تُضف قوالب بريد بعد.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTemplate(t)}
                  className={`rounded-lg px-3 py-1.5 font-mono text-xs ${
                    t.id === editingId
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                      : "border border-[var(--border-subtle)]"
                  }`}
                >
                  {t.templateKey}
                </button>
              ))}
            </div>

            {current && (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold">
                  <History className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  <span>إصدارات القالب ({current.versions.length})</span>
                </p>
                {current.versions.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold">
                        #{v.versionNumber} — {v.subjectAr}
                      </p>
                      <p className="text-[var(--text-muted)]">{v.noteAr}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRestore(current.id, v)}
                      className="rounded-lg border border-[var(--border-gold)] px-2 py-1 text-[var(--accent-gold)]"
                    >
                      استعادة
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
