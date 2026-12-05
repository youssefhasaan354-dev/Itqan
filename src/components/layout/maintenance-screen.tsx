import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { GeometricPattern } from "@/components/shared/geometric-pattern";
import type { SiteConfig } from "@/config/site";

export async function MaintenanceScreen({
  siteConfig,
}: {
  siteConfig: SiteConfig;
}) {
  const t = await getTranslations("maintenance");

  return (
    <section className="relative flex min-h-[75dvh] items-center justify-center overflow-hidden px-4 py-16">
      <GeometricPattern className="absolute h-[420px] w-[420px]" />
      <div className="relative z-10 mx-auto max-w-lg rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)]/95 p-10 text-center backdrop-blur-sm">
        <span
          className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--emerald)] text-lg text-[var(--gold-light)]"
          aria-hidden="true"
        >
          ۞
        </span>
        <p className="mt-4 text-xs font-semibold text-[var(--accent-gold)]">
          {siteConfig.platformNameAr}
        </p>
        <h1 className="font-display mt-2 text-2xl font-bold text-[var(--text-primary)]">
          {t("title")}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
          {t("description")}
        </p>
        <Link
          href="/login?redirect=/admin"
          className="mt-7 inline-flex items-center rounded-full border border-[var(--border-gold)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-gold)] transition-colors hover:border-[var(--gold)]"
        >
          {t("adminLoginCta")}
        </Link>
      </div>
    </section>
  );
}
