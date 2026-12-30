"use client";

import { usePathname } from "next/navigation";
import { ChevronDown, Sparkles } from "lucide-react";
import {
  motion,
  useInView,
  useMotionValue,
  useSpring,
  AnimatePresence,
} from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMotionSettings } from "@/components/providers/motion-provider";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import {
  fadeUpVariant,
  SACRED_EASE,
  SACRED_TRANSITION,
  staggerContainerVariant,
} from "@/lib/motion";

/**
 * GPU-composited reveal container (`transform` + `opacity` only).
 * When `effectiveMotion === "off"`, renders statically with zero transform.
 * When `effectiveMotion === "reduced"`, fades opacity cleanly without Y movement.
 */
export function SacredReveal({
  children,
  delay = 0,
  className = "",
  aboveFold = false,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  aboveFold?: boolean;
}) {
  const { effectiveMotion } = useMotionSettings();

  if (effectiveMotion === "off" || aboveFold) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{
        opacity: 0,
        y: effectiveMotion === "full" ? 16 : 0,
      }}
      whileInView={{
        opacity: 1,
        y: 0,
      }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        duration: effectiveMotion === "full" ? 0.5 : 0.25,
        delay: effectiveMotion === "full" ? delay : 0,
        ease: SACRED_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Subtle page-enter transition preserving native scroll restoration on Back/Forward.
 * Skips SSR initial-opacity fade so first-paint LCP elements are immediately visible.
 */
export function RouteTransitionShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { effectiveMotion, isReaderOrAdmin } = useMotionSettings();
  const hasMountedRef = useRef(false);

  useEffect(() => {
    hasMountedRef.current = true;
  }, []);

  if (effectiveMotion === "off" || isReaderOrAdmin) {
    return <>{children}</>;
  }

  return (
    <motion.div
      key={pathname}
      initial={
        hasMountedRef.current
          ? { opacity: 0.72, y: effectiveMotion === "full" ? 6 : 0 }
          : false
      }
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: SACRED_EASE }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Magnetic attraction wrapper for primary CTAs on fine-pointer desktop only.
 */
export function MagneticButton({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const { effectiveMotion } = useMotionSettings();
  const ref = useRef<HTMLDivElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 260, damping: 22 });
  const y = useSpring(rawY, { stiffness: 260, damping: 22 });

  if (effectiveMotion !== "full") {
    return <div className={`inline-block ${className}`}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.16;
        const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.16;
        rawX.set(Math.max(-8, Math.min(8, dx)));
        rawY.set(Math.max(-6, Math.min(6, dy)));
      }}
      onPointerLeave={() => {
        rawX.set(0);
        rawY.set(0);
      }}
      className={`inline-block ${className}`}
    >
      {children}
    </motion.div>
  );
}

/**
 * Count-up statistic rendered cleanly with tabular-nums to prevent layout shift (CLS = 0).
 */
export function CountUpStat({
  value,
  suffix = "",
  numeralStyle = "arabic_indic",
}: {
  value: number;
  suffix?: string;
  numeralStyle?: NumeralStyle;
}) {
  const { effectiveMotion } = useMotionSettings();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: "some" });
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (effectiveMotion !== "full" || !inView) {
      setDisplay(value);
      return;
    }

    let raf = 0;
    const duration = 420;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) {
        raf = window.requestAnimationFrame(tick);
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [effectiveMotion, inView, value]);

  return (
    <span ref={ref} className="tabular-nums">
      {formatDigits(display, numeralStyle)}
      {suffix}
    </span>
  );
}

/**
 * Accessible animated FAQ accordion with button semantics (`aria-expanded`).
 */
export function SacredAccordion({
  items,
}: {
  items: Array<{ id: string; questionAr: string; answerAr: string }>;
}) {
  const { effectiveMotion } = useMotionSettings();
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div
            key={item.id}
            className="sacred-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] transition-colors hover:border-[var(--border-gold)]"
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="flex w-full items-center justify-between gap-4 p-5 text-start font-semibold text-[var(--text-primary)]"
            >
              <span>{item.questionAr}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--accent-gold)] transition-transform duration-200 ${
                  isOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={
                    effectiveMotion === "off" ? false : { opacity: 0, y: -4 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  exit={effectiveMotion === "off" ? undefined : { opacity: 0 }}
                  transition={SACRED_TRANSITION}
                  className="border-t border-[var(--border-subtle)] px-5 pt-3 pb-5 text-sm leading-relaxed text-[var(--text-secondary)]"
                >
                  {item.answerAr}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Staggered card grid container (transform + opacity only).
 */
export function StaggeredGrid({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const { effectiveMotion } = useMotionSettings();
  if (effectiveMotion === "off") {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      variants={staggerContainerVariant}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: "some" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggeredItem({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const { effectiveMotion } = useMotionSettings();
  if (effectiveMotion === "off") {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div variants={fadeUpVariant} className={className}>
      {children}
    </motion.div>
  );
}

/**
 * Smooth SVG progress ring animated via GPU stroke-dashoffset / opacity.
 */
export function AnimatedProgressRing({
  percentage,
  size = 64,
  strokeWidth = 6,
  label,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label: string;
}) {
  const { effectiveMotion } = useMotionSettings();
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          initial={
            effectiveMotion === "off"
              ? { strokeDashoffset: targetOffset }
              : { strokeDashoffset: circumference }
          }
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.65, ease: SACRED_EASE }}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-[11px] font-bold text-[var(--text-primary)]">
        {label}
      </span>
    </div>
  );
}

/**
 * Opacity-only shimmer skeleton respecting reduce-motion.
 */
export function SacredSkeleton({
  className = "h-12 w-full",
}: {
  className?: string;
}) {
  const { effectiveMotion } = useMotionSettings();
  return (
    <div
      aria-hidden="true"
      className={`rounded-xl bg-[var(--bg-muted)]/70 ${
        effectiveMotion === "off" ? "" : "animate-pulse"
      } ${className}`}
    />
  );
}

/**
 * Calm gold celebration notice (transform + opacity only) for wird / lesson / khatma milestones.
 */
export function SacredCelebrationNotice({
  titleAr,
  subtitleAr,
}: {
  titleAr: string;
  subtitleAr?: string;
}) {
  const { effectiveMotion } = useMotionSettings();
  return (
    <motion.div
      role="status"
      initial={effectiveMotion === "off" ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SACRED_TRANSITION}
      className="flex items-start gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-3 text-xs shadow-xs"
    >
      <Sparkles
        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]"
        aria-hidden="true"
      />
      <div>
        <p className="font-bold text-[var(--text-primary)]">{titleAr}</p>
        {subtitleAr && (
          <p className="mt-0.5 text-[var(--text-muted)]">{subtitleAr}</p>
        )}
      </div>
    </motion.div>
  );
}
