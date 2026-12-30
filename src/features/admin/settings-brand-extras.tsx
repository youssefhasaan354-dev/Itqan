"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import {
  updateSettingsExtrasAction,
  uploadSiteImageSlotAction,
} from "@/features/admin/settings-extras-actions";
import type { NavConfigItem } from "@/config/site";

interface SettingsBrandExtrasProps {
  initialTaglineEn: string;
  initialNavConfig: NavConfigItem[];
  initialFooterShowAttribution: boolean;
  initialFooterExtraLinks: NavConfigItem[];
  initialSiteImages: {
    heroImage: string;
    aboutImage: string;
    nonArabImage: string;
    domeImage: string;
    ogImage: string;
  };
  initialCustomColors: {
    primaryNavy: string;
    accentGold: string;
    accentGoldText: string;
  };
}

const IMAGE_SLOTS: Array<{
  key: "heroImage" | "aboutImage" | "nonArabImage" | "domeImage" | "ogImage";
  labelAr: string;
  defaultPath: string;
}> = [
  {
    key: "heroImage",
    labelAr: "صورة الواجهة الرئيسية (Hero)",
    defaultPath: "/images/hero-mosque.webp",
  },
  {
    key: "aboutImage",
    labelAr: "صورة قسم عن الأكاديمية",
    defaultPath: "/images/study-desk.webp",
  },
  {
    key: "nonArabImage",
    labelAr: "صورة قسم غير الناطقين بالعربية",
    defaultPath: "/images/study-desk.webp",
  },
  {
    key: "domeImage",
    labelAr: "صورة القبة الهندسية",
    defaultPath: "/images/islamic-dome.webp",
  },
  {
    key: "ogImage",
    labelAr: "صورة المشاركة الاجتماعية (OG)",
    defaultPath: "/brand/og-default.png",
  },
];

export function SettingsBrandExtras({
  initialTaglineEn,
  initialNavConfig,
  initialFooterShowAttribution,
  initialFooterExtraLinks,
  initialSiteImages,
  initialCustomColors,
}: SettingsBrandExtrasProps) {
  const [taglineEn, setTaglineEn] = useState(initialTaglineEn);
  const [navConfig, setNavConfig] = useState<NavConfigItem[]>(initialNavConfig);
  const [showAttribution, setShowAttribution] = useState(
    initialFooterShowAttribution
  );
  const [extraLinks, setExtraLinks] = useState<NavConfigItem[]>(
    initialFooterExtraLinks
  );
  const [siteImages, setSiteImages] = useState(initialSiteImages);
  const [customColors, setCustomColors] = useState(initialCustomColors);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function moveItem(
    list: NavConfigItem[],
    setter: (next: NavConfigItem[]) => void,
    idx: number,
    dir: -1 | 1
  ) {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const copy = [...list];
    const [m] = copy.splice(idx, 1);
    if (!m) return;
    copy.splice(target, 0, m);
    setter(copy.map((item, i) => ({ ...item, sortOrder: i })));
  }

  function handleSaveAll() {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateSettingsExtrasAction({
        taglineEn,
        navConfig,
        footerConfig: {
          showAttribution,
          extraLinks,
        },
        siteImages,
        customColors,
      });
      setFeedback(
        res.ok
          ? { type: "ok", text: res.message }
          : { type: "err", text: res.error }
      );
    });
  }

  function handleUploadSlot(
    slot: "heroImage" | "aboutImage" | "nonArabImage" | "domeImage" | "ogImage",
    file: File | null
  ) {
    if (!file) return;
    const fd = new FormData();
    fd.set("slot", slot);
    fd.set("image", file);
    startTransition(async () => {
      const res = await uploadSiteImageSlotAction(fd);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setSiteImages((prev) => ({ ...prev, [slot]: res.data.url }));
      setFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <section className="mt-8 space-y-6 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
            التحكم المتقدم: القوائم والصور والألوان والشعار الإنجليزي
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            جميع التعديلات هنا تنعكس فوراً في الموقع وتُسجّل في سجل التدقيق.
          </p>
        </div>
        <button
          type="button"
          disabled={isPending}
          onClick={handleSaveAll}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          {isPending ? "جارٍ الحفظ..." : "حفظ الإعدادات المتقدمة"}
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* English Tagline & Custom Colors */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            الوصف المختصر (EN Tagline)
          </label>
          <input
            type="text"
            dir="ltr"
            value={taglineEn}
            onChange={(e) => setTaglineEn(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            اللون الأساسي (كحلي #RRGGBB)
          </label>
          <input
            type="text"
            dir="ltr"
            placeholder="#002057"
            value={customColors.primaryNavy}
            onChange={(e) =>
              setCustomColors((p) => ({ ...p, primaryNavy: e.target.value }))
            }
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            اللون الذهبي الزخرفي
          </label>
          <input
            type="text"
            dir="ltr"
            placeholder="#CA8E2B"
            value={customColors.accentGold}
            onChange={(e) =>
              setCustomColors((p) => ({ ...p, accentGold: e.target.value }))
            }
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            الذهبي للنصوص (AA)
          </label>
          <input
            type="text"
            dir="ltr"
            placeholder="#8A5C12"
            value={customColors.accentGoldText}
            onChange={(e) =>
              setCustomColors((p) => ({ ...p, accentGoldText: e.target.value }))
            }
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-xs"
          />
        </div>
      </div>

      {/* Site Images Replacement */}
      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">
          صور الموقع القابلة للاستبدال
        </h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {IMAGE_SLOTS.map((slot) => {
            const val = siteImages[slot.key] || slot.defaultPath;
            return (
              <div
                key={slot.key}
                className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={val}
                  alt={slot.labelAr}
                  className="aspect-video w-full rounded-xl border border-[var(--border-subtle)] object-cover"
                />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {slot.labelAr}
                </p>
                <input
                  type="text"
                  dir="ltr"
                  value={siteImages[slot.key]}
                  onChange={(e) =>
                    setSiteImages((p) => ({ ...p, [slot.key]: e.target.value }))
                  }
                  placeholder={slot.defaultPath}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px]"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="cursor-pointer rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)]">
                    رفع صورة جديدة
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleUploadSlot(slot.key, e.target.files?.[0] ?? null)
                      }
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSiteImages((p) => ({
                        ...p,
                        [slot.key]: slot.defaultPath,
                      }))
                    }
                    className="text-[11px] text-[var(--text-muted)] hover:underline"
                  >
                    استعادة الافتراضي
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Header Navigation Editor */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            روابط إضافية في قائمة الهيدر (إنشاء / ترتيب / إخفاء)
          </h3>
          <button
            type="button"
            onClick={() =>
              setNavConfig((prev) => [
                ...prev,
                {
                  id: `nav-${Date.now()}`,
                  href: "/about",
                  labelAr: "عن الأكاديمية",
                  labelEn: "About",
                  sortOrder: prev.length,
                  hidden: false,
                },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>إضافة رابط هيدر</span>
          </button>
        </div>
        {navConfig.map((item, idx) => (
          <div
            key={item.id}
            className="grid items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 sm:grid-cols-[1fr_1fr_1fr_auto]"
          >
            <input
              type="text"
              placeholder="الاسم بالعربية"
              value={item.labelAr}
              onChange={(e) =>
                setNavConfig((p) =>
                  p.map((x, i) =>
                    i === idx ? { ...x, labelAr: e.target.value } : x
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              placeholder="English Label"
              value={item.labelEn ?? ""}
              onChange={(e) =>
                setNavConfig((p) =>
                  p.map((x, i) =>
                    i === idx ? { ...x, labelEn: e.target.value } : x
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              placeholder="/about"
              value={item.href}
              onChange={(e) =>
                setNavConfig((p) =>
                  p.map((x, i) =>
                    i === idx ? { ...x, href: e.target.value } : x
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="أعلى"
                onClick={() => moveItem(navConfig, setNavConfig, idx, -1)}
                className="rounded p-1 hover:bg-[var(--bg-muted)]"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="أسفل"
                onClick={() => moveItem(navConfig, setNavConfig, idx, 1)}
                className="rounded p-1 hover:bg-[var(--bg-muted)]"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="إخفاء"
                onClick={() =>
                  setNavConfig((p) =>
                    p.map((x, i) =>
                      i === idx ? { ...x, hidden: !x.hidden } : x
                    )
                  )
                }
                className="rounded p-1 text-[var(--accent-gold)] hover:bg-[var(--bg-muted)]"
              >
                {item.hidden ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                aria-label="حذف"
                onClick={() =>
                  setNavConfig((p) => p.filter((_, i) => i !== idx))
                }
                className="rounded p-1 text-red-600 hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Footer Settings */}
      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            إعدادات وروابط الفوتر الإضافية
          </h3>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={showAttribution}
                onChange={(e) => setShowAttribution(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              <span>إظهار سطر مصادر القرآن</span>
            </label>
            <button
              type="button"
              onClick={() =>
                setExtraLinks((prev) => [
                  ...prev,
                  {
                    id: `ft-${Date.now()}`,
                    href: "/contact",
                    labelAr: "رابط إضافي",
                    labelEn: "Extra Link",
                    sortOrder: prev.length,
                    hidden: false,
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إضافة رابط فوتر</span>
            </button>
          </div>
        </div>
        {extraLinks.map((item, idx) => (
          <div
            key={item.id}
            className="grid items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 sm:grid-cols-[1fr_1fr_1fr_auto]"
          >
            <input
              type="text"
              value={item.labelAr}
              onChange={(e) =>
                setExtraLinks((p) =>
                  p.map((x, i) =>
                    i === idx ? { ...x, labelAr: e.target.value } : x
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              value={item.labelEn ?? ""}
              onChange={(e) =>
                setExtraLinks((p) =>
                  p.map((x, i) =>
                    i === idx ? { ...x, labelEn: e.target.value } : x
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              value={item.href}
              onChange={(e) =>
                setExtraLinks((p) =>
                  p.map((x, i) =>
                    i === idx ? { ...x, href: e.target.value } : x
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="أعلى"
                onClick={() => moveItem(extraLinks, setExtraLinks, idx, -1)}
                className="rounded p-1 hover:bg-[var(--bg-muted)]"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="أسفل"
                onClick={() => moveItem(extraLinks, setExtraLinks, idx, 1)}
                className="rounded p-1 hover:bg-[var(--bg-muted)]"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="إخفاء"
                onClick={() =>
                  setExtraLinks((p) =>
                    p.map((x, i) =>
                      i === idx ? { ...x, hidden: !x.hidden } : x
                    )
                  )
                }
                className="rounded p-1 text-[var(--accent-gold)] hover:bg-[var(--bg-muted)]"
              >
                {item.hidden ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                aria-label="حذف"
                onClick={() =>
                  setExtraLinks((p) => p.filter((_, i) => i !== idx))
                }
                className="rounded p-1 text-red-600 hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
