"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Layered Islamic 8-pointed star (girih) geometric SVG backdrop.
 * Automatically pauses ambient rotation when off-screen via IntersectionObserver,
 * and stops completely when motion_level is reduced/off or reduced-motion is requested.
 */
export function GeometricPattern({ className = "" }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none overflow-hidden select-none ${className}`}
    >
      <svg
        viewBox="0 0 400 400"
        className={`sacred-rotate hero-ambient-drift h-full w-full animate-[spin_90s_linear_infinite] text-[var(--gold)] opacity-[0.14] ${
          inView ? "" : "motion-paused"
        }`}
        fill="none"
      >
        <g
          stroke="currentColor"
          strokeWidth="1"
          className="text-[var(--navy)] dark:text-[var(--gold-light)]"
          strokeOpacity="0.45"
        >
          <rect x="100" y="100" width="200" height="200" />
          <rect
            x="100"
            y="100"
            width="200"
            height="200"
            transform="rotate(45 200 200)"
          />
          <circle cx="200" cy="200" r="148" strokeDasharray="4 6" />
          <circle cx="200" cy="200" r="118" strokeOpacity="0.35" />
          <circle cx="200" cy="200" r="78" />
          <rect
            x="144"
            y="144"
            width="112"
            height="112"
            transform="rotate(22.5 200 200)"
          />
          <rect
            x="144"
            y="144"
            width="112"
            height="112"
            transform="rotate(67.5 200 200)"
          />
        </g>
        <g stroke="currentColor" strokeWidth="0.7" strokeOpacity="0.65">
          <polygon points="200,32 232,168 368,200 232,232 200,368 168,232 32,200 168,168" />
        </g>
      </svg>
    </div>
  );
}
