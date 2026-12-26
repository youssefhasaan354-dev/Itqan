"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MotionConfig } from "framer-motion";
import type { MotionLevel } from "@/config/site";
import {
  isLowPowerDevice,
  isTouchDevice,
  prefersReducedMotion,
  resolveEffectiveMotion,
} from "@/lib/motion";

interface MotionContextValue {
  adminMotionLevel: MotionLevel;
  effectiveMotion: MotionLevel;
  isReaderOrAdmin: boolean;
  userReducedMotion: boolean;
  toggleUserReducedMotion: () => void;
}

const USER_REDUCED_MOTION_KEY = "athar-reduce-motion-v1";

const MotionContext = createContext<MotionContextValue>({
  adminMotionLevel: "full",
  effectiveMotion: "reduced",
  isReaderOrAdmin: false,
  userReducedMotion: false,
  toggleUserReducedMotion: () => {},
});

export function useMotionSettings() {
  return useContext(MotionContext);
}

/**
 * Desktop-only GPU cursor glow (`pointer: fine` + `effectiveMotion === "full"`).
 * Uses direct DOM `translate3d` inside `requestAnimationFrame` with zero React re-renders.
 */
function GoldCursorGlow({ enabled }: { enabled: boolean }) {
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;

    let rafId = 0;
    let targetX = -400;
    let targetY = -400;

    const commit = () => {
      rafId = 0;
      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${targetX - 180}px, ${targetY - 180}px, 0)`;
        glowRef.current.style.opacity = "1";
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!rafId) {
        rafId = window.requestAnimationFrame(commit);
      }
    };

    const onPointerLeave = () => {
      if (glowRef.current) {
        glowRef.current.style.opacity = "0";
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 hidden overflow-hidden lg:block"
    >
      <div
        ref={glowRef}
        className="h-[360px] w-[360px] rounded-full opacity-0 transition-opacity duration-300"
        style={{
          background:
            "radial-gradient(circle, rgba(202, 142, 43, 0.11) 0%, rgba(202, 142, 43, 0.03) 42%, transparent 72%)",
          willChange: "transform",
        }}
      />
    </div>
  );
}

/**
 * Synchronizes Lenis smooth scrolling with GSAP ScrollTrigger on a SINGLE
 * shared RAF ticker via lazy dynamic imports ONLY on desktop public pages
 * when motion is enabled. Reader (/mushaf), lesson (/learn), and admin routes
 * keep calm native scrolling without scroll-jacking.
 */
export function MotionProvider({
  children,
  motionLevel = "full",
}: {
  children: ReactNode;
  motionLevel?: MotionLevel;
}) {
  const pathname = usePathname() ?? "/";
  const isReaderOrAdmin =
    pathname.startsWith("/mushaf") ||
    pathname.startsWith("/learn") ||
    pathname.startsWith("/admin");

  const [osReduced, setOsReduced] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  const [isTouch, setIsTouch] = useState(false);
  const [userReducedMotion, setUserReducedMotion] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(USER_REDUCED_MOTION_KEY);
      if (saved === "1") {
        setUserReducedMotion(true);
      }
    } catch {
      // Ignore storage access restrictions cleanly
    }

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let batteryLow = false;

    const syncEnv = () => {
      setOsReduced(prefersReducedMotion());
      setLowPower(isLowPowerDevice() || batteryLow);
      setIsTouch(isTouchDevice());
    };
    syncEnv();

    const navWithBattery = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener?: (t: string, cb: () => void) => void;
      }>;
    };
    navWithBattery
      .getBattery?.()
      .then((bat) => {
        const updateBat = () => {
          batteryLow = !bat.charging && bat.level <= 0.2;
          syncEnv();
        };
        updateBat();
        bat.addEventListener?.("levelchange", updateBat);
        bat.addEventListener?.("chargingchange", updateBat);
      })
      .catch(() => {
        // Battery API unavailable or blocked
      });

    mq.addEventListener("change", syncEnv);
    window.addEventListener("resize", syncEnv, { passive: true });
    return () => {
      mq.removeEventListener("change", syncEnv);
      window.removeEventListener("resize", syncEnv);
    };
  }, []);

  const effectiveMotion = useMemo(
    () =>
      userReducedMotion
        ? ("off" as MotionLevel)
        : resolveEffectiveMotion({
            adminMotionLevel: motionLevel,
            osReducedMotion: osReduced,
            lowPowerDevice: lowPower,
          }),
    [motionLevel, osReduced, lowPower, userReducedMotion]
  );

  const toggleUserReducedMotion = () => {
    setUserReducedMotion((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(USER_REDUCED_MOTION_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors cleanly
      }
      return next;
    });
  };

  // Mirror resolved motion level onto <html> so CSS utilities & tests stay consistent
  useEffect(() => {
    document.documentElement.dataset.motion = effectiveMotion;
  }, [effectiveMotion]);

  // Manage soft focus orientation on route changes without resetting back-nav scroll
  const firstMountRef = useRef(true);
  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    const main = document.getElementById("main-content");
    if (main && document.activeElement === document.body) {
      main.setAttribute("tabindex", "-1");
      main.focus({ preventScroll: true });
    }
  }, [pathname]);

  // Lazy-load Lenis + GSAP ScrollTrigger on ONE shared ticker ONLY for desktop fine-pointer public pages.
  // Touch devices keep 100% native momentum scrolling (no Lenis scroll-jacking).
  useEffect(() => {
    if (effectiveMotion !== "full" || isReaderOrAdmin || isTouch) {
      return;
    }

    let cancelled = false;
    let cleanupFn: (() => void) | null = null;

    void Promise.all([
      import("lenis"),
      import("gsap"),
      import("gsap/ScrollTrigger"),
    ]).then(([lenisMod, gsapMod, stMod]) => {
      if (cancelled) return;
      const Lenis = lenisMod.default;
      const gsap = gsapMod.default;
      const ScrollTrigger = stMod.ScrollTrigger;

      gsap.registerPlugin(ScrollTrigger);

      const lenis = new Lenis({
        duration: 1.0,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        anchors: true,
      });

      lenis.on("scroll", ScrollTrigger.update);

      const updateLenis = (time: number) => {
        lenis.raf(time * 1000);
      };

      gsap.ticker.add(updateLenis);
      gsap.ticker.lagSmoothing(0);

      cleanupFn = () => {
        gsap.ticker.remove(updateLenis);
        lenis.destroy();
      };
    });

    return () => {
      cancelled = true;
      cleanupFn?.();
    };
  }, [effectiveMotion, isReaderOrAdmin, isTouch]);

  const contextValue = useMemo(
    () => ({
      adminMotionLevel: motionLevel,
      effectiveMotion,
      isReaderOrAdmin,
      userReducedMotion,
      toggleUserReducedMotion,
    }),
    [motionLevel, effectiveMotion, isReaderOrAdmin, userReducedMotion]
  );

  return (
    <MotionContext.Provider value={contextValue}>
      <MotionConfig
        reducedMotion={effectiveMotion === "off" ? "always" : "user"}
      >
        <GoldCursorGlow
          enabled={effectiveMotion === "full" && !isReaderOrAdmin && !isTouch}
        />
        {children}
      </MotionConfig>
    </MotionContext.Provider>
  );
}
