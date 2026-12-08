"use client";

import { ExternalLink } from "lucide-react";
import { useState, useTransition } from "react";
import { getAuthorizedSessionJoinUrlAction } from "@/features/admin/session-actions";

export function LiveSessionJoinButton({ sessionId }: { sessionId: string }) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleRequestJoin() {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await getAuthorizedSessionJoinUrlAction(sessionId);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setJoinUrl(res.data.joinUrl);
    });
  }

  return (
    <div className="space-y-2 pt-2">
      {joinUrl ? (
        <a
          href={joinUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span>الدخول للحلقة الآن</span>
        </a>
      ) : (
        <button
          type="button"
          disabled={isPending}
          onClick={handleRequestJoin}
          className="rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-medium text-[var(--accent-gold)] disabled:opacity-60"
        >
          {isPending ? "جارٍ التحقق..." : "التحقق من رابط الدخول"}
        </button>
      )}
      {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
    </div>
  );
}
