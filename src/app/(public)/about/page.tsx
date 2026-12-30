import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  Award,
  Globe2,
  PlayCircle,
  UserCheck,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import {
  SacredAccordion,
  SacredReveal,
} from "@/components/motion/sacred-motion";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import {
  DEFAULT_SITE_CONFIG,
  DEFAULT_SITE_IMAGES,
  isVisibilityEnabled,
} from "@/config/site";
import {
  pickLocalized,
  pickLocalizedField,
  resolveLocale,
} from "@/i18n/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("about");
  return {
    title: t("title"),
    description: t("emptyDescription"),
  };
}

function getSafeVideoEmbedUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (
      parsed.hostname === "www.youtube.com" ||
      parsed.hostname === "youtube.com"
    ) {
      const v = parsed.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{6,15}$/.test(v)) {
        return `https://www.youtube-nocookie.com/embed/${v}`;
      }
    }
    if (parsed.hostname === "youtu.be") {
      const id = parsed.pathname.slice(1);
      if (/^[a-zA-Z0-9_-]{6,15}$/.test(id)) {
        return `https://www.youtube-nocookie.com/embed/${id}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export default async function AboutPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, rawLocale, t, tBrand] = await Promise.all([
    getSiteConfig(),
    getLocale(),
    getTranslations("about"),
    getTranslations("brand"),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_about")) {
    notFound();
  }

  const locale = resolveLocale(rawLocale);
  const isRtl = locale === "ar";
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;
  const displayName = pickLocalized(
    locale,
    siteConfig.platformNameAr,
    siteConfig.platformNameEn
  );
  const supaUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");

  const admin = createSupabaseAdminClient();
  const [sectionsRes, teachersRes, faqsRes] = await Promise.all([
    admin
      .from("pages_content")
      .select("section_key, content, sort_order, is_hidden, status")
      .eq("page_key", "about")
      .eq("status", "published")
      .eq("is_hidden", false)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    admin.from("public_teachers_view").select("*").limit(12),
    admin
      .from("faqs")
      .select("id, question_ar, answer_ar")
      .eq("status", "published")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .limit(12),
  ]);

  const rows = sectionsRes.data ?? [];
  const teachers = (teachersRes.data ?? []).filter(
    (tr) => Boolean(tr.id) && Boolean(tr.full_name?.trim())
  );
  const faqs = (faqsRes.data ?? []).map((f) => ({
    id: f.id,
    questionAr: f.question_ar,
    answerAr: f.answer_ar,
  }));

  const resolveImg = (
    raw: unknown,
    fallback?: string | null
  ): string | null => {
    const val = typeof raw === "string" ? raw.trim() : "";
    if (
      val.startsWith("/") ||
      val.startsWith("https://") ||
      val.startsWith("http://")
    ) {
      return val;
    }
    return fallback ?? null;
  };

  const renderedSections = rows
    .map((row) => {
      const c =
        typeof row.content === "object" &&
        row.content !== null &&
        !Array.isArray(row.content)
          ? (row.content as Record<string, unknown>)
          : {};
      const key = row.section_key;
      const eyebrow = pickLocalizedField(c, "eyebrow", locale);
      const title = pickLocalizedField(c, "title", locale);
      const body = pickLocalizedField(c, "body", locale);
      const ctaLabel = pickLocalizedField(c, "cta_label", locale);
      const ctaHref =
        typeof c.cta_href === "string" && c.cta_href.trim().startsWith("/")
          ? c.cta_href.trim()
          : "/contact";
      const videoUrl =
        typeof c.video_url === "string" && c.video_url.startsWith("https://")
          ? c.video_url.trim()
          : "";
      const rawItems = Array.isArray(c.items) ? c.items : [];
      const items = rawItems
        .map((it) => {
          const obj =
            typeof it === "object" && it !== null
              ? (it as Record<string, unknown>)
              : {};
          const itTitle = pickLocalizedField(obj, "title", locale);
          const itBody =
            pickLocalizedField(obj, "body", locale) ||
            pickLocalizedField(obj, "description", locale);
          const itImg = resolveImg(obj.image_url);
          if (!itTitle && !itBody && !itImg) return null;
          return { title: itTitle, body: itBody, imageUrl: itImg };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      // Hide strictly empty sections (zero invented content)
      if (key === "teachers") {
        if (teachers.length === 0) return null;
      } else if (key === "faq") {
        if (faqs.length === 0) return null;
      } else if (key === "video") {
        if (!videoUrl) return null;
      } else if (key === "gallery") {
        if (items.length === 0) return null;
      } else if (!title && !body && items.length === 0) {
        return null;
      }

      if (key === "hero") {
        const heroImg =
          resolveImg(
            c.image_url,
            siteConfig.siteImages?.heroImage ?? DEFAULT_SITE_IMAGES.heroImage
          ) ?? DEFAULT_SITE_IMAGES.heroImage;
        return (
          <section
            key={key}
            className="relative overflow-hidden rounded-3xl border border-[var(--border-gold)] bg-[var(--navy-deep)] text-white shadow-[var(--shadow-sacred-lg)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={heroImg}
              alt={title || displayName}
              className="absolute inset-0 h-full w-full object-cover opacity-35"
            />
            <div className="relative z-10 mx-auto max-w-3xl space-y-5 px-6 py-16 text-center sm:px-10 sm:py-20">
              {eyebrow && (
                <p className="inline-flex items-center rounded-full border border-[var(--gold-light)]/50 bg-black/25 px-4 py-1 text-xs font-semibold text-[var(--gold-light)]">
                  {eyebrow}
                </p>
              )}
              <h1 className="font-display text-3xl leading-tight font-bold sm:text-5xl">
                {title || t("title")}
              </h1>
              {body && (
                <p className="mx-auto max-w-2xl text-sm leading-relaxed text-white/90 sm:text-base">
                  {body}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gold-light)]/50 bg-white/10 px-4 py-2 text-[var(--gold-light)]">
                  <Award className="h-4 w-4" aria-hidden="true" />
                  <span>{tBrand("experienceStatement")}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-white">
                  <Globe2 className="h-4 w-4" aria-hidden="true" />
                  <span>{tBrand("nonArabStatement")}</span>
                </span>
              </div>
            </div>
          </section>
        );
      }

      if (key === "non_arab") {
        const img =
          resolveImg(
            c.image_url,
            siteConfig.siteImages?.nonArabImage ??
              DEFAULT_SITE_IMAGES.nonArabImage
          ) ?? DEFAULT_SITE_IMAGES.nonArabImage;
        return (
          <SacredReveal key={key}>
            <section className="grid overflow-hidden rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] shadow-[var(--shadow-sacred)] md:grid-cols-2">
              <div className="relative min-h-[240px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img}
                  alt={title || tBrand("nonArabSectionTitle")}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-col justify-center space-y-4 p-6 sm:p-10">
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-semibold text-[var(--accent-gold)]">
                  <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{eyebrow || tBrand("nonArabStatement")}</span>
                </span>
                <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                  {title || tBrand("nonArabSectionTitle")}
                </h2>
                <p className="text-sm leading-loose text-[var(--text-secondary)]">
                  {body || tBrand("nonArabSectionBody")}
                </p>
                <div className="pt-2">
                  <Link
                    href={ctaHref}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
                  >
                    <span>{ctaLabel || tBrand("nonArabCta")}</span>
                    <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </section>
          </SacredReveal>
        );
      }

      if (key === "teachers") {
        return (
          <SacredReveal key={key}>
            <section className="space-y-6 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 sm:p-10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                  {title || t("viewTeachers")}
                </h2>
                <Link
                  href="/teachers"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold)] hover:underline"
                >
                  <span>{t("viewTeachers")}</span>
                  <ArrowIcon className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {teachers.map((tr) => {
                  const photoUrl =
                    tr.teacher_photo_path && supaUrl
                      ? `${supaUrl}/storage/v1/object/public/public-assets/${tr.teacher_photo_path.replace(/^\/+/, "")}`
                      : null;
                  const slug = tr.teacher_slug || tr.id;
                  return (
                    <Link
                      key={tr.id}
                      href={`/teachers/${slug}`}
                      className="sacred-card flex items-center gap-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 hover:border-[var(--border-gold)]"
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)]">
                        {photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photoUrl}
                            alt={tr.full_name ?? ""}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <UserCheck
                            className="h-5 w-5 text-[var(--accent-gold)]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display truncate text-base font-bold text-[var(--text-primary)]">
                          {tr.full_name}
                        </p>
                        <p className="truncate text-xs text-[var(--accent-gold)]">
                          {pickLocalized(
                            locale,
                            tr.teacher_title_ar,
                            tr.teacher_title_en
                          )}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          </SacredReveal>
        );
      }

      if (key === "faq") {
        return (
          <SacredReveal key={key}>
            <section className="space-y-5">
              <h2 className="font-display text-center text-2xl font-bold text-[var(--text-primary)]">
                {title}
              </h2>
              <SacredAccordion items={faqs} />
            </section>
          </SacredReveal>
        );
      }

      if (key === "video") {
        const embedUrl = getSafeVideoEmbedUrl(videoUrl);
        return (
          <SacredReveal key={key}>
            <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 sm:p-8">
              {title && (
                <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                  {title}
                </h2>
              )}
              {body && (
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {body}
                </p>
              )}
              {embedUrl ? (
                <div className="aspect-video w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
                  <iframe
                    src={embedUrl}
                    title={title || "Video"}
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full"
                  />
                </div>
              ) : (
                <a
                  href={videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-5 text-sm font-semibold text-[var(--text-primary)]"
                >
                  <PlayCircle
                    className="h-4 w-4 text-[var(--accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>{t("videoWatchExternal")}</span>
                </a>
              )}
            </section>
          </SacredReveal>
        );
      }

      if (key === "gallery") {
        return (
          <SacredReveal key={key}>
            <section className="space-y-5">
              {title && (
                <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                  {title}
                </h2>
              )}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item, idx) => (
                  <figure
                    key={idx}
                    className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    {item.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt={item.title || displayName}
                        className="aspect-video w-full object-cover"
                      />
                    )}
                    {(item.title || item.body) && (
                      <figcaption className="p-3 text-xs">
                        {item.title && (
                          <p className="font-bold text-[var(--text-primary)]">
                            {item.title}
                          </p>
                        )}
                        {item.body && (
                          <p className="mt-1 text-[var(--text-muted)]">
                            {item.body}
                          </p>
                        )}
                      </figcaption>
                    )}
                  </figure>
                ))}
              </div>
            </section>
          </SacredReveal>
        );
      }

      if (key === "contact_cta") {
        return (
          <SacredReveal key={key}>
            <section className="flex flex-col items-center justify-between gap-5 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] p-8 text-center sm:flex-row sm:p-10 sm:text-start">
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                  {title || t("contactCtaDefaultTitle")}
                </h2>
                <p className="max-w-xl text-sm text-[var(--text-secondary)]">
                  {body || t("contactCtaDefaultBody")}
                </p>
              </div>
              <Link
                href={ctaHref}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
              >
                <span>{ctaLabel || tBrand("nonArabCta")}</span>
                <ArrowIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>
          </SacredReveal>
        );
      }

      // Generic rich section (story, vision_mission, values, programs, methodology, achievements)
      const secImage = resolveImg(c.image_url);
      return (
        <SacredReveal key={key}>
          <section className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 shadow-[var(--shadow-sacred)] sm:p-10">
            <div
              className={
                secImage
                  ? "grid gap-6 md:grid-cols-[1.2fr_1fr] md:items-center"
                  : ""
              }
            >
              <div className="space-y-3">
                {eyebrow && (
                  <p className="text-xs font-semibold text-[var(--accent-gold)]">
                    {eyebrow}
                  </p>
                )}
                {title && (
                  <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                    {title}
                  </h2>
                )}
                {body && (
                  <p className="text-sm leading-loose whitespace-pre-line text-[var(--text-secondary)]">
                    {body}
                  </p>
                )}
              </div>
              {secImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={secImage}
                  alt={title || displayName}
                  className="aspect-video w-full rounded-2xl border border-[var(--border-subtle)] object-cover"
                />
              )}
            </div>

            {items.length > 0 && (
              <ul className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item, idx) => (
                  <li
                    key={idx}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-5"
                  >
                    {item.title && (
                      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                        {item.title}
                      </h3>
                    )}
                    {item.body && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                        {item.body}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </SacredReveal>
      );
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      {renderedSections.length === 0 ? (
        <EmptyState
          title={t("emptyTitle")}
          description={t("emptyDescription")}
        />
      ) : (
        renderedSections
      )}
    </div>
  );
}
