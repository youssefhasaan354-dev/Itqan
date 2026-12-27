"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { KeyRound } from "lucide-react";
import { redeemParentInviteCodeAction } from "@/features/parent/parent-actions";

export function ParentInviteRedeemForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setMsg(null);
          const res = await redeemParentInviteCodeAction(code);
          setMsg({
            ok: res.ok,
            text: res.ok ? (res.message ?? "تم الربط.") : res.error,
          });
          if (res.ok) {
            setCode("");
            router.refresh();
          }
        });
      }}
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
    >
      <div className="flex items-center gap-2 text-sm font-bold text-[var(--accent-gold)]">
        <KeyRound className="h-4 w-4" />
        <span>ربط طالب برمز الدعوة أحادي الاستخدام:</span>
      </div>
      <input
        type="text"
        dir="ltr"
        required
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="PRNT-XXXXXXXXXX"
        className="min-w-[200px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 font-mono text-xs"
      />
      <button
        type="submit"
        disabled={isPending}
        className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        {isPending ? "جارٍ التحقق..." : "ربط الحساب"}
      </button>
      {msg && (
        <p
          role="alert"
          className={`w-full text-xs ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
    </form>
  );
}
