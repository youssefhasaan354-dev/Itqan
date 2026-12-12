"use client";

import { RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { CsvExportButton } from "@/components/admin/csv-export-button";
import {
  bulkCouponsActiveAction,
  bulkEnrollmentsStatusAction,
  grantManualEnrollmentAction,
  restoreCouponAction,
  softDeleteCouponAction,
  updateEnrollmentStatusAction,
  upsertCouponAction,
} from "@/features/admin/commerce-actions";

export interface AdminCouponRow {
  id: string;
  code: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  maxUses: number | null;
  usedCount: number;
  validFrom: string | null;
  validUntil: string | null;
  courseId: string | null;
  isActive: boolean;
  deletedAt: string | null;
}

export interface AdminEnrollmentRow {
  id: string;
  userId: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  source: "purchase" | "free" | "manual_grant";
  status: "active" | "revoked" | "expired";
  grantReason: string;
  enrolledAt: string;
  expiresAt: string | null;
}

export interface SimpleOption {
  id: string;
  label: string;
}

export function CouponsTab({
  initialCoupons,
  courses,
  showDeleted,
  onFeedback,
}: {
  initialCoupons: AdminCouponRow[];
  courses: SimpleOption[];
  showDeleted: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [coupons, setCoupons] = useState(initialCoupons);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "fixed">(
    "percent"
  );
  const [discountValue, setDiscountValue] = useState(10);
  const [maxUses, setMaxUses] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [courseId, setCourseId] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [isPending, startTransition] = useTransition();

  function reset() {
    setEditingId(undefined);
    setCode("");
    setDiscountType("percent");
    setDiscountValue(10);
    setMaxUses("");
    setValidUntil("");
    setCourseId("");
    setIsActive(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertCouponAction({
        id: editingId,
        code,
        discountType,
        discountValue,
        maxUses: maxUses ? Number(maxUses) : null,
        validFrom: null,
        validUntil: validUntil ? new Date(validUntil).toISOString() : null,
        courseId: courseId || null,
        isActive,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      const next: AdminCouponRow = {
        id: res.data.id,
        code: code.trim().toUpperCase(),
        discountType,
        discountValue,
        maxUses: maxUses ? Number(maxUses) : null,
        usedCount: 0,
        validFrom: null,
        validUntil: validUntil ? new Date(validUntil).toISOString() : null,
        courseId: courseId || null,
        isActive,
        deletedAt: null,
      };
      setCoupons((prev) =>
        editingId
          ? prev.map((c) => (c.id === editingId ? { ...c, ...next } : c))
          : [next, ...prev]
      );
      onFeedback({ type: "ok", text: res.message });
      reset();
    });
  }

  function handleBulk(active: boolean) {
    if (selectedIds.length === 0) return;
    startTransition(async () => {
      const res = await bulkCouponsActiveAction({
        ids: selectedIds,
        isActive: active,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setCoupons((prev) =>
        prev.map((c) =>
          selectedIds.includes(c.id) ? { ...c, isActive: active } : c
        )
      );
      setSelectedIds([]);
      onFeedback({ type: "ok", text: res.message });
    });
  }

  const visible = coupons.filter((c) =>
    showDeleted ? Boolean(c.deletedAt) : !c.deletedAt
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={selectedIds.length === 0 || isPending}
            onClick={() => handleBulk(true)}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs disabled:opacity-50"
          >
            تفعيل المحدد ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || isPending}
            onClick={() => handleBulk(false)}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs disabled:opacity-50"
          >
            تعطيل المحدد
          </button>
        </div>
        <CsvExportButton
          filename="itqan-coupons"
          headers={[
            "الرمز",
            "النوع",
            "القيمة",
            "الاستخدام",
            "الحد الأقصى",
            "نشط",
          ]}
          rows={visible.map((c) => [
            c.code,
            c.discountType,
            c.discountValue,
            c.usedCount,
            c.maxUses ?? "مفتوح",
            c.isActive ? "نعم" : "لا",
          ])}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
        >
          <h2 className="font-display text-lg font-bold">
            {editingId ? "تعديل القسيمة" : "إضافة قسيمة خصم"}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">
                رمز القسيمة
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="RAMADAN25"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                نوع الخصم
              </label>
              <select
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value as "percent" | "fixed")
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                <option value="percent">نسبة مئوية (%)</option>
                <option value="fixed">مبلغ ثابت (قرش/هـ)</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">القيمة</label>
              <input
                type="number"
                min={1}
                required
                value={discountValue}
                onChange={(e) => setDiscountValue(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                الحد الأقصى
              </label>
              <input
                type="number"
                min={1}
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="مفتوح"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">تنتهي في</label>
              <input
                type="datetime-local"
                dir="ltr"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              دورة محددة (اختياري)
            </label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">كل الدورات</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>قسيمة مفعّلة</span>
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            حفظ القسيمة
          </button>
        </form>

        <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-lg font-bold">
            القسائم ({visible.length})
          </h2>
          {visible.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
              لا توجد قسائم لعرضها.
            </p>
          ) : (
            <ul className="space-y-2">
              {visible.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                >
                  <div className="flex items-center gap-2.5">
                    {!c.deletedAt && (
                      <input
                        type="checkbox"
                        aria-label={`تحديد ${c.code}`}
                        checked={selectedIds.includes(c.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, c.id]
                              : prev.filter((x) => x !== c.id)
                          )
                        }
                      />
                    )}
                    <div>
                      <p className="font-mono text-sm font-bold">{c.code}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {c.discountType === "percent"
                          ? `${c.discountValue}%`
                          : c.discountValue}{" "}
                        • الاستخدام: {c.usedCount}/{c.maxUses ?? "∞"} •{" "}
                        {c.isActive ? "نشط" : "معطل"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {c.deletedAt ? (
                      <button
                        type="button"
                        onClick={() =>
                          startTransition(async () => {
                            const res = await restoreCouponAction(c.id);
                            if (res.ok) {
                              setCoupons((p) =>
                                p.map((x) =>
                                  x.id === c.id ? { ...x, deletedAt: null } : x
                                )
                              );
                            }
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2 py-1 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>استعادة</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(c.id);
                            setCode(c.code);
                            setDiscountType(c.discountType);
                            setDiscountValue(c.discountValue);
                            setMaxUses(c.maxUses ? String(c.maxUses) : "");
                            setCourseId(c.courseId ?? "");
                            setIsActive(c.isActive);
                          }}
                          className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-xs"
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startTransition(async () => {
                              const res = await softDeleteCouponAction(c.id);
                              if (res.ok) {
                                setCoupons((p) =>
                                  p.map((x) =>
                                    x.id === c.id
                                      ? {
                                          ...x,
                                          deletedAt: new Date().toISOString(),
                                        }
                                      : x
                                  )
                                );
                              }
                            })
                          }
                          aria-label="حذف"
                          className="rounded-lg border border-red-500/30 p-1 text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function EnrollmentsTab({
  initialEnrollments,
  users,
  courses,
  onFeedback,
}: {
  initialEnrollments: AdminEnrollmentRow[];
  users: SimpleOption[];
  courses: SimpleOption[];
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [enrollments, setEnrollments] = useState(initialEnrollments);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [userId, setUserId] = useState(users[0]?.id ?? "");
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [grantReason, setGrantReason] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleGrant(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await grantManualEnrollmentAction({
        userId,
        courseId,
        expiresAt: null,
        grantReason,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      const studentName = users.find((u) => u.id === userId)?.label ?? "الطالب";
      const courseTitle =
        courses.find((c) => c.id === courseId)?.label ?? "الدورة";
      const next: AdminEnrollmentRow = {
        id: res.data.id,
        userId,
        studentName,
        courseId,
        courseTitle,
        source: "manual_grant",
        status: "active",
        grantReason: grantReason.trim(),
        enrolledAt: new Date().toISOString(),
        expiresAt: null,
      };
      setEnrollments((prev) => [
        next,
        ...prev.filter((eRow) => eRow.id !== next.id),
      ]);
      setGrantReason("");
      onFeedback({ type: "ok", text: res.message });
    });
  }

  function handleBulkStatus(status: "active" | "revoked") {
    if (selectedIds.length === 0) return;
    startTransition(async () => {
      const res = await bulkEnrollmentsStatusAction({
        ids: selectedIds,
        status,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setEnrollments((prev) =>
        prev.map((row) =>
          selectedIds.includes(row.id) ? { ...row, status } : row
        )
      );
      setSelectedIds([]);
      onFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            disabled={selectedIds.length === 0 || isPending}
            onClick={() => handleBulkStatus("active")}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs disabled:opacity-50"
          >
            تفعيل المحدد ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || isPending}
            onClick={() => handleBulkStatus("revoked")}
            className="rounded-xl border border-red-500/30 px-3 py-1.5 text-xs text-red-600 disabled:opacity-50"
          >
            إلغاء صلاحية المحدد
          </button>
        </div>

        <CsvExportButton
          filename="itqan-enrollments"
          headers={[
            "الطالب",
            "الدورة",
            "المصدر",
            "الحالة",
            "سبب المنح",
            "التاريخ",
          ]}
          rows={enrollments.map((eRow) => [
            eRow.studentName,
            eRow.courseTitle,
            eRow.source,
            eRow.status,
            eRow.grantReason,
            eRow.enrolledAt,
          ])}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleGrant}
          className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
        >
          <h2 className="font-display text-lg font-bold">
            منح تسجيل يدوي لدورة (موثّق بالتدقيق)
          </h2>
          <div>
            <label className="mb-1 block text-xs font-medium">الطالب</label>
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">الدورة</label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              سبب المنح اليدوي (إلزامي)
            </label>
            <textarea
              rows={2}
              required
              value={grantReason}
              onChange={(e) => setGrantReason(e.target.value)}
              placeholder="مثال: منحة دراسية / تسجيل محوّل"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            منح الصلاحية الآن
          </button>
        </form>

        <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-lg font-bold">
            التسجيلات ({enrollments.length})
          </h2>
          {enrollments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
              لا توجد تسجيلات مسجلة بعد.
            </p>
          ) : (
            <ul className="space-y-2">
              {enrollments.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label={`تحديد ${row.studentName}`}
                      checked={selectedIds.includes(row.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked
                            ? [...prev, row.id]
                            : prev.filter((x) => x !== row.id)
                        )
                      }
                    />
                    <div>
                      <p className="font-semibold">
                        {row.studentName} — {row.courseTitle}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        {row.source} • {row.status}{" "}
                        {row.grantReason ? `• ${row.grantReason}` : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const nextStatus =
                          row.status === "active" ? "revoked" : "active";
                        const res = await updateEnrollmentStatusAction({
                          id: row.id,
                          status: nextStatus,
                        });
                        if (res.ok) {
                          setEnrollments((p) =>
                            p.map((x) =>
                              x.id === row.id ? { ...x, status: nextStatus } : x
                            )
                          );
                        }
                      })
                    }
                    className="rounded-lg border border-[var(--border-subtle)] px-2 py-1"
                  >
                    {row.status === "active" ? "سحب" : "تفعيل"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
