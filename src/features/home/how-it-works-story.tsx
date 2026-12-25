"use client";

import { useEffect, useRef } from "react";
import { useMotionSettings } from "@/components/providers/motion-provider";
import { AyahMedallion } from "@/components/shared/ayah-medallion";
import { SacredReveal } from "@/components/motion/sacred-motion";
import type { NumeralStyle } from "@/config/site";

interface HowItWorksStep {
  titleAr: string;
  descriptionAr: string;
}

/**
 * Learning path story:
 * - On desktop full-motion (>= 1024px) with >= 2 steps: lazy-loads GSAP ScrollTrigger
 *   and pins the horizontal step track via GPU `translate3d` (`x`), keeping native vertical scroll smooth.
 * - On mobile, reduced-motion, or admin motion_level = reduced/off: calm vertical/grid timeline.
 */
export function HowItWorksStory({
  titleAr,
  subtitleAr,
  steps,
  numeralStyle,
}: {
  titleAr: string;
  subtitleAr?: string | null;
  steps: HowItWorksStep[];
  numeralStyle: NumeralStyle;
}) {
  const { effectiveMotion } = useMotionSettings();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (effectiveMotion !== "full" || steps.length < 2) {
      return;
    }

    const wrapper = wrapperRef.current;
    const track = trackRef.current;
    if (!wrapper || !track) return;

    let cancelled = false;
    let revertCtx: (() => void) | null = null;

    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([gsapMod, stMod]) => {
        if (cancelled) return;
        const gsap = gsapMod.default;
        const ScrollTrigger = stMod.ScrollTrigger;
        gsap.registerPlugin(ScrollTrigger);

        const mm = gsap.matchMedia();
        mm.add("(min-width: 1024px)", () => {
          const overflowWidth = Math.max(
            0,
            track.scrollWidth - wrapper.clientWidth
          );
          if (overflowWidth <= 16) return;

          // In RTL flex containers, content overflows toward negative X; translate positively to reveal remaining cards.
          const isRtl = getComputedStyle(wrapper).direction === "rtl";
          const deltaX = isRtl ? overflowWidth : -overflowWidth;

          gsap.to(track, {
            x: deltaX,
            ease: "none",
            scrollTrigger: {
              trigger: wrapper,
              start: "top 18%",
              end: () => `+=${Math.min(1100, overflowWidth + 280)}`,
              scrub: 0.6,
              pin: true,
              invalidateOnRefresh: true,
            },
          });
        });

        revertCtx = () => mm.revert();
      }
    );

    return () => {
      cancelled = true;
      revertCtx?.();
    };
  }, [effectiveMotion, steps.length]);

  const useDesktopHorizontal = effectiveMotion === "full" && steps.length >= 2;

  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <SacredReveal className="mb-8 text-center">
        <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          {titleAr}
        </h2>
        {subtitleAr && (
          <p className="mt-2 text-sm text-[var(--text-muted)]">{subtitleAr}</p>
        )}
      </SacredReveal>

      <div
        ref={wrapperRef}
        className={useDesktopHorizontal ? "lg:overflow-hidden" : undefined}
      >
        <div
          ref={trackRef}
          dir="rtl"
          className={
            effectiveMotion === "off"
              ? "grid gap-4 md:grid-cols-3"
              : "flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 lg:flex-nowrap lg:gap-6 lg:overflow-visible lg:pb-2"
          }
          style={{ willChange: useDesktopHorizontal ? "transform" : "auto" }}
        >
          {steps.map((step, idx) => (
            <SacredReveal
              key={`${step.titleAr}-${idx}`}
              delay={idx * 0.06}
              className={
                effectiveMotion === "off"
                  ? "w-full"
                  : "w-[82vw] max-w-[340px] shrink-0 snap-center sm:w-[62vw] md:w-[46%] lg:w-[370px] lg:shrink-0 xl:w-[410px]"
              }
            >
              <div className="sacred-card card-light-sweep flex h-full flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 hover:border-[var(--border-gold)]">
                <div>
                  <AyahMedallion number={idx + 1} numeralStyle={numeralStyle} />
                  <h3 className="font-display mt-4 text-lg font-bold text-[var(--text-primary)]">
                    {step.titleAr}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                    {step.descriptionAr}
                  </p>
                </div>
                <div className="gold-hairline mt-6" aria-hidden="true" />
              </div>
            </SacredReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
