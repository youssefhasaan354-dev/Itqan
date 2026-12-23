"use client";

import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { useMotionSettings } from "@/components/providers/motion-provider";
import { MagneticButton } from "@/components/motion/sacred-motion";
import { GeometricPattern } from "@/components/shared/geometric-pattern";

interface HomeHeroProps {
  platformNameAr: string;
  eyebrow: string;
  headline: string;
  subtitle: string;
  primaryHref: string | null;
  primaryLabel: string;
  secondaryHref: string | null;
  secondaryLabel: string;
}

/**
 * Sacred editorial hero:
 * - Splits brand/headline ONLY by words (never characters, zero letter-spacing overrides)
 * - Slow scrubbed parallax on geometric backdrop (`transform` only, desktop full motion)
 * - Magnetic desktop primary CTAs
 */
export function HomeHero({
  platformNameAr,
  eyebrow,
  headline,
  subtitle,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
}: HomeHeroProps) {
  const heroRef = useRef<HTMLElement>(null);
  const { effectiveMotion } = useMotionSettings();

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const bgParallaxY = useTransform(scrollYProgress, [0, 1], [0, 64]);
  const bgParallaxOpacity = useTransform(scrollYProgress, [0, 1], [1, 0.35]);

  const brandWords = platformNameAr.trim().split(/\s+/).filter(Boolean);
  const headlineWords = headline.trim().split(/\s+/).filter(Boolean);

  return (
    <section
      ref={heroRef}
      className="relative mx-auto flex min-h-[72dvh] max-w-7xl flex-col items-center justify-center overflow-hidden px-4 py-20 text-center sm:px-6 lg:px-8"
    >
      {/* Layered geometric parallax backdrop */}
      <motion.div
        aria-hidden="true"
        style={
          effectiveMotion === "full"
            ? { y: bgParallaxY, opacity: bgParallaxOpacity }
            : undefined
        }
        className="pointer-events-none absolute -top-14 flex items-center justify-center"
      >
        <GeometricPattern className="h-[520px] w-[520px] sm:h-[600px] sm:w-[600px]" />
      </motion.div>

      <div className="relative z-10 mx-auto w-full max-w-4xl space-y-6">
        <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)]/90 px-4 py-1.5 text-xs font-medium text-[var(--accent-gold)] shadow-xs">
          <span aria-hidden="true">۞</span>
          <span className="inline-flex gap-1.5">
            {brandWords.map((word, idx) => (
              <span
                key={`${word}-${idx}`}
                style={
                  effectiveMotion === "full"
                    ? { animationDelay: `${idx * 70}ms` }
                    : undefined
                }
                className="sacred-word-rise inline-block font-bold"
              >
                {word}
              </span>
            ))}
          </span>
          <span aria-hidden="true">—</span>
          <span>{eyebrow}</span>
        </div>

        <h1 className="font-display text-4xl leading-snug font-bold text-[var(--text-primary)] sm:text-5xl lg:text-6xl">
          <span className="inline-flex flex-wrap justify-center gap-x-2.5 gap-y-1">
            {headlineWords.map((word, idx) => (
              <span
                key={`${word}-${idx}`}
                style={
                  effectiveMotion === "full"
                    ? { animationDelay: `${60 + idx * 45}ms` }
                    : undefined
                }
                className="sacred-word-rise inline-block"
              >
                {word}
              </span>
            ))}
          </span>
        </h1>

        <p className="mx-auto max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
          {subtitle}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-3">
          {primaryHref && (
            <MagneticButton>
              <Link
                href={primaryHref}
                className="inline-flex h-12 items-center rounded-full bg-[var(--accent-primary)] px-7 text-sm font-semibold text-[var(--accent-primary-fg)] shadow-sm transition-opacity hover:opacity-90"
              >
                {primaryLabel}
              </Link>
            </MagneticButton>
          )}
          {secondaryHref && (
            <MagneticButton>
              <Link
                href={secondaryHref}
                className="inline-flex h-12 items-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-7 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--gold)]"
              >
                {secondaryLabel}
              </Link>
            </MagneticButton>
          )}
        </div>
      </div>
    </section>
  );
}
