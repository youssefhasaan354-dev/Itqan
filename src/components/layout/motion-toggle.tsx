"use client";

import { Accessibility } from "lucide-react";
import { useMotionSettings } from "@/components/providers/motion-provider";

export function MotionToggle({ compact = false }: { compact?: boolean }) {
  const { userReducedMotion, toggleUserReducedMotion } = useMotionSettings();

  return (
    <button
      type="button"
      onClick={toggleUserReducedMotion}
      aria-pressed={userReducedMotion}
      aria-label={
        userReducedMotion
          ? "تقليل الحركة مفعّل — اضغط لإعادة الحركة"
          : "تقليل الحركة — إيقاف التأثيرات الحركية"
      }
      title={userReducedMotion ? "إعادة تأثيرات الحركة" : "تقليل الحركة"}
      className={
        compact
          ? `inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 text-xs font-medium transition-colors ${
              userReducedMotion
                ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-gold)]"
            }`
          : `inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
              userReducedMotion
                ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:border-[var(--border-gold)]"
            }`
      }
    >
      <span className="inline-flex items-center gap-2">
        <Accessibility className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!compact && <span>تقليل الحركة</span>}
      </span>
      {!compact && (
        <span className="text-xs opacity-80">
          {userReducedMotion ? "مفعّل" : "تلقائي"}
        </span>
      )}
    </button>
  );
}
