"use client";

import { Moon, Sun, Monitor } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useTheme,
  type ThemePreference,
} from "@/components/providers/theme-provider";

const ORDER: ThemePreference[] = ["system", "light", "dark"];

export function ThemeToggle() {
  const t = useTranslations("common");
  const { preference, setPreference } = useTheme();

  const cycleTheme = () => {
    const idx = ORDER.indexOf(preference);
    const next = ORDER[(idx + 1) % ORDER.length] ?? "system";
    setPreference(next);
  };

  const label =
    preference === "light"
      ? t("themeLight")
      : preference === "dark"
        ? t("themeDark")
        : t("themeSystem");

  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label={`${t("themeToggle")}: ${label}`}
      title={`${t("themeToggle")}: ${label}`}
      className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)]"
    >
      {preference === "light" ? (
        <Sun className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
      ) : preference === "dark" ? (
        <Moon
          className="h-4 w-4 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
      ) : (
        <Monitor
          className="h-4 w-4 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
      )}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
