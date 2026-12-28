"use client";

import { useEffect, useState } from "react";
import { Info, X } from "lucide-react";

const HINT_STORAGE_KEY = "athar-mushaf-gesture-hint-dismissed-v1";

/**
 * One-time dismissible hint explaining both touch gestures and their
 * non-gesture keyboard/button alternatives (Addendum B).
 */
export function MushafGestureHint() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(HINT_STORAGE_KEY) !== "1") {
        setVisible(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  if (!visible) return null;

  return (
    <div
      role="note"
      aria-label="تلميح التحكم في المصحف"
      data-mushaf-gesture-hint="true"
      className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
    >
      <div className="flex items-start gap-2">
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
        <p className="leading-relaxed">
          انقر أي كلمة (أو اضغط <kbd className="rounded border px-1">Enter</kbd>
          ) لمعناها وجذرها وصرفها، واضغط مطوّلاً على الآية أو انقر زر رقم/قائمة
          الآية لفتح التفسير والإعراب والقراءات.
        </p>
      </div>
      <button
        type="button"
        aria-label="إخفاء التلميح"
        onClick={() => {
          setVisible(false);
          try {
            localStorage.setItem(HINT_STORAGE_KEY, "1");
          } catch {
            // Ignore
          }
        }}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
