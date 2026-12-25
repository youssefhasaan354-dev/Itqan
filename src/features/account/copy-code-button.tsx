"use client";

import { useState } from "react";
import { Check, Copy, Printer } from "lucide-react";

export function CopyCodeButton({
  code,
  verifyPath,
}: {
  code: string;
  verifyPath: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex items-center gap-1.5 print:hidden">
      <button
        type="button"
        onClick={() => {
          const text =
            typeof window !== "undefined"
              ? `${code} — ${window.location.origin}${verifyPath}`
              : code;
          void navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--border-gold)]"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            <span>تم النسخ</span>
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>نسخ الرمز</span>
          </>
        )}
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        aria-label="طباعة الشهادة"
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--border-gold)]"
      >
        <Printer className="h-3 w-3" aria-hidden="true" />
        <span>طباعة</span>
      </button>
    </div>
  );
}
