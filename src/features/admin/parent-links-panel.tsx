"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Copy, KeyRound, ShieldOff } from "lucide-react";
import {
  adminSetParentLinkStatusAction,
  generateParentInviteCodeAction,
} from "@/features/parent/parent-actions";

export function ParentLinksAdminPanel({
  childId,
  links,
}: {
  childId: string;
  links: Array<{ id: string; parent_id: string; status: string }>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <section className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--accent-gold)]">
          <KeyRound className="h-4 w-4" />
          <span>ربط ولي الأمر (بالموافقة أو رمز أحادي الاستخدام)</span>
        </h2>
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const res = await generateParentInviteCodeAction({
                childId,
                expiresInDays: 7,
              });
              if (res.ok) {
                setGeneratedCode(res.data.code);
                setMsg(res.message ?? null);
              } else {
                setMsg(res.error);
              }
            })
          }
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
        >
          توليد رمز دعوة (7 أيام)
        </button>
      </div>

      {generatedCode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3">
          <span className="font-mono text-sm font-bold text-[var(--status-success-text)]">
            {generatedCode}
          </span>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(generatedCode)}
            className="inline-flex items-center gap-1 rounded-lg border border-current px-2.5 py-1 text-[11px]"
          >
            <Copy className="h-3 w-3" />
            <span>نسخ الرمز</span>
          </button>
        </div>
      )}

      {msg && <p className="text-[var(--text-muted)]">{msg}</p>}

      {links.length === 0 ? (
        <p className="text-[var(--text-muted)]">
          لا يوجد أولياء أمور مرتبطون بهذا الطالب.
        </p>
      ) : (
        <div className="space-y-2">
          {links.map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            >
              <span className="font-mono">
                ولي الأمر: {l.parent_id.slice(0, 8)} — {l.status}
              </span>
              {l.status === "approved" && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      await adminSetParentLinkStatusAction({
                        parentId: l.parent_id,
                        childId,
                        status: "revoked",
                      });
                      router.refresh();
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600"
                >
                  <ShieldOff className="h-3 w-3" />
                  <span>إلغاء الربط</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
