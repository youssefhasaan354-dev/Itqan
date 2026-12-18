"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";

export function DataErrorState({
  title = "تعذر تحميل البيانات",
  description = "حدث عطل مؤقت أثناء الاتصال بالخدمة. يُرجى المحاولة مرة أخرى.",
}: {
  title?: string;
  description?: string;
}) {
  const router = useRouter();

  return (
    <div
      dir="rtl"
      role="alert"
      className="mx-auto max-w-xl rounded-2xl border border-amber-500/35 bg-[var(--bg-elevated)] p-8 text-center"
    >
      <AlertTriangle
        className="mx-auto h-9 w-9 text-[var(--accent-gold)]"
        aria-hidden="true"
      />
      <h2 className="font-display mt-3 text-lg font-bold text-[var(--text-primary)]">
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
        {description}
      </p>
      <button
        type="button"
        onClick={() => router.refresh()}
        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>إعادة المحاولة</span>
      </button>
    </div>
  );
}
