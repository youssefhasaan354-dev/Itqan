"use client";

import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "@/components/providers/theme-provider";

export function ThemeToggle() {
  const t = useTranslations("common");
  const { resolvedTheme, setPreference } = useTheme();

  const toggleTheme = () => {
    setPreference(resolvedTheme === "dark" ? "light" : "dark");
  };

  const label = resolvedTheme === "dark" ? t("themeDark") : t("themeLight");

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`${t("themeToggle")}: ${label}`}
      title={`${t("themeToggle")}: ${label}`}
      className="inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)] active:scale-95 sm:gap-2 sm:px-3.5 sm:text-xs"
    >
      {resolvedTheme === "dark" ? (
        <Moon
          className="h-4 w-4 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
      ) : (
        <Sun className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
