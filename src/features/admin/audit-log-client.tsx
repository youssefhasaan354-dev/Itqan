"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import type { Json } from "@/lib/supabase/types";

export interface AuditEntryItem {
  id: string;
  actorName: string;
  impersonatorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: Json | null;
  afterData: Json | null;
  createdAt: string;
}

interface AuditLogClientProps {
  entries: AuditEntryItem[];
  actors: Array<{ id: string; label: string }>;
  initialFilters: {
    actorId: string;
    entityType: string;
    action: string;
    from: string;
    to: string;
  };
}

export function AuditLogClient({
  entries,
  actors,
  initialFilters,
}: AuditLogClientProps) {
  const t = useTranslations("admin.audit");
  const router = useRouter();
  const [actorId, setActorId] = useState(initialFilters.actorId);
  const [entityType, setEntityType] = useState(initialFilters.entityType);
  const [action, setAction] = useState(initialFilters.action);
  const [from, setFrom] = useState(initialFilters.from);
  const [to, setTo] = useState(initialFilters.to);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (actorId) params.set("actor", actorId);
    if (entityType) params.set("entity", entityType);
    if (action) params.set("action", action);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const qs = params.toString();
    router.push(qs ? `/admin/audit-log?${qs}` : "/admin/audit-log");
  };

  const handleReset = () => {
    setActorId("");
    setEntityType("");
    setAction("");
    setFrom("");
    setTo("");
    router.push("/admin/audit-log");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t("heading")}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{t("subtitle")}</p>
      </div>

      <form
        onSubmit={handleApply}
        className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <select
          value={actorId}
          onChange={(e) => setActorId(e.target.value)}
          aria-label="الفاعل"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
        >
          <option value="">كل المسؤولين</option>
          {actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>

        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          aria-label={t("filterEntity")}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
        >
          <option value="">{t("filterEntity")}</option>
          <option value="site_settings">site_settings</option>
          <option value="profiles">profiles</option>
          <option value="roles">roles</option>
          <option value="media_assets">media_assets</option>
        </select>

        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          aria-label={t("filterAction")}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
        >
          <option value="">{t("filterAction")}</option>
          <option value="create">create</option>
          <option value="update">update</option>
          <option value="role_change">role_change</option>
          <option value="user_suspend">user_suspend</option>
          <option value="user_unsuspend">user_unsuspend</option>
          <option value="impersonate_start">impersonate_start</option>
          <option value="impersonate_end">impersonate_end</option>
          <option value="soft_delete">soft_delete</option>
          <option value="upload_brand_asset">upload_brand_asset</option>
          <option value="bootstrap_super_admin">bootstrap_super_admin</option>
        </select>

        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          aria-label="من تاريخ"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          aria-label="إلى تاريخ"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
        />

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="flex-1 rounded-xl bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            {t("applyFilter")}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
          >
            {t("resetFilter")}
          </button>
        </div>
      </form>

      {entries.length === 0 ? (
        <EmptyState title={t("empty")} description="" />
      ) : (
        <div className="space-y-3">
          {entries.map((entry) => {
            const open = expandedId === entry.id;
            return (
              <div
                key={entry.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md bg-[var(--emerald)] px-2 py-0.5 font-mono text-[11px] text-[var(--gold-light)]">
                        {entry.action}
                      </span>
                      <span className="font-mono text-[var(--accent-gold)]">
                        {entry.entityType}
                        {entry.entityId ? `#${entry.entityId.slice(0, 8)}` : ""}
                      </span>
                      <span className="text-[var(--text-primary)]">
                        بواسطة: <strong>{entry.actorName}</strong>
                      </span>
                      {entry.impersonatorName && (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                          عبر انتحال: {entry.impersonatorName}
                        </span>
                      )}
                    </div>
                    <p
                      dir="ltr"
                      className="text-end text-[11px] text-[var(--text-muted)] sm:text-start"
                    >
                      {new Date(entry.createdAt).toLocaleString("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "medium",
                      })}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : entry.id)}
                    className="rounded-lg border border-[var(--border-gold)] px-3 py-1.5 text-xs font-medium text-[var(--accent-gold)]"
                  >
                    {open ? "إخفاء التفاصيل" : "عرض قبل / بعد"}
                  </button>
                </div>

                {open && (
                  <div className="mt-4 grid gap-3 border-t border-[var(--border-subtle)] pt-4 md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-xs font-semibold text-[var(--text-muted)]">
                        {t("before")}
                      </p>
                      <pre
                        dir="ltr"
                        className="max-h-60 overflow-auto rounded-xl bg-[var(--bg-primary)] p-3 text-[11px] text-[var(--text-secondary)]"
                      >
                        {JSON.stringify(entry.beforeData, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold text-[var(--text-muted)]">
                        {t("after")}
                      </p>
                      <pre
                        dir="ltr"
                        className="max-h-60 overflow-auto rounded-xl bg-[var(--bg-primary)] p-3 text-[11px] text-[var(--text-secondary)]"
                      >
                        {JSON.stringify(entry.afterData, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
