import { BookOpen } from "lucide-react";
import { formatDigits } from "@/lib/numerals";
import type { ResolvedAyahGroup } from "@/lib/quran/lesson-ayahs";

export function LessonAyahBlock({
  groups,
  title = "الآيات القرآنية المقررة في هذا الدرس",
}: {
  groups: ResolvedAyahGroup[];
  title?: string;
}) {
  if (groups.length === 0) return null;

  return (
    <section
      dir="rtl"
      className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
        <BookOpen className="h-4 w-4" aria-hidden="true" />
        <span>{title}</span>
      </div>

      <div className="space-y-4">
        {groups.map((group, idx) => (
          <div
            key={`${group.surah}-${group.fromAyah}-${group.toAyah}-${idx}`}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-xs text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text-primary)]">
                سورة {group.surahNameAr}
              </span>
              <span>
                الآيات{" "}
                {group.fromAyah === group.toAyah
                  ? formatDigits(group.fromAyah)
                  : `${formatDigits(group.fromAyah)} – ${formatDigits(group.toAyah)}`}
                {group.ayahs[0]?.pageNumber
                  ? ` • صفحة ${formatDigits(group.ayahs[0].pageNumber)}`
                  : ""}
              </span>
            </div>

            <p
              dir="rtl"
              lang="ar"
              className="font-quran text-2xl leading-[2.3] text-[var(--text-primary)] sm:text-[1.75rem]"
            >
              {group.ayahs.map((ayah) => (
                <span key={`${ayah.surahNumber}:${ayah.ayahNumber}`}>
                  {ayah.textUthmani}{" "}
                  <span
                    className="mx-1 inline-block text-lg text-[var(--accent-gold)]"
                    aria-label={`الآية ${ayah.ayahNumber}`}
                  >
                    ﴿{formatDigits(ayah.ayahNumber)}﴾
                  </span>{" "}
                </span>
              ))}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
