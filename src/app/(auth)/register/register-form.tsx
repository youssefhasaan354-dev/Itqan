"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ArrowLeft, BookOpen, GraduationCap, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { registerAction, type AuthActionState } from "../actions";

const INITIAL_STATE: AuthActionState = { status: "idle" };

export function RegisterForm({ supabaseReady }: { supabaseReady: boolean }) {
  const t = useTranslations("auth");
  const tCommon = useTranslations("common");
  const [accountType, setAccountType] = useState<"student" | "teacher" | null>(
    null
  );
  const [state, action, isPending] = useActionState(
    registerAction,
    INITIAL_STATE
  );

  if (accountType === null) {
    return (
      <div className="mx-auto w-full max-w-2xl rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:p-10">
        <div className="text-center">
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
            {t("chooseAccountTypeTitle")}
          </h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            {t("chooseAccountTypeSubtitle")}
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            data-testid="choose-student-btn"
            onClick={() => setAccountType("student")}
            className="sacred-card flex flex-col items-center gap-3 rounded-2xl border-2 border-[var(--border-subtle)] bg-[var(--bg-primary)] p-6 text-center transition-colors hover:border-[var(--border-gold)]"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]">
              <BookOpen className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
              {t("studentRoleTitle")}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              {t("studentRoleDesc")}
            </p>
          </button>

          <button
            type="button"
            data-testid="choose-teacher-btn"
            onClick={() => setAccountType("teacher")}
            className="sacred-card flex flex-col items-center gap-3 rounded-2xl border-2 border-[var(--border-subtle)] bg-[var(--bg-primary)] p-6 text-center transition-colors hover:border-[var(--border-gold)]"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]">
              <GraduationCap className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
              {t("teacherRoleTitle")}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              {t("teacherRoleDesc")}
            </p>
          </button>
        </div>

        <p className="mt-6 text-center text-xs text-[var(--text-muted)]">
          {t("hasAccount")}{" "}
          <Link
            href="/login"
            className="font-semibold text-[var(--accent-gold)] hover:underline"
          >
            {t("submitLogin")}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div
      className={`mx-auto w-full rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:p-8 ${
        accountType === "teacher" ? "max-w-2xl" : "max-w-md"
      }`}
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setAccountType(null)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-gold)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("changeAccountType")}</span>
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]">
          {accountType === "teacher"
            ? t("teacherRoleTitle")
            : t("studentRoleTitle")}
        </span>
      </div>

      <div className="text-center">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t("registerTitle")}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">
          {accountType === "teacher"
            ? t("teacherRoleDesc")
            : t("registerSubtitle")}
        </p>
      </div>

      {accountType === "teacher" && (
        <div
          role="note"
          className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]"
        >
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span>{t("teacherPendingNotice")}</span>
        </div>
      )}

      {!supabaseReady && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
        >
          {t("authDisabledWarning")}
        </div>
      )}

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
        <input type="hidden" name="accountType" value={accountType} />

        <div
          className={
            accountType === "teacher"
              ? "grid gap-4 sm:grid-cols-2"
              : "space-y-4"
          }
        >
          <div>
            <label
              htmlFor="reg-name"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("fullName")}
            </label>
            <input
              id="reg-name"
              name="fullName"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label
              htmlFor="reg-email"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("email")}
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label
              htmlFor="reg-password"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("password")}
            </label>
            <input
              id="reg-password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label
              htmlFor="reg-confirm"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              {t("confirmPassword")}
            </label>
            <input
              id="reg-confirm"
              name="confirmPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        {accountType === "teacher" && (
          <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="reg-qualifications"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t("qualificationsLabel")} *
                </label>
                <input
                  id="reg-qualifications"
                  name="qualificationsAr"
                  type="text"
                  required
                  minLength={3}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="reg-ijazah"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t("ijazahLabel")}
                </label>
                <input
                  id="reg-ijazah"
                  name="ijazahAr"
                  type="text"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="reg-exp-years"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t("experienceYearsLabel")}
                </label>
                <input
                  id="reg-exp-years"
                  name="experienceYears"
                  type="number"
                  min={0}
                  max={80}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="reg-sample-url"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t("sampleUrlLabel")}
                </label>
                <input
                  id="reg-sample-url"
                  name="sampleUrl"
                  type="url"
                  dir="ltr"
                  placeholder="https://"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="reg-riwayat"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t("riwayatLabel")}
                </label>
                <input
                  id="reg-riwayat"
                  name="riwayatRaw"
                  type="text"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="reg-languages"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t("languagesLabel")}
                </label>
                <input
                  id="reg-languages"
                  name="languagesRaw"
                  type="text"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-exp-details"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                {t("experienceDetailsLabel")}
              </label>
              <textarea
                id="reg-exp-details"
                name="experienceDetails"
                rows={3}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="reg-cv"
                className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
              >
                {t("cvUploadLabel")}
              </label>
              <input
                id="reg-cv"
                name="cvFile"
                type="file"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                className="w-full rounded-xl border border-dashed border-[var(--border-gold)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] file:me-3 file:rounded-full file:border-0 file:bg-[var(--accent-primary)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--accent-primary-fg)]"
              />
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {t("cvUploadHint")}
              </p>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isPending || !supabaseReady}
          className="w-full rounded-full bg-[var(--accent-primary)] py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending
            ? tCommon("loading")
            : accountType === "teacher"
              ? t("submitTeacherRegister")
              : t("submitRegister")}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[var(--text-muted)]">
        {t("hasAccount")}{" "}
        <Link
          href="/login"
          className="font-semibold text-[var(--accent-gold)] hover:underline"
        >
          {t("submitLogin")}
        </Link>
      </p>
    </div>
  );
}
