"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { forgotPasswordAction, type AuthActionState } from "../actions";

const INITIAL_STATE: AuthActionState = { status: "idle" };

export function ForgotPasswordForm({
  supabaseReady,
}: {
  supabaseReady: boolean;
}) {
  const t = useTranslations("auth");
  const [state, action, isPending] = useActionState(
    forgotPasswordAction,
    INITIAL_STATE
  );

  return (
    <div className="mx-auto w-full max-w-md rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 shadow-sm">
      <h1 className="font-display text-center text-2xl font-bold text-[var(--text-primary)]">
        {t("forgotTitle")}
      </h1>
      <p className="mt-1.5 text-center text-sm text-[var(--text-muted)]">
        {t("forgotSubtitle")}
      </p>

      {state.message && (
        <div
          role="alert"
          className={`mt-4 rounded-xl p-3 text-xs font-medium ${
            state.status === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {state.message}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="forgot-email"
            className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
          >
            {t("email")}
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            required
            dir="ltr"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
          />
        </div>
        <button
          type="submit"
          disabled={isPending || !supabaseReady}
          className="w-full rounded-full bg-[var(--accent-primary)] py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? "..." : t("submitForgot")}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[var(--text-muted)]">
        <Link
          href="/login"
          className="font-semibold text-[var(--accent-gold)] hover:underline"
        >
          {t("loginTitle")}
        </Link>
      </p>
    </div>
  );
}
