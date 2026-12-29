"use client";

import Link from "next/link";
import { ChevronDown, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MotionToggle } from "./motion-toggle";

export interface NavLinkItem {
  href: string;
  label: string;
  highlight?: boolean;
}

export interface MobileNavGroup {
  id: string;
  labelAr: string;
  links: NavLinkItem[];
}

/**
 * Accessible mobile RTL grouped navigation drawer triggered from the top bar.
 */
export function MobileNavDrawer({
  links,
  groups,
  registerHref,
  registerLabel,
}: {
  links: NavLinkItem[];
  groups?: MobileNavGroup[];
  registerHref: string | null;
  registerLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(
    groups?.[0]?.id ?? null
  );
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

  if (links.length === 0 && (!groups || groups.length === 0) && !registerHref) {
    return null;
  }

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
          className="absolute inset-x-0 top-16 z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto border-b border-[var(--border-gold)] bg-[var(--bg-elevated)]/98 px-4 py-4 shadow-lg backdrop-blur-md"
        >
          <div className="space-y-2">
            {groups && groups.length > 0 ? (
              groups.map((group) => {
                const isExpanded = expandedGroupId === group.id;
                return (
                  <div
                    key={group.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/60"
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedGroupId((cur) =>
                          cur === group.id ? null : group.id
                        )
                      }
                      className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2 text-sm font-bold text-[var(--text-primary)]"
                    >
                      <span>{group.labelAr}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-[var(--accent-gold)] transition-transform ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isExpanded && (
                      <ul className="space-y-1 border-t border-[var(--border-subtle)] p-2">
                        {group.links.map((item) => (
                          <li key={item.href}>
                            <Link
                              href={item.href}
                              onClick={() => setOpen(false)}
                              className={`flex min-h-[44px] items-center rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                                item.highlight
                                  ? "bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                                  : "text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                              }`}
                            >
                              {item.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })
            ) : (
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
              </ul>
            )}

            {links
              .filter((l) => l.highlight)
              .map((item) => (
                <Link
                  key={`hl-${item.href}`}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm font-bold text-[var(--accent-gold)]"
                >
                  {item.label}
                </Link>
              ))}

            <div className="pt-1">
              <MotionToggle />
            </div>

            {registerHref && (
              <div className="pt-2">
                <Link
                  href={registerHref}
                  onClick={() => setOpen(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-4 py-2.5 text-center text-sm font-semibold text-[var(--accent-primary-fg)]"
                >
                  {registerLabel}
                </Link>
              </div>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
