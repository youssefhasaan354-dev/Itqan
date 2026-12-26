"use client";

import { useState } from "react";
import { BookCheck, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { SacredCelebrationNotice } from "@/components/motion/sacred-motion";
import { formatDigits } from "@/lib/numerals";
import type { KhatmaPlanSummary } from "@/lib/quran/mushaf-helpers";

interface MushafKhatmaPanelProps {
  plans: KhatmaPlanSummary[];
  currentPage: number;
  isAuthenticated: boolean;
  numeralStyle: "western" | "arabic_indic";
  onCreatePlan: (input: {
    titleAr: string;
    targetDays: number;
    startPage: number;
  }) => Promise<void>;
  onUpdateProgress: (
    planId: string,
    page: number,
    status?: "active" | "paused" | "completed"
  ) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
}

export function MushafKhatmaPanel({
  plans,
  currentPage,
  isAuthenticated,
  numeralStyle,
  onCreatePlan,
  onUpdateProgress,
  onDeletePlan,
}: MushafKhatmaPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [titleAr, setTitleAr] = useState("ختمة التلاوة اليومية");
  const [targetDays, setTargetDays] = useState(30);
  const [busy, setBusy] = useState(false);

  if (!isAuthenticated) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-muted)]">
        سجّل الدخول لمتابعة خطط الختمة وتحديد وردك اليومي من صفحات المصحف.
      </div>
    );
  }

  return (
    <section
      aria-label="خطط الختمة"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookCheck
            className="h-4 w-4 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            خطط الختمة والمتابعة اليومية
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>خطة ختمة جديدة</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              await onCreatePlan({
                titleAr: titleAr.trim() || "ختمة القرآن",
                targetDays: Math.max(1, Math.min(3650, targetDays)),
                startPage: currentPage,
              });
              setShowCreate(false);
            } finally {
              setBusy(false);
            }
          }}
          className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 sm:grid-cols-3"
        >
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
              اسم الخطة
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
              مدة الختمة (أيام)
            </label>
            <input
              type="number"
              min={1}
              max={3650}
              value={targetDays}
              onChange={(e) =>
                setTargetDays(Number.parseInt(e.target.value, 10) || 30)
              }
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] flex-1 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
            >
              {busy ? "جاري الحفظ..." : "بدء من هذه الصفحة"}
            </button>
          </div>
        </form>
      )}

      {plans.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          لم تنشئ خطة ختمة بعد. اضغط «خطة ختمة جديدة» لتحديد عدد الأيام ومتابعة
          إنجازك صفحة بصفحة.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {plans.map((plan) => {
            const totalSpan = Math.max(1, 604 - plan.startPage + 1);
            const readPages = Math.max(
              0,
              plan.currentPage - plan.startPage + 1
            );
            const pct = Math.min(
              100,
              Math.round((readPages / totalSpan) * 100)
            );
            const remainingPages = Math.max(0, 604 - plan.currentPage);
            const pagesPerDay = Math.max(
              1,
              Math.ceil(remainingPages / Math.max(1, plan.targetDays))
            );

            return (
              <div
                key={plan.id}
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {plan.titleAr}
                      </span>
                      {plan.status === "completed" && (
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      صفحة {formatDigits(plan.currentPage, numeralStyle)} من{" "}
                      {formatDigits(604, numeralStyle)} · الهدف:{" "}
                      {formatDigits(plan.targetDays, numeralStyle)} يوماً
                      {remainingPages > 0
                        ? ` (~${formatDigits(pagesPerDay, numeralStyle)} ص/يوم)`
                        : " · مكتملة"}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`حذف خطة ${plan.titleAr}`}
                    onClick={() => void onDeletePlan(plan.id)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent-gold)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[var(--accent-gold)]">
                      {formatDigits(pct, numeralStyle)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateProgress(plan.id, currentPage)
                      }
                      className="min-h-[36px] rounded-lg border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-2.5 py-1 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                    >
                      تحديث إلى ص {formatDigits(currentPage, numeralStyle)}
                    </button>
                  </div>
                  {plan.status === "completed" && (
                    <SacredCelebrationNotice
                      titleAr="هنيئاً لك إتمام هذه الختمة المباركة"
                      subtitleAr="تقبّل الله منك وجعل القرآن ربيع قلبك ونور صدرك."
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
