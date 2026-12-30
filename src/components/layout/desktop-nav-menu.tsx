"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface DesktopNavGroup {
  id: string;
  labelAr: string;
  links: Array<{ href: string; labelAr: string; descriptionAr: string }>;
}

/**
 * Accessible grouped dropdown menus for desktop RTL navigation.
 */
export function DesktopNavMenu({
  groups,
  adminLink,
}: {
  groups: DesktopNavGroup[];
  adminLink: { href: string; label: string } | null;
}) {
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openGroupId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenGroupId(null);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpenGroupId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [openGroupId]);

  return (
    <div ref={containerRef} className="hidden items-center gap-1 lg:flex">
      {groups.map((group) => {
        const isOpen = openGroupId === group.id;
        return (
          <div key={group.id} className="relative">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-haspopup="menu"
              onClick={() =>
                setOpenGroupId((cur) => (cur === group.id ? null : group.id))
              }
              className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-sm font-medium whitespace-nowrap transition-colors ${
                isOpen
                  ? "bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]/70 hover:text-[var(--accent-gold)]"
              }`}
            >
              <span>{group.labelAr}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>

            {isOpen && (
              <div
                role="menu"
                aria-label={group.labelAr}
                className="tab-fade-in absolute start-0 top-full z-50 mt-2 w-72 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-2 shadow-xl"
              >
                <ul className="space-y-0.5">
                  {group.links.map((item) => (
                    <li key={item.href} role="none">
                      <Link
                        role="menuitem"
                        href={item.href}
                        onClick={() => setOpenGroupId(null)}
                        className="block rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--bg-secondary)]"
                      >
                        <p className="text-sm font-semibold text-[var(--text-primary)]">
                          {item.labelAr}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-muted)]">
                          {item.descriptionAr}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}
      {adminLink && (
        <Link
          href={adminLink.href}
          className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-semibold whitespace-nowrap text-[var(--accent-gold)] transition-opacity hover:opacity-85"
        >
          {adminLink.label}
        </Link>
      )}
    </div>
  );
}
