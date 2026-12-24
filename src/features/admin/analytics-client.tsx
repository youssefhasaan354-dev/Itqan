"use client";

import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { CsvExportButton } from "@/components/admin/csv-export-button";

export interface AnalyticsSummaryData {
  windowDays: number;
  totalUsers: number;
  newSignupsPeriod: number;
  activeLearnersPeriod: number;
  activeEnrollments: number;
  completedLessons: number;
  certificatesIssued: number;
  paidOrders: number;
  refundedOrders: number;
  revenueByCurrency: Array<{
    currency: string;
    paid_cents: number;
    refunded_cents: number;
  }>;
  dailySignups: Array<{ day: string; count: number }>;
}

export interface LessonFunnelRow {
  lessonId: string;
  lessonTitleAr: string;
  courseTitleAr: string;
  startedLearners: number;
  completedLearners: number;
  dropoffLearners: number;
  completionRatePct: number;
}

export function AnalyticsClient({
  summary,
  funnel,
}: {
  summary: AnalyticsSummaryData;
  funnel: LessonFunnelRow[];
}) {
  const kpis = [
    { label: "إجمالي المستخدمين", value: summary.totalUsers },
    {
      label: `تسجيلات جديدة (${summary.windowDays} يوماً)`,
      value: summary.newSignupsPeriod,
    },
    {
      label: `المتعلمون النشطون (${summary.windowDays} يوماً)`,
      value: summary.activeLearnersPeriod,
    },
    { label: "التسجيلات الفعّالة", value: summary.activeEnrollments },
    { label: "الدروس المكتملة", value: summary.completedLessons },
    { label: "الشهادات الصادرة", value: summary.certificatesIssued },
    { label: "الطلبات المدفوعة", value: summary.paidOrders },
    { label: "الطلبات المستردة", value: summary.refundedOrders },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            لوحة التحليلات والإحصاءات
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            مؤشرات تجميعية خالية تماماً من البيانات الشخصية (PII)، محسوبة داخل
            قاعدة البيانات وفق صلاحية `analytics.read`.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[7, 30, 90].map((d) => (
            <Link
              key={d}
              href={`/admin/analytics?days=${d}`}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                summary.windowDays === d
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
              }`}
            >
              آخر {d} يوماً
            </Link>
          ))}
          <CsvExportButton
            filename={`itqan-analytics-${summary.windowDays}d`}
            headers={[
              "الدرس",
              "الدورة",
              "البدء",
              "الإتمام",
              "التسرب",
              "نسبة الإتمام %",
            ]}
            rows={funnel.map((r) => [
              r.lessonTitleAr,
              r.courseTitleAr,
              r.startedLearners,
              r.completedLearners,
              r.dropoffLearners,
              r.completionRatePct,
            ])}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
          >
            <p className="text-xs text-[var(--text-muted)]">{card.label}</p>
            <p className="font-display mt-2 text-2xl font-bold text-[var(--text-primary)]">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display mb-3 text-lg font-bold">
            ملخص الإيرادات (حسب العملة)
          </h2>
          {summary.revenueByCurrency.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              لا توجد عمليات مالية مسجلة بعد.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {summary.revenueByCurrency.map((rev) => (
                <li
                  key={rev.currency}
                  className="flex items-center justify-between rounded-xl bg-[var(--bg-primary)] px-4 py-2.5"
                >
                  <span className="font-mono font-bold">{rev.currency}</span>
                  <span>
                    مدفوع: {(rev.paid_cents / 100).toFixed(2)} • مسترد:{" "}
                    {(rev.refunded_cents / 100).toFixed(2)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display mb-3 text-lg font-bold">
            التسجيلات اليومية (أحدث الأيام)
          </h2>
          {summary.dailySignups.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              لا توجد تسجيلات جديدة في الفترة المحددة.
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {summary.dailySignups.slice(-10).map((d) => (
                <li
                  key={d.day}
                  className="flex items-center justify-between rounded-lg bg-[var(--bg-primary)] px-3 py-1.5"
                >
                  <span className="font-mono">{d.day}</span>
                  <span className="font-bold text-[var(--accent-gold)]">
                    {d.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <div className="mb-3 flex items-center gap-2">
          <BarChart3
            className="h-4 w-4 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <h2 className="font-display text-lg font-bold">
            أعلى الدروس تفاعلاً ونقاط التسرب (Drop-off)
          </h2>
        </div>

        {funnel.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
            لا توجد بيانات تقدم مسجلة للدروس بعد.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="sticky start-0 z-10 bg-[var(--bg-elevated)] py-2 pe-3 text-start">
                    الدرس
                  </th>
                  <th className="py-2 text-start">الدورة</th>
                  <th className="py-2 text-start">بدء التعلم</th>
                  <th className="py-2 text-start">الإتمام</th>
                  <th className="py-2 text-start">التسرب</th>
                  <th className="py-2 text-start">نسبة الإتمام</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {funnel.map((row) => (
                  <tr key={row.lessonId}>
                    <td className="sticky start-0 z-10 bg-[var(--bg-elevated)] py-2 pe-3 font-medium">
                      {row.lessonTitleAr}
                    </td>
                    <td className="py-2 text-[var(--text-muted)]">
                      {row.courseTitleAr}
                    </td>
                    <td className="py-2">{row.startedLearners}</td>
                    <td className="py-2">{row.completedLearners}</td>
                    <td className="py-2 text-amber-700 dark:text-amber-300">
                      {row.dropoffLearners}
                    </td>
                    <td className="py-2 font-bold">{row.completionRatePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
