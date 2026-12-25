import type { Transition, Variants } from "framer-motion";
import type { MotionLevel } from "@/config/site";

export const SACRED_EASE = [0.22, 1, 0.36, 1] as const;
export const GOLD_SWEEP_EASE = [0.65, 0, 0.35, 1] as const;
export const GSAP_SACRED_EASE = "power3.out";

export const MOTION_DURATION = {
  micro: 0.18,
  standard: 0.42,
  editorial: 0.72,
  ambient: 48,
} as const;

export const SACRED_TRANSITION: Transition = {
  duration: MOTION_DURATION.standard,
  ease: SACRED_EASE,
};

export const EDITORIAL_TRANSITION: Transition = {
  duration: MOTION_DURATION.editorial,
  ease: SACRED_EASE,
};

/**
 * GPU-composited reveal variants (`transform` + `opacity` only).
 * Never animates layout properties (`width`, `height`, `margin`, `padding`).
 */
export const fadeUpVariant: Variants = {
  hidden: {
    opacity: 0,
    y: 16,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: SACRED_TRANSITION,
  },
};

export const fadeInVariant: Variants = {
  hidden: {
    opacity: 0,
  },
  visible: {
    opacity: 1,
    transition: { duration: MOTION_DURATION.standard, ease: SACRED_EASE },
  },
};

export const staggerContainerVariant: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.04,
    },
  },
};

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(pointer: coarse)").matches ||
    navigator.maxTouchPoints > 0
  );
}

/**
 * Hardware/network conservation heuristics only (so normal phones & tablets
 * enjoy the full motion system with native touch momentum scrolling).
 */
export function isLowPowerDevice(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const saveData = Boolean(nav.connection?.saveData);
  const lowMemory =
    typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2;
  const lowCores =
    typeof navigator.hardwareConcurrency === "number" &&
    navigator.hardwareConcurrency <= 2;
  return saveData || lowMemory || lowCores;
}

/**
 * Resolves effective client motion tier from admin site_settings override,
 * OS `prefers-reduced-motion`, and low-power/mobile hardware profile.
 */
export function resolveEffectiveMotion(params: {
  adminMotionLevel: MotionLevel;
  osReducedMotion: boolean;
  lowPowerDevice: boolean;
}): MotionLevel {
  if (params.adminMotionLevel === "off" || params.osReducedMotion) {
    return "off";
  }
  if (params.adminMotionLevel === "reduced" || params.lowPowerDevice) {
    return "reduced";
  }
  return "full";
}
