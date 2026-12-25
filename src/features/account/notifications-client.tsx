"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/features/account/account-actions";

export interface NotificationItem {
  id: string;
  titleAr: string;
  bodyAr: string;
  actionUrl: string | null;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export function NotificationsClient({
  initialItems,
}: {
  initialItems: NotificationItem[];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [items, setItems] = useState(initialItems);
  const [isPending, startTransition] = useTransition();

  const unreadCount = items.filter((n) => !n.isRead).length;
  const visible = filter === "unread" ? items.filter((n) => !n.isRead) : items;

  function handleMarkRead(id: string) {
    startTransition(async () => {
      const res = await markNotificationReadAction(id);
      if (res.ok) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, isRead: true } : item
          )
        );
        router.refresh();
      }
    });
  }

  function handleMarkAll() {
    startTransition(async () => {
      const res = await markAllNotificationsReadAction();
      if (res.ok) {
        setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
        router.refresh();
      }
    });
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
            <Bell
              className="h-6 w-6 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>الإشعارات ({unreadCount} غير مقروء)</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            تنبيهات الدورات والشهادات ورسائل الإدارة الموجهة لحسابك.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              filter === "all"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            }`}
          >
            الكل ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("unread")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              filter === "unread"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            }`}
          >
            غير المقروءة ({unreadCount})
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-gold)] disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>تمييز الكل كمقروء</span>
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="لا توجد إشعارات"
          description={
            filter === "unread"
              ? "جميع إشعاراتك مقروءة حالياً."
              : "لم تصلك أي تنبيهات بعد."
          }
        />
      ) : (
        <ul className="space-y-3">
          {visible.map((item) => (
            <li
              key={item.id}
              className={`rounded-2xl border p-5 transition-colors ${
                item.isRead
                  ? "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  : "border-[var(--border-gold)] bg-[var(--bg-secondary)]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {!item.isRead && (
                      <span
                        className="inline-block h-2 w-2 rounded-full bg-[var(--accent-gold)]"
                        aria-label="غير مقروء"
                      />
                    )}
                    <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {item.titleAr}
                    </h2>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.bodyAr}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {new Date(item.createdAt).toLocaleString("ar-EG")}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {item.actionUrl && item.actionUrl.startsWith("/") && (
                    <Link
                      href={item.actionUrl}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]"
                    >
                      <span>عرض</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  )}
                  {!item.isRead && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleMarkRead(item.id)}
                      className="rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
                    >
                      تمييز كمقروء
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
