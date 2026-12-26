"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Image from "next/image";
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { VISIBILITY_DEFINITIONS } from "@/config/visibility";
import type { PaymentProvidersReadiness } from "@/lib/payments/status";
import {
  updateSiteSettingsSchema,
  type UpdateSiteSettingsInput,
} from "./schemas";
import { updateSiteSettingsAction } from "./settings-actions";

interface SettingsClientProps {
  initialValues: UpdateSiteSettingsInput;
  initialAssetUrls: {
    logoLight: string | null;
    logoDark: string | null;
    favicon: string | null;
  };
  readiness: PaymentProvidersReadiness;
}

export function SettingsClient({
  initialValues,
  initialAssetUrls,
  readiness,
}: SettingsClientProps) {
  const router = useRouter();
  const t = useTranslations("admin.settings");
  const [isPending, startTransition] = useTransition();
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [assetUrls, setAssetUrls] = useState(initialAssetUrls);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [visibilityQuery, setVisibilityQuery] = useState("");

  const groupedVisibility = useMemo(() => {
    const q = visibilityQuery.trim().toLowerCase();
    const filtered = q
      ? VISIBILITY_DEFINITIONS.filter(
          (item) =>
            item.labelAr.toLowerCase().includes(q) ||
            item.descriptionAr.toLowerCase().includes(q) ||
            item.key.toLowerCase().includes(q) ||
            item.groupLabelAr.toLowerCase().includes(q)
        )
      : VISIBILITY_DEFINITIONS;

    const groups: Array<{
      group: string;
      groupLabelAr: string;
      items: typeof VISIBILITY_DEFINITIONS;
    }> = [];
    for (const def of filtered) {
      let existing = groups.find((g) => g.group === def.group);
      if (!existing) {
        existing = {
          group: def.group,
          groupLabelAr: def.groupLabelAr,
          items: [],
        };
        groups.push(existing);
      }
      existing.items.push(def);
    }
    return groups;
  }, [visibilityQuery]);

  const form = useForm<UpdateSiteSettingsInput>({
    resolver: zodResolver(updateSiteSettingsSchema),
    defaultValues: initialValues,
  });

  const watchedProvider = form.watch("paymentProvider");
  const providerMissingKeys =
    (watchedProvider === "paymob" && !readiness.paymobConfigured) ||
    (watchedProvider === "stripe" && !readiness.stripeConfigured);

  const handleUploadAsset = async (
    slot: "logo_light" | "logo_dark" | "favicon",
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingSlot(slot);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append("slot", slot);
      fd.append("file", file);

      const res = await fetch("/api/admin/brand-asset", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        id?: string;
        publicUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.id || !json.publicUrl) {
        setStatusMsg({
          type: "error",
          text: json.error ?? "تعذر رفع الملف.",
        });
        return;
      }

      if (slot === "logo_light") {
        form.setValue("logoLightMediaId", json.id);
        setAssetUrls((prev) => ({ ...prev, logoLight: json.publicUrl! }));
      } else if (slot === "logo_dark") {
        form.setValue("logoDarkMediaId", json.id);
        setAssetUrls((prev) => ({ ...prev, logoDark: json.publicUrl! }));
      } else {
        form.setValue("faviconMediaId", json.id);
        setAssetUrls((prev) => ({ ...prev, favicon: json.publicUrl! }));
      }
    } finally {
      setUploadingSlot(null);
    }
  };

  const onSubmit = (values: UpdateSiteSettingsInput) => {
    startTransition(async () => {
      setStatusMsg(null);
      const res = await updateSiteSettingsAction(values);
      if (res.ok) {
        setStatusMsg({ type: "success", text: res.message });
        router.refresh();
      } else {
        setStatusMsg({ type: "error", text: res.error });
      }
    });
  };

  const errors = form.formState.errors;

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t("heading")}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{t("subtitle")}</p>
      </div>

      {!readiness.smtpConfigured && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t("smtpMissingWarning")}</span>
        </div>
      )}

      {providerMissingKeys && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t("missingKeysWarning")}</span>
        </div>
      )}

      {statusMsg && (
        <div
          role="alert"
          className={`flex items-center gap-2 rounded-2xl p-4 text-xs font-medium ${
            statusMsg.type === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {statusMsg.type === "success" && (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Identity & Locale */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
          {t("identitySection")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="platformNameAr"
              className="mb-1 block text-xs font-medium"
            >
              اسم المنصة (عربي)
            </label>
            <input
              id="platformNameAr"
              {...form.register("platformNameAr")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
            {errors.platformNameAr && (
              <p className="mt-1 text-xs text-red-600">
                {errors.platformNameAr.message}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="platformNameEn"
              className="mb-1 block text-xs font-medium"
            >
              اسم المنصة (إنجليزي)
            </label>
            <input
              id="platformNameEn"
              dir="ltr"
              {...form.register("platformNameEn")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
            {errors.platformNameEn && (
              <p className="mt-1 text-xs text-red-600">
                {errors.platformNameEn.message}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="taglineAr" className="mb-1 block text-xs font-medium">
            الشعار اللفظي / الوصف المختصر (SEO &amp; Footer)
          </label>
          <input
            id="taglineAr"
            {...form.register("taglineAr")}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
          />
          {errors.taglineAr && (
            <p className="mt-1 text-xs text-red-600">
              {errors.taglineAr.message}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="colorPreset"
              className="mb-1 block text-xs font-medium"
            >
              نمط الألوان المعتمد
            </label>
            <select
              id="colorPreset"
              {...form.register("colorPreset")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="navy_gold">
                الأزرق الكحلي والذهبي (الافتراضي)
              </option>
              <option value="deep_emerald">الكحلي العميق والذهبي</option>
              <option value="warm_ivory">الأبيض النقي والكحلي</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="numeralStyle"
              className="mb-1 block text-xs font-medium"
            >
              نظام الأرقام
            </label>
            <select
              id="numeralStyle"
              {...form.register("numeralStyle")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="arabic_indic">الأرقام العربية (١٢٣)</option>
              <option value="western">الأرقام الغربية (123)</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="defaultLocale"
              className="mb-1 block text-xs font-medium"
            >
              اللغة الافتراضية
            </label>
            <select
              id="defaultLocale"
              {...form.register("defaultLocale")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="ar">العربية (RTL)</option>
              <option value="en">English (مستقبلاً)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Brand Assets */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
          {t("brandMediaSection")}
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {(
            [
              {
                slot: "logo_light" as const,
                label: "الشعار (الوضع النهاري)",
                url: assetUrls.logoLight,
                field: "logoLightMediaId" as const,
              },
              {
                slot: "logo_dark" as const,
                label: "الشعار (الوضع الليلي)",
                url: assetUrls.logoDark,
                field: "logoDarkMediaId" as const,
              },
              {
                slot: "favicon" as const,
                label: "أيقونة المتصفح (Favicon)",
                url: assetUrls.favicon,
                field: "faviconMediaId" as const,
              },
            ] as const
          ).map((item) => (
            <div
              key={item.slot}
              className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
            >
              <span className="text-xs font-semibold">{item.label}</span>
              {item.url ? (
                <div className="flex h-16 items-center justify-center rounded-lg bg-[var(--ivory)] p-2">
                  <Image
                    src={item.url}
                    alt={item.label}
                    width={160}
                    height={48}
                    unoptimized
                    className="max-h-12 w-auto object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-16 items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  غير محدد (مخفي تلقائياً)
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-gold)] px-3 py-1.5 text-xs font-medium text-[var(--accent-gold)]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {uploadingSlot === item.slot ? "جارٍ الرفع..." : "رفع صورة"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/x-icon"
                    className="sr-only"
                    onChange={(e) =>
                      handleUploadAsset(item.slot, e.target.files?.[0])
                    }
                  />
                </label>
                {item.url && (
                  <button
                    type="button"
                    onClick={() => {
                      form.setValue(item.field, null);
                      setAssetUrls((prev) => ({
                        ...prev,
                        [item.slot === "logo_light"
                          ? "logoLight"
                          : item.slot === "logo_dark"
                            ? "logoDark"
                            : "favicon"]: null,
                      }));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-red-600 dark:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>إزالة</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Contact & Social */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {t("contactSocialSection")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {t("contactSocialHint")}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="contactEmail"
              className="mb-1 block text-xs font-medium"
            >
              البريد الإلكتروني للتواصل
            </label>
            <input
              id="contactEmail"
              type="email"
              dir="ltr"
              {...form.register("contactEmail")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
            {errors.contactEmail && (
              <p className="mt-1 text-xs text-red-600">
                {errors.contactEmail.message}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="contactPhone"
              className="mb-1 block text-xs font-medium"
            >
              رقم الهاتف / واتساب التواصل
            </label>
            <input
              id="contactPhone"
              dir="ltr"
              {...form.register("contactPhone")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ["youtube", "YouTube"],
              ["telegram", "Telegram"],
              ["whatsapp", "WhatsApp URL"],
              ["x", "X (Twitter)"],
              ["instagram", "Instagram"],
              ["facebook", "Facebook"],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label
                htmlFor={`social-${key}`}
                className="mb-1 block text-xs font-medium"
              >
                {label}
              </label>
              <input
                id={`social-${key}`}
                dir="ltr"
                placeholder="https://..."
                {...form.register(`socialLinks.${key}`)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
              />
              {errors.socialLinks?.[key] && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.socialLinks[key]?.message}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Launch Mode: WhatsApp Subscription & YouTube Playback */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            الاشتراك عبر واتساب وتشغيل دروس يوتيوب
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            إعدادات الإطلاق للدفع والتسجيل عبر واتساب، والوضع الافتراضي لتشغيل
            فيديوهات الدروس على يوتيوب.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="whatsappNumber"
              className="mb-1 block text-xs font-medium"
            >
              رقم واتساب للاشتراكات (بالصيغة الدولية، مثلاً 201012345678)
            </label>
            <input
              id="whatsappNumber"
              dir="ltr"
              placeholder="201012345678"
              {...form.register("whatsappNumber")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              اتركه فارغاً لإخفاء زر الاشتراك عبر واتساب من صفحات الدورات
              المدفوعة تلقائياً.
            </p>
            {errors.whatsappNumber && (
              <p className="mt-1 text-xs text-red-600">
                {errors.whatsappNumber.message}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="defaultVideoOpenMode"
                className="mb-1 block text-xs font-medium"
              >
                وضع فتح فيديو يوتيوب الافتراضي
              </label>
              <select
                id="defaultVideoOpenMode"
                {...form.register("defaultVideoOpenMode")}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                <option value="embed">تضمين داخل صفحة الدرس (Embed)</option>
                <option value="external">فتح في تبويب يوتيوب (External)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="videoCompletionThresholdPct"
                className="mb-1 block text-xs font-medium"
              >
                نسبة المشاهدة لإتمام الدرس (%)
              </label>
              <input
                id="videoCompletionThresholdPct"
                type="number"
                min={50}
                max={100}
                dir="ltr"
                {...form.register("videoCompletionThresholdPct", {
                  valueAsNumber: true,
                })}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
              />
              {errors.videoCompletionThresholdPct && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.videoCompletionThresholdPct.message}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="motionLevel"
                className="mb-1 block text-xs font-medium"
              >
                مستوى الحركة والتأثيرات البصرية (Motion Level)
              </label>
              <select
                id="motionLevel"
                {...form.register("motionLevel")}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
              >
                <option value="full">
                  كامل (Full — تمرير سلس وحركات هادئة؛ مخفف تلقائياً على الجوال
                  وعند تفعيل تقليل الحركة)
                </option>
                <option value="reduced">
                  مخفف (Reduced — تلاشي وحركة بسيطة دون Parallax أو
                  ScrollTrigger)
                </option>
                <option value="off">معطل (Off — ثبات كامل دون تحريك)</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="whatsappMessageTemplate"
            className="mb-1 block text-xs font-medium"
          >
            قالب رسالة واتساب (المتغيرات المتاحة: {"{course_title}"} و{" "}
            {"{course_url}"})
          </label>
          <textarea
            id="whatsappMessageTemplate"
            rows={2}
            {...form.register("whatsappMessageTemplate")}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
          />
          {errors.whatsappMessageTemplate && (
            <p className="mt-1 text-xs text-red-600">
              {errors.whatsappMessageTemplate.message}
            </p>
          )}
        </div>
      </section>

      {/* Central Visibility Registry (Grouped & Searchable) */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
              سجل الظهور والوحدات (Visibility Registry)
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              تحكّم مركزي في إظهار وإخفاء الصفحات والوحدات؛ أي وحدة معطّلة تعيد
              404 وتُزال من القوائم وخريطة الموقع وتُرفض إجراءاتها خادمياً.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={visibilityQuery}
              onChange={(e) => setVisibilityQuery(e.target.value)}
              placeholder="ابحث في الوحدات والصفحات..."
              aria-label="ابحث في سجل الظهور"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-2 ps-9 pe-3 text-xs"
            />
          </div>
        </div>

        {groupedVisibility.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
            لا توجد عناصر مطابقة للبحث في سجل الظهور.
          </p>
        ) : (
          <div className="space-y-5">
            {groupedVisibility.map((grp) => (
              <div key={grp.group} className="space-y-2.5">
                <h3 className="text-xs font-bold text-[var(--text-secondary)]">
                  {grp.groupLabelAr}
                </h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {grp.items.map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-sm transition-colors hover:border-[var(--border-gold)]"
                    >
                      <input
                        type="checkbox"
                        className="mt-1"
                        {...form.register(`visibilityRegistry.${item.key}`)}
                      />
                      <span className="space-y-0.5">
                        <span className="block text-xs font-semibold text-[var(--text-primary)]">
                          {item.labelAr}
                        </span>
                        <span className="block text-[11px] leading-relaxed text-[var(--text-muted)]">
                          {item.descriptionAr}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Payments, Features & Maintenance */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
          {t("featuresPaymentSection")}
        </h2>

        <div>
          <label
            htmlFor="paymentProvider"
            className="mb-1 block text-xs font-medium"
          >
            بوابة الدفع الأساسية
          </label>
          <select
            id="paymentProvider"
            {...form.register("paymentProvider")}
            className="w-full max-w-xs rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
          >
            <option value="paymob">Paymob (مصر — الافتراضي)</option>
            <option value="stripe">Stripe (اختياري)</option>
            <option value="free">دورات مجانية فقط (بدون دفع)</option>
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
            <input type="checkbox" {...form.register("publicMushaf")} />
            <span>إتاحة المصحف الشريف للزوار بدون تسجيل دخول</span>
          </label>
          <label className="flex items-center gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
            <input type="checkbox" {...form.register("googleOAuthEnabled")} />
            <span>تفعيل تسجيل الدخول عبر Google</span>
          </label>
          <label className="flex items-center gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
            <input type="checkbox" {...form.register("stripeEnabled")} />
            <span>تفعيل محوّل Stripe كخيار إضافي</span>
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-medium">
            <input type="checkbox" {...form.register("maintenanceMode")} />
            <span>تفعيل وضع الصيانة (إخفاء الواجهة العامة للزوار فقط)</span>
          </label>
        </div>
      </section>

      {/* PWA & Offline Reading Controls */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            التطبيق القابل للتثبيت (PWA) والقراءة دون إنترنت
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            تحكّم في تثبيت التطبيق على الجوال وسطح المكتب، وتنزيل باقات المصحف
            والصوتيات المصرّح بها، ومفتاح الإيقاف الطارئ.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="pwaManifestName"
              className="mb-1 block text-xs font-medium"
            >
              اسم التطبيق في Manifest (اختياري)
            </label>
            <input
              id="pwaManifestName"
              type="text"
              placeholder={form.watch("platformNameAr") || "أثر القرآن"}
              {...form.register("pwaManifestName")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="pwaManifestShortName"
              className="mb-1 block text-xs font-medium"
            >
              الاسم المختصر لأيقونة الشاشة (اختياري)
            </label>
            <input
              id="pwaManifestShortName"
              type="text"
              placeholder="أثر القرآن"
              {...form.register("pwaManifestShortName")}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
            <input type="checkbox" {...form.register("pwaEnabled")} />
            <span>تفعيل تطبيق الويب التقدمي (PWA)</span>
          </label>
          <label className="flex items-center gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
            <input
              type="checkbox"
              {...form.register("pwaInstallPromptEnabled")}
            />
            <span>إظهار زر تثبيت التطبيق ودليل iOS في الشريط والمصحف</span>
          </label>
          <label className="flex items-center gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
            <input
              type="checkbox"
              {...form.register("pwaOfflinePacksEnabled")}
            />
            <span>السماح للمستخدمين بتحميل باقات نصوص المصحف دون إنترنت</span>
          </label>
          <label className="flex items-center gap-3 rounded-xl bg-[var(--bg-primary)] p-3 text-sm">
            <input
              type="checkbox"
              {...form.register("pwaAudioOfflineEnabled")}
            />
            <span>
              السماح بتحميل السور الصوتية للقراء المصرّح لمجموعاتهم فقط
            </span>
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm font-semibold text-red-700 sm:col-span-2 dark:text-red-300">
            <input type="checkbox" {...form.register("pwaKillSwitch")} />
            <span>
              مفتاح الإيقاف الطارئ (PWA Kill Switch): عند التفعيل يلغي تسجيل
              عامل الخدمة (Service Worker) ويمسح الذاكرة المؤقتة تلقائياً في
              الزيارة التالية
            </span>
          </label>
        </div>
      </section>

      {/* Child Safety & Audio Recitation Retention Policy */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            حماية القاصرين وسياسة الاحتفاظ بالتلاوات الصوتية
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            يُحظر تسجيل التلاوات الصوتية في الإنتاج افتراضياً حتى تأكيد المراجعة
            القانونية، ويخضع القاصرون (أقل من ١٨ سنة) لموافقة ولي الأمر المعتمدة
            إدارياً.
          </p>
        </div>

        <label className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm font-semibold">
          <input
            type="checkbox"
            {...form.register("recitationRecordingLegalApproved")}
          />
          <span>
            تأكيد اعتماد المراجعة القانونية لتشغيل تسجيل ورفع التلاوات الصوتية
            (يبقى معطّلاً حتى موافقة المالك)
          </span>
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="recitationRetentionDaysReviewed"
              className="mb-1 block text-xs font-medium"
            >
              مدة الاحتفاظ بالملف الصوتي بعد المراجعة (بالأيام)
            </label>
            <input
              id="recitationRetentionDaysReviewed"
              type="number"
              min={1}
              max={3650}
              dir="ltr"
              {...form.register("recitationRetentionDaysReviewed", {
                valueAsNumber: true,
              })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="recitationRetentionDaysUnreviewed"
              className="mb-1 block text-xs font-medium"
            >
              مدة الاحتفاظ بالملف الصوتي غير المراجَع (بالأيام)
            </label>
            <input
              id="recitationRetentionDaysUnreviewed"
              type="number"
              min={1}
              max={3650}
              dir="ltr"
              {...form.register("recitationRetentionDaysUnreviewed", {
                valueAsNumber: true,
              })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full bg-[var(--accent-primary)] px-8 py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isPending ? t("saving") : t("save")}
        </button>
      </div>
    </form>
  );
}
