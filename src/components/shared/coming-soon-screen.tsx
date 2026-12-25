import Image from "next/image";
import type { SiteConfig } from "@/config/site";
import { GeometricPattern } from "@/components/shared/geometric-pattern";

export function ComingSoonScreen({ siteConfig }: { siteConfig: SiteConfig }) {
  return (
    <section
      dir="rtl"
      className="relative flex min-h-[75dvh] items-center justify-center overflow-hidden px-4 py-16"
    >
      <GeometricPattern className="pointer-events-none absolute h-[420px] w-[420px]" />
      <div className="sacred-card relative z-10 mx-auto max-w-lg rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)]/95 p-8 text-center backdrop-blur-sm sm:p-10">
        <div className="mx-auto inline-flex items-center justify-center rounded-2xl bg-transparent p-2 dark:bg-[var(--brand-plate-dark)]">
          <Image
            src="/brand/logo-navbar.png"
            alt={`شعار ${siteConfig.platformNameAr}`}
            width={180}
            height={52}
            unoptimized
            className="h-12 w-auto object-contain"
          />
        </div>

        <p className="mt-4 text-xs font-semibold text-[var(--accent-gold)]">
          {siteConfig.platformNameAr} — {siteConfig.taglineAr}
        </p>

        <h1 className="font-display mt-2 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          الموقع قيد التجهيز
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
          نعمل حالياً على استكمال التهيئة التقنية وربط قاعدة البيانات تمهيداً
          للافتتاح الرسمي بإذن الله.
        </p>

        <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-1.5 text-xs text-[var(--text-secondary)]">
          <span aria-hidden="true">۞</span>
          <span>نسعد بزيارتكم قريباً</span>
        </div>
      </div>
    </section>
  );
}
