"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  signInWithMagicLinkAction,
  signInWithPasswordAction,
  type AuthActionState,
} from "../actions";

const INITIAL_STATE: AuthActionState = { status: "idle" };

interface LoginFormProps {
  redirectTo?: string;
  supabaseReady: boolean;
  googleOAuthEnabled: boolean;
}

export function LoginForm({
  redirectTo,
  supabaseReady,
  googleOAuthEnabled,
}: LoginFormProps) {
  const t = useTranslations("auth");
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [pwState, pwAction, pwPending] = useActionState(
    signInWithPasswordAction,
    INITIAL_STATE
  );
  const [magicState, magicAction, magicPending] = useActionState(
    signInWithMagicLinkAction,
    INITIAL_STATE
  );

  const activeState = mode === "password" ? pwState : magicState;
  const isPending = mode === "password" ? pwPending : magicPending;

  return (
    <div className="mx-auto w-full max-w-md rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 shadow-sm">
      <div className="text-center">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t("loginTitle")}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">
          {t("loginSubtitle")}
        </p>
      </div>

      {!supabaseReady && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
        >
          {t("authDisabledWarning")}
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-secondary)] p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setMode("password")}
          className={`rounded-lg py-2 transition-colors ${
            mode === "password"
              ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs"
              : "text-[var(--text-muted)]"
          }`}
        >
          كلمة المرور
        </button>
        <button
          type="button"
          onClick={() => setMode("magic")}
          className={`rounded-lg py-2 transition-colors ${
            mode === "magic"
              ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs"
              : "text-[var(--text-muted)]"
          }`}
        >
          رابط سريع
        </button>
      </div>

      {activeState.message && (
        <div
          role="alert"
          className={`mt-4 rounded-xl p-3 text-xs font-medium ${
            activeState.status === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {activeState.message}
        </div>
      )}

      {mode === "password" ? (
        <form action={pwAction} className="mt-6 space-y-4">
          <input type="hidden" name="redirectTo" value={redirectTo ?? ""} />
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("email")}
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                {t("password")}
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-[var(--accent-gold)] hover:underline"
              >
                {t("forgotLink")}
              </Link>
            </div>
            <input
              id="login-password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="current-password"
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={isPending || !supabaseReady}
            className="w-full rounded-full bg-[var(--accent-primary)] py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? "..." : t("submitLogin")}
          </button>
        </form>
      ) : (
        <form action={magicAction} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="magic-email"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("email")}
            </label>
            <input
              id="magic-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={isPending || !supabaseReady}
            className="w-full rounded-full bg-[var(--accent-primary)] py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? "..." : t("submitMagicLink")}
          </button>
        </form>
      )}

      {googleOAuthEnabled && (
        <div className="mt-4">
          <div className="gold-hairline my-4" aria-hidden="true" />
          <p className="text-center text-xs text-[var(--text-muted)]">
            {t("googleSignIn")}
          </p>
        </div>
      )}

      <p className="mt-6 text-center text-xs text-[var(--text-muted)]">
        {t("noAccount")}{" "}
        <Link
          href="/register"
          className="font-semibold text-[var(--accent-gold)] hover:underline"
        >
          {t("submitRegister")}
        </Link>
      </p>
    </div>
  );
}
