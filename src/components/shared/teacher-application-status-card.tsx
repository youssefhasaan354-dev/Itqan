import Link from "next/link";
import { CheckCircle2, Clock3, XCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";

interface TeacherApplicationStatusCardProps {
  status: string;
  rejectionReason?: string | null;
  reviewNotes?: string | null;
  createdAt?: string | null;
}

export async function TeacherApplicationStatusCard({
  status,
  rejectionReason,
  reviewNotes,
  createdAt,
}: TeacherApplicationStatusCardProps) {
  const t = await getTranslations("auth");

  const isApproved = status === "approved";
  const isRejected = status === "rejected";

  return (
    <div
      data-testid="teacher-application-status"
      data-status={status}
      className={`rounded-3xl border p-5 sm:p-6 ${
        isApproved
          ? "border-emerald-500/40 bg-emerald-500/5"
          : isRejected
            ? "border-red-500/40 bg-red-500/5"
            : "border-[var(--border-gold)] bg-[var(--bg-secondary)]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isApproved ? (
            <CheckCircle2
              className="h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          ) : isRejected ? (
            <XCircle
              className="h-6 w-6 shrink-0 text-red-600 dark:text-red-400"
              aria-hidden="true"
            />
          ) : (
            <Clock3
              className="h-6 w-6 shrink-0 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
          )}
          <div>
            <p className="text-xs font-medium text-[var(--text-muted)]">
              {t("applicationStatusTitle")}
            </p>
            <p className="font-display text-lg font-bold text-[var(--text-primary)]">
              {isApproved
                ? t("statusApproved")
                : isRejected
                  ? t("statusRejected")
                  : t("statusPending")}
            </p>
          </div>
        </div>

        {isApproved && (
          <Link
            href="/teacher/students"
            className="inline-flex min-h-[40px] items-center rounded-full bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] hover:opacity-90"
          >
            لوحة المعلم
          </Link>
        )}
      </div>

      <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
        {isApproved
          ? t("statusApprovedDesc")
          : isRejected
            ? t("statusRejectedDesc")
            : t("statusPendingDesc")}
      </p>

      {(rejectionReason || reviewNotes) && (
        <p className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)]">
          {rejectionReason || reviewNotes}
        </p>
      )}

      {createdAt && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          {new Date(createdAt).toLocaleDateString("ar-EG", {
            dateStyle: "medium",
          })}
        </p>
      )}
    </div>
  );
}
