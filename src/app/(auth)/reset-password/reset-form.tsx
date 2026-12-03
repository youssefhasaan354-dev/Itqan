"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { resetPasswordAction, type AuthActionState } from "../actions";

const INITIAL_STATE: AuthActionState = { status: "idle" };

export function ResetPasswordForm({
  supabaseReady,
}: {
  supabaseReady: boolean;
}) {
  const t = useTranslations("auth");
  const [state, action, isPending] = useActionState(
    resetPasswordAction,
    INITIAL_STATE
  );

  return (
    <div className="mx-auto w-full max-w-md rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 shadow-sm">
      <h1 className="font-display text-center text-2xl font-bold text-[var(--text-primary)]">
        {t("resetTitle")}
      </h1>

      {state.message && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs font-medium text-red-700 dark:text-red-300"
        >
          {state.message}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="reset-password"
            className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
          >
            {t("password")}
          </label>
          <input
            id="reset-password"
            name="password"
            type="password"
            required
            minLength={8}
            dir="ltr"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
          />
        </div>
        <div>
          <label
            htmlFor="reset-confirm"
            className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
          >
            {t("confirmPassword")}
          </label>
          <input
            id="reset-confirm"
            name="confirmPassword"
            type="password"
            required
            minLength={8}
            dir="ltr"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
          />
        </div>
        <button
          type="submit"
          disabled={isPending || !supabaseReady}
          className="w-full rounded-full bg-[var(--accent-primary)] py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? "..." : t("submitReset")}
        </button>
      </form>
    </div>
  );
}
