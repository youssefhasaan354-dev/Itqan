import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { GeometricPattern } from "@/components/shared/geometric-pattern";

export default async function NotFoundPage() {
  const t = await getTranslations("common");

  return (
    <section className="relative flex min-h-[70dvh] items-center justify-center overflow-hidden px-4 py-20">
      <GeometricPattern className="absolute h-[420px] w-[420px]" />
      <div className="sacred-card relative z-10 mx-auto max-w-lg rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)]/92 p-10 text-center backdrop-blur-sm">
        <p className="font-display text-5xl font-bold text-[var(--accent-gold)]">
          ٤٠٤
        </p>
        <h1 className="font-display mt-4 text-2xl font-bold text-[var(--text-primary)]">
          {t("notFoundTitle")}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          {t("notFoundDescription")}
        </p>
        <Link
          href="/"
          className="mt-7 inline-flex items-center rounded-full bg-[var(--accent-primary)] px-6 py-3 text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
        >
          {t("backHome")}
        </Link>
      </div>
    </section>
  );
}
