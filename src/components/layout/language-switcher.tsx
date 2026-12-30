"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { setLocaleAction } from "@/i18n/actions";
import { LOCALE_META, SUPPORTED_LOCALES, type AppLocale } from "@/i18n/config";

interface LanguageSwitcherProps {
  compact?: boolean;
}

export function LanguageSwitcher({ compact = false }: LanguageSwitcherProps) {
  const activeLocale = useLocale() as AppLocale;
  const t = useTranslations("lang");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const nextLocale: AppLocale =
    SUPPORTED_LOCALES[
      (SUPPORTED_LOCALES.indexOf(activeLocale) + 1) % SUPPORTED_LOCALES.length
    ] ?? "en";
  const nextMeta = LOCALE_META[nextLocale];

  function handleSwitch(target: AppLocale) {
    if (target === activeLocale || isPending) return;
    startTransition(async () => {
      await setLocaleAction(target);
      router.refresh();
    });
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => handleSwitch(nextLocale)}
        disabled={isPending}
        aria-label={t("switchTo", { language: nextMeta.nativeLabel })}
        title={t("switchTo", { language: nextMeta.nativeLabel })}
        data-testid="language-switcher"
        className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-gold)] disabled:opacity-60"
      >
        <Globe
          className="h-3.5 w-3.5 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
        <span>{nextMeta.shortLabel}</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={t("label")}
      className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1"
    >
      {SUPPORTED_LOCALES.map((code) => {
        const meta = LOCALE_META[code];
        const active = code === activeLocale;
        return (
          <button
            key={code}
            type="button"
            onClick={() => handleSwitch(code)}
            disabled={isPending || active}
            aria-pressed={active}
            className={`min-h-[36px] rounded-full px-3 text-xs font-semibold transition-colors ${
              active
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--accent-gold)]"
            }`}
          >
            {meta.nativeLabel}
          </button>
        );
      })}
    </div>
  );
}
