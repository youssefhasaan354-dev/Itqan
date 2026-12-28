"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Download, Printer, Receipt } from "lucide-react";
import {
  createFeeInvoiceAction,
  recordManualFeePaymentAction,
} from "@/features/extensions/extensions-actions";
import { formatCairoDate } from "@/lib/academy/timezone";
import { formatMinorUnitsEgp } from "@/lib/payments/state-machine";
import { buildCsvDocument } from "@/lib/security/csv";

interface InvoiceRow {
  id: string;
  invoice_number: string;
  user_id: string;
  fee_type: string;
  label_ar: string;
  amount_cents: number;
  discount_cents: number;
  paid_cents: number;
  due_date: string;
  status: string;
}

interface PaymentRow {
  id: string;
  invoice_id: string;
  user_id: string;
  receipt_number: string;
  amount_cents: number;
  method: string;
  reference_code: string | null;
  paid_at: string;
}

export function FeesAdminClient({
  invoices,
  payments,
  users,
}: {
  invoices: InvoiceRow[];
  payments: PaymentRow[];
  users: Array<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [userId, setUserId] = useState(users[0]?.id ?? "");
  const [feeType, setFeeType] = useState<"monthly" | "course" | "other">(
    "monthly"
  );
  const [labelAr, setLabelAr] = useState("");
  const [amountEgp, setAmountEgp] = useState("200");
  const [discountEgp, setDiscountEgp] = useState("0");
  const [dueDate, setDueDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [payAmount, setPayAmount] = useState("200");
  const [payMethod, setPayMethod] = useState<"cash" | "wallet" | "transfer">(
    "cash"
  );
  const [payRef, setPayRef] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const userName = (id: string) =>
    users.find((u) => u.id === id)?.label ?? id.slice(0, 8);

  const today = new Date().toISOString().slice(0, 10);
  const summary = useMemo(() => {
    const totalDueCents = invoices.reduce(
      (s, i) =>
        s + Math.max(0, i.amount_cents - i.discount_cents - i.paid_cents),
      0
    );
    const totalPaidCents = payments.reduce((s, p) => s + p.amount_cents, 0);
    const overdueCount = invoices.filter(
      (i) =>
        (i.status === "due" ||
          i.status === "partial" ||
          i.status === "overdue") &&
        i.due_date < today
    ).length;
    return { totalDueCents, totalPaidCents, overdueCount };
  }, [invoices, payments, today]);

  const filteredInvoices = useMemo(
    () =>
      invoices.filter((i) => {
        if (statusFilter === "overdue") {
          return (
            (i.status === "due" ||
              i.status === "partial" ||
              i.status === "overdue") &&
            i.due_date < today
          );
        }
        return statusFilter === "all" || i.status === statusFilter;
      }),
    [invoices, statusFilter, today]
  );

  const exportCsv = () => {
    const csv = buildCsvDocument(
      [
        "رقم الفاتورة",
        "الطالب",
        "البند",
        "الإجمالي ج.م",
        "الخصم ج.م",
        "المدفوع ج.م",
        "الاستحقاق",
        "الحالة",
      ],
      filteredInvoices.map((i) => [
        i.invoice_number,
        userName(i.user_id),
        i.label_ar,
        (i.amount_cents / 100).toFixed(2),
        (i.discount_cents / 100).toFixed(2),
        (i.paid_cents / 100).toFixed(2),
        i.due_date,
        i.status,
      ])
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "academy-fees.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            دفتر الرسوم والمدفوعات اليدوية
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            تسجيل النقد والمحافظ والتحويلات البنكية وإيصالات الطباعة دون تخزين
            أي بيانات بطاقات.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>طباعة</span>
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-2 text-xs font-semibold text-[var(--accent-gold)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تصدير CSV آمن</span>
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">إجمالي المحصّل</p>
          <p className="font-display mt-1 text-2xl font-bold text-[var(--status-success-text)]">
            {formatMinorUnitsEgp(summary.totalPaidCents)}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">إجمالي المستحق</p>
          <p className="font-display mt-1 text-2xl font-bold">
            {formatMinorUnitsEgp(summary.totalDueCents)}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-500/40 bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">فواتير متأخرة</p>
          <p className="font-display mt-1 text-2xl font-bold text-amber-700">
            {summary.overdueCount}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl p-3 text-xs ${
            feedback.ok
              ? "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border border-red-500/30 bg-red-500/10 text-red-600"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await createFeeInvoiceAction({
              userId,
              feeType,
              labelAr,
              amountEgp: Number(amountEgp),
              discountEgp: Number(discountEgp),
              dueDate,
            });
            setFeedback({
              ok: res.ok,
              text: res.ok ? (res.message ?? "تم.") : res.error,
            });
            if (res.ok) {
              setLabelAr("");
              router.refresh();
            }
          });
        }}
        className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 text-xs sm:grid-cols-3 lg:grid-cols-6 print:hidden"
      >
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <select
          value={feeType}
          onChange={(e) =>
            setFeeType(e.target.value as "monthly" | "course" | "other")
          }
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
        >
          <option value="monthly">اشتراك شهري</option>
          <option value="course">رسوم دورة</option>
          <option value="other">أخرى</option>
        </select>
        <input
          required
          value={labelAr}
          onChange={(e) => setLabelAr(e.target.value)}
          placeholder="وصف البند"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
        />
        <input
          type="number"
          min={0}
          value={amountEgp}
          onChange={(e) => setAmountEgp(e.target.value)}
          placeholder="المبلغ ج.م"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
        />
        <input
          type="number"
          min={0}
          value={discountEgp}
          onChange={(e) => setDiscountEgp(e.target.value)}
          placeholder="الخصم ج.م"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
        />
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
        />
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] sm:col-span-3 lg:col-span-6"
        >
          إصدار فاتورة جديدة
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-xs print:hidden">
        {["all", "due", "partial", "overdue", "paid"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-full border px-3 py-1 ${
              statusFilter === st
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border-[var(--border-subtle)]"
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="space-y-3 text-xs">
        {filteredInvoices.map((inv) => {
          const remaining = Math.max(
            0,
            inv.amount_cents - inv.discount_cents - inv.paid_cents
          );
          return (
            <div
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div>
                <p className="font-bold">
                  {inv.label_ar} — {userName(inv.user_id)}{" "}
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    ({inv.invoice_number})
                  </span>
                </p>
                <p className="text-[var(--text-muted)]">
                  المتبقي: {formatMinorUnitsEgp(remaining)} · الاستحقاق:{" "}
                  {inv.due_date} · الحالة: {inv.status}
                </p>
              </div>
              {remaining > 0 && (
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <input
                    type="number"
                    min={1}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(
                        e.target.value as "cash" | "wallet" | "transfer"
                      )
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1"
                  >
                    <option value="cash">نقدي</option>
                    <option value="wallet">محفظة</option>
                    <option value="transfer">تحويل</option>
                  </select>
                  <input
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="مرجع (اختياري)"
                    className="w-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await recordManualFeePaymentAction({
                          invoiceId: inv.id,
                          amountEgp: Number(payAmount),
                          method: payMethod,
                          referenceCode: payRef,
                        });
                        setFeedback({
                          ok: res.ok,
                          text: res.ok ? (res.message ?? "تم.") : res.error,
                        });
                        if (res.ok) router.refresh();
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1 font-semibold text-[var(--accent-primary-fg)]"
                  >
                    <Receipt className="h-3 w-3" />
                    <span>تسجيل دفعة</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {payments.length > 0 && (
        <section className="space-y-2 border-t border-[var(--border-subtle)] pt-4 text-xs">
          <h2 className="font-display text-base font-bold">
            آخر الإيصالات المسجلة (قابلة للطباعة)
          </h2>
          {payments.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5"
            >
              <span>
                <strong className="font-mono">{p.receipt_number}</strong> —{" "}
                {userName(p.user_id)} ({p.method})
              </span>
              <span>
                {formatMinorUnitsEgp(p.amount_cents)} ·{" "}
                {formatCairoDate(p.paid_at)}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
