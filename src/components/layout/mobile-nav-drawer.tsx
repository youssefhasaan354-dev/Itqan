"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MotionToggle } from "./motion-toggle";

export interface NavLinkItem {
  href: string;
  label: string;
  highlight?: boolean;
}

/**
 * Accessible mobile RTL navigation drawer triggered from the top bar.
 */
export function MobileNavDrawer({
  links,
  registerHref,
  registerLabel,
}: {
  links: NavLinkItem[];
  registerHref: string | null;
  registerLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (links.length === 0 && !registerHref) return null;

  return (
    <div className="lg:hidden">
      <button
        ref={toggleBtnRef}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-primary-nav"
        aria-label={open ? "إغلاق قائمة التنقل" : "فتح قائمة التنقل"}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
      >
        {open ? (
          <X className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Menu className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      {open && (
        <nav
          id="mobile-primary-nav"
          aria-label="التنقل على الجوال"
          className="absolute inset-x-0 top-16 z-50 border-b border-[var(--border-gold)] bg-[var(--bg-elevated)]/98 px-4 py-4 shadow-lg backdrop-blur-md"
        >
          <ul className="space-y-1.5">
            {links.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-[44px] items-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    item.highlight
                      ? "bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li className="pt-1">
              <MotionToggle />
            </li>
            {registerHref && (
              <li className="pt-2">
                <Link
                  href={registerHref}
                  onClick={() => setOpen(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-4 py-2.5 text-center text-sm font-semibold text-[var(--accent-primary-fg)]"
                >
                  {registerLabel}
                </Link>
              </li>
            )}
          </ul>
        </nav>
      )}
    </div>
  );
}
