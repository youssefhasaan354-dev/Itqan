"use client";

import { useState } from "react";
import {
  AnnouncementsNotificationsTab,
  EmailTemplatesTab,
  type AdminAnnouncementRow,
  type AdminEmailTemplateRow,
  type AdminNotificationRow,
  type SimpleIdLabel,
} from "@/features/admin/communication/announcements-templates-tabs";
import {
  ContactInboxTab,
  type AdminContactMessageRow,
} from "@/features/admin/communication/inbox-tab";

export function CommunicationClient({
  initialMessages,
  initialAnnouncements,
  initialNotifications,
  initialTemplates,
  assignees,
  roles,
  users,
}: {
  initialMessages: AdminContactMessageRow[];
  initialAnnouncements: AdminAnnouncementRow[];
  initialNotifications: AdminNotificationRow[];
  initialTemplates: AdminEmailTemplateRow[];
  assignees: SimpleIdLabel[];
  roles: SimpleIdLabel[];
  users: SimpleIdLabel[];
}) {
  const [tab, setTab] = useState<"inbox" | "announcements" | "templates">(
    "inbox"
  );
  const [showDeleted, setShowDeleted] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            التواصل والإعلانات وقوالب البريد
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            صندوق رسائل الزوار والطلاب، الإعلانات الموجهة والإشعارات، وقوالب
            البريد المؤرشفة بالإصدارات.
          </p>
        </div>
        {tab !== "templates" && (
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
          >
            {showDeleted ? "عرض العناصر النشطة" : "عرض المحذوفات"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        <button
          type="button"
          onClick={() => {
            setTab("inbox");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "inbox"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          صندوق التواصل
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("announcements");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "announcements"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          الإعلانات والإشعارات
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("templates");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "templates"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          قوالب البريد والإصدارات
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === "inbox" && (
        <ContactInboxTab
          initialMessages={initialMessages}
          assignees={assignees}
          showDeleted={showDeleted}
          onFeedback={setFeedback}
        />
      )}
      {tab === "announcements" && (
        <AnnouncementsNotificationsTab
          initialAnnouncements={initialAnnouncements}
          initialNotifications={initialNotifications}
          roles={roles}
          users={users}
          showDeleted={showDeleted}
          onFeedback={setFeedback}
        />
      )}
      {tab === "templates" && (
        <EmailTemplatesTab
          initialTemplates={initialTemplates}
          onFeedback={setFeedback}
        />
      )}
    </div>
  );
}
