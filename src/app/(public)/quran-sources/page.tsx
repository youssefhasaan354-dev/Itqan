import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { isVisibilityEnabled } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مصادر النص القرآني والتلاوات",
  description:
    "توثيق مصادر النص القرآني العثماني والتجويد والتلاوات الصوتية المعتمدة في المنصة.",
};

interface SampleAyah {
  verse_key: string;
  ayah_number: number;
  text_uthmani: string;
  page: number;
}

export default async function QuranSourcesPage() {
  const t = await getTranslations("quranSources");
  const siteConfig = await getSiteConfig();

  if (!isVisibilityEnabled(siteConfig, "page_quran_sources")) {
    notFound();
  }

  let fatihaAyahs: SampleAyah[] = [];
  let kursiAyah: SampleAyah | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data } = await supabase
        .from("ayahs")
        .select("verse_key, ayah_number, text_uthmani, page")
        .in("verse_key", [
          "1:1",
          "1:2",
          "1:3",
          "1:4",
          "1:5",
          "1:6",
          "1:7",
          "2:255",
        ])
        .order("id", { ascending: true });

      if (data) {
        fatihaAyahs = data.filter((a) => a.verse_key.startsWith("1:"));
        kursiAyah = data.find((a) => a.verse_key === "2:255") ?? null;
      }
    }
  } catch {
    // Gracefully fall back if DB is not connected during offline/CI builds
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl">
          {t("title")}
        </h1>
        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          {t("subtitle")}
        </p>
      </div>

      <div className="gold-hairline my-8" aria-hidden="true" />

      <div className="grid gap-6">
        <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2 className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {t("primaryTextTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {t("primaryTextBody")}
          </p>
          <ul className="mt-4 list-disc space-y-1 ps-5 text-xs text-[var(--text-muted)]">
            <li>
              <a
                href="https://quranpedia.net"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                Quranpedia.net (الموسوعة القرآنية — نص حفص وبيانات الدراسة
                التراثية)
              </a>
            </li>
            <li>
              <a
                href="https://tanzil.net"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                Tanzil Project — CC BY 3.0 (مرجع التحقق المتقاطع كلمة بكلمة)
              </a>
            </li>
            <li>
              <a
                href="https://corpus.quran.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                Quranic Arabic Corpus — GNU GPL (الصرف والجذور دون تعديل)
              </a>
            </li>
            <li>
              <a
                href="https://github.com/NoorBayan/Quranic"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                The Quranic Treebank — MIT (شجرة الإعراب النحوي)
              </a>
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2 className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {t("audioTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {t("audioBody")}
          </p>
          <ul className="mt-4 list-disc space-y-1 ps-5 text-xs text-[var(--text-muted)]">
            <li>
              <a
                href="https://everyayah.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                EveryAyah.com
              </a>
            </li>
            <li>
              <a
                href="https://mp3quran.net"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                MP3Quran.net
              </a>
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2 className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {t("fontTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {t("fontBody")}
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6">
          <h2 className="font-display text-xl font-bold text-[var(--accent-gold)]">
            الطبعة المرجعية لتخطيط الصفحات (`layout_source`)
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            يعتمد النص العثماني وتوزيع الصفحات الـ ٦٠٤ لقراءة حفص عن عاصم على
            ملف البيانات الرسمي للموسوعة القرآنية{" "}
            <span className="font-mono text-xs">
              Quranpedia (mushafs-1.json.gz)
            </span>{" "}
            المُتحقَّق من بصمته (SHA-256) والمُطابق كلمةً بكلمة أمام نص{" "}
            <span className="font-mono text-xs">
              Tanzil Project (CC BY 3.0)
            </span>
            ، مع خط{" "}
            <strong>
              مجمع الملك فهد لطباعة المصحف الشريف (`KFGQPC Uthmanic Script
              HAFS`)
            </strong>
            .
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
            خطوط الصفحات (٦٠٤ ملف WOFF2 غير معدَّل) وتخطيط الـ ١٥ سطراً لمصحف
            المدينة النبوية طبعة ١٤٢١هـ (QCF V2) مصدرها{" "}
            <a
              href="https://dm.qurancomplex.gov.sa/en/copyright-2/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              مجمع الملك فهد لطباعة المصحف الشريف (KFGQPC)
            </a>{" "}
            و{" "}
            <a
              href="https://qul.tarteel.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              QUL — Quranic Universal Library (CC BY 4.0)
            </a>
            ، وتُقدَّم دون تعديل من حاوية التخزين العامة مع بقاء النص القرآني
            الرقمي (Unicode) للبحث والنسخ دون أي تغيير.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
            لأن مواضع فواصل الصفحات تختلف بين الطبعات الورقية المختلفة، تحتفظ كل
            طبعة إضافية في جدول{" "}
            <span className="font-mono">mushaf_editions</span> بحقل{" "}
            <span className="font-mono">layout_source</span> الخاص بها قبل
            النشر.
          </p>
        </article>

        {fatihaAyahs.length === 7 && (
          <article
            id="mushaf-sample-fatiha"
            className="scroll-mt-24 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 sm:p-8"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                عينة التحقق البصري — سورة الفاتحة (من قاعدة البيانات)
              </h2>
              <span className="text-xs text-[var(--text-muted)]">
                صفحة {formatDigits(1, siteConfig.numeralStyle)}
              </span>
            </div>
            <p
              translate="no"
              className="quran-text text-center text-2xl text-[var(--text-primary)] sm:text-3xl"
            >
              {fatihaAyahs.map((ayah) => (
                <span key={ayah.verse_key} className="inline">
                  {ayah.text_uthmani}{" "}
                  <span
                    className="mx-1 inline-block text-[var(--accent-gold)]"
                    aria-label={`آية ${ayah.ayah_number}`}
                  >
                    {formatDigits(ayah.ayah_number, "arabic_indic")}
                  </span>{" "}
                </span>
              ))}
            </p>
          </article>
        )}

        {kursiAyah && (
          <article
            id="mushaf-sample-kursi"
            className="scroll-mt-24 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 sm:p-8"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                عينة التحقق البصري — آية الكرسي (٢:٢٥٥)
              </h2>
              <span className="text-xs text-[var(--text-muted)]">
                صفحة {formatDigits(kursiAyah.page, siteConfig.numeralStyle)}
              </span>
            </div>
            <p
              translate="no"
              className="quran-text text-justify text-2xl text-[var(--text-primary)] sm:text-3xl"
            >
              {kursiAyah.text_uthmani}{" "}
              <span
                className="mx-1 inline-block text-[var(--accent-gold)]"
                aria-label={`آية ${kursiAyah.ayah_number}`}
              >
                {formatDigits(kursiAyah.ayah_number, "arabic_indic")}
              </span>
            </p>
          </article>
        )}
      </div>
    </section>
  );
}
