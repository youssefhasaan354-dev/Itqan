"use client";

import { useState, useTransition } from "react";
import {
  toggleDeletePricingPlanAction,
  upsertPricingPlanAction,
} from "@/features/admin/commerce-actions";
import type { SimpleOption } from "@/features/admin/commerce/coupons-enrollments-tabs";

export interface AdminPricingPlanRow {
  id: string;
  slug: string;
  nameAr: string;
  descriptionAr: string;
  priceCents: number;
  currency: string;
  billingPeriod: "one_time" | "monthly" | "yearly";
  features: string[];
  includedCourseIds: string[];
  isHighlighted: boolean;
  sortOrder: number;
  status: "draft" | "published" | "scheduled" | "archived";
  deletedAt: string | null;
}

const PERIOD_LABELS: Record<AdminPricingPlanRow["billingPeriod"], string> = {
  one_time: "دفعة واحدة",
  monthly: "شهري",
  yearly: "سنوي",
};

const STATUS_LABELS: Record<AdminPricingPlanRow["status"], string> = {
  draft: "مسودة (مخفية)",
  published: "منشورة",
  scheduled: "مجدولة",
  archived: "مؤرشفة",
};

export function PricingPlansTab({
  initialPlans,
  courses,
  showDeleted,
  onFeedback,
}: {
  initialPlans: AdminPricingPlanRow[];
  courses: SimpleOption[];
  showDeleted: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [plans, setPlans] = useState(initialPlans);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [priceMajor, setPriceMajor] = useState("0");
  const [currency, setCurrency] = useState("EGP");
  const [billingPeriod, setBillingPeriod] =
    useState<AdminPricingPlanRow["billingPeriod"]>("monthly");
  const [featuresText, setFeaturesText] = useState("");
  const [includedCourseIds, setIncludedCourseIds] = useState<string[]>([]);
  const [isHighlighted, setIsHighlighted] = useState(false);
  const [sortOrder, setSortOrder] = useState("0");
  const [status, setStatus] = useState<AdminPricingPlanRow["status"]>("draft");
  const [isPending, startTransition] = useTransition();

  const visiblePlans = plans.filter((p) =>
    showDeleted ? Boolean(p.deletedAt) : !p.deletedAt
  );

  function resetForm() {
    setEditingId(null);
    setSlug("");
    setNameAr("");
    setDescriptionAr("");
    setPriceMajor("0");
    setCurrency("EGP");
    setBillingPeriod("monthly");
    setFeaturesText("");
    setIncludedCourseIds([]);
    setIsHighlighted(false);
    setSortOrder("0");
    setStatus("draft");
  }

  function startEdit(plan: AdminPricingPlanRow) {
    setEditingId(plan.id);
    setSlug(plan.slug);
    setNameAr(plan.nameAr);
    setDescriptionAr(plan.descriptionAr);
    setPriceMajor((plan.priceCents / 100).toFixed(2).replace(/\.00$/, ""));
    setCurrency(plan.currency);
    setBillingPeriod(plan.billingPeriod);
    setFeaturesText(plan.features.join("\n"));
    setIncludedCourseIds(plan.includedCourseIds);
    setIsHighlighted(plan.isHighlighted);
    setSortOrder(String(plan.sortOrder));
    setStatus(plan.status);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericPrice = Number.parseFloat(priceMajor);
    const priceCents =
      Number.isFinite(numericPrice) && numericPrice >= 0
        ? Math.round(numericPrice * 100)
        : 0;
    const features = featuresText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await upsertPricingPlanAction({
        id: editingId ?? undefined,
        slug,
        nameAr,
        descriptionAr,
        priceCents,
        currency,
        billingPeriod,
        features,
        includedCourseIds,
        isHighlighted,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        status,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }

      const nextRow: AdminPricingPlanRow = {
        id: res.data.id,
        slug: slug.trim().toLowerCase(),
        nameAr: nameAr.trim(),
        descriptionAr: descriptionAr.trim(),
        priceCents,
        currency: currency.trim().toUpperCase() || "EGP",
        billingPeriod,
        features,
        includedCourseIds,
        isHighlighted,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        status,
        deletedAt: null,
      };

      setPlans((prev) =>
        editingId
          ? prev.map((p) => (p.id === editingId ? nextRow : p))
          : [nextRow, ...prev]
      );
      resetForm();
      onFeedback({ type: "ok", text: res.message });
    });
  }

  function handleToggleDelete(plan: AdminPricingPlanRow) {
    const restore = Boolean(plan.deletedAt);
    startTransition(async () => {
      const res = await toggleDeletePricingPlanAction({
        id: plan.id,
        restore,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setPlans((prev) =>
        prev.map((p) =>
          p.id === plan.id
            ? { ...p, deletedAt: restore ? null : new Date().toISOString() }
            : p
        )
      );
      onFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {editingId ? "تعديل الباقة" : "إضافة باقة جديدة"}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              الباقات الجديدة تُحفظ كمسودة افتراضياً ولا تظهر في الصفحة العامة إلا
              بعد نشرها.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs"
            >
              إلغاء التعديل
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              اسم الباقة بالعربية
            </label>
            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder="مثال: الباقة التأسيسية"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              المعرّف البرمجي (Slug)
            </label>
            <input
              type="text"
              required
              dir="ltr"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="starter-plan"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              السعر (بالجنيه المصري مثلاً)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              dir="ltr"
              value={priceMajor}
              onChange={(e) => setPriceMajor(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              دورية الاشتراك
            </label>
            <select
              value={billingPeriod}
              onChange={(e) =>
                setBillingPeriod(
                  e.target.value as AdminPricingPlanRow["billingPeriod"]
                )
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="monthly">شهري</option>
              <option value="yearly">سنوي</option>
              <option value="one_time">دفعة واحدة</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              الوصف المختصر
            </label>
            <textarea
              rows={3}
              value={descriptionAr}
              onChange={(e) => setDescriptionAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              المزايا (سطر لكل ميزة)
            </label>
            <textarea
              rows={3}
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              placeholder={"وصول كامل للدروس\nاختبارات تقويمية"}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
        </div>

        {courses.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              الدورات المشمولة (اختياري)
            </span>
            <div className="flex flex-wrap gap-2">
              {courses.map((course) => {
                const checked = includedCourseIds.includes(course.id);
                return (
                  <label
                    key={course.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setIncludedCourseIds((prev) =>
                          e.target.checked
                            ? [...prev, course.id]
                            : prev.filter((id) => id !== course.id)
                        )
                      }
                    />
                    <span>{course.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex flex-wrap items-center gap-4">
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as AdminPricingPlanRow["status"])
              }
              aria-label="حالة الباقة"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="draft">مسودة (مخفية)</option>
              <option value="published">منشورة</option>
              <option value="archived">مؤرشفة</option>
            </select>

            <input
              type="text"
              dir="ltr"
              value={currency}
              maxLength={5}
              onChange={(e) => setCurrency(e.target.value)}
              aria-label="العملة"
              className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />

            <input
              type="number"
              min="0"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              aria-label="الترتيب"
              className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={isHighlighted}
                onChange={(e) => setIsHighlighted(e.target.checked)}
              />
              <span>باقة مميزة</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            {isPending
              ? "جارٍ الحفظ..."
              : editingId
                ? "حفظ التعديلات"
                : "إضافة الباقة"}
          </button>
        </div>
      </form>

      {visiblePlans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">
          لا توجد باقات أسعار{" "}
          {showDeleted
            ? "في سلة المحذوفات."
            : "مضافة بعد. أضف أول باقة من النموذج أعلاه."}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visiblePlans.map((plan) => (
            <div
              key={plan.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    {plan.nameAr}
                  </h3>
                  <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium">
                    {STATUS_LABELS[plan.status]}
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                  {plan.slug} • {PERIOD_LABELS[plan.billingPeriod]} •{" "}
                  {(plan.priceCents / 100).toFixed(2).replace(/\.00$/, "")}{" "}
                  {plan.currency}
                </p>
                {plan.descriptionAr && (
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    {plan.descriptionAr}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {!plan.deletedAt && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => startEdit(plan)}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:border-[var(--border-gold)]"
                  >
                    تعديل
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleToggleDelete(plan)}
                  className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-300"
                >
                  {plan.deletedAt ? "استعادة" : "حذف"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
