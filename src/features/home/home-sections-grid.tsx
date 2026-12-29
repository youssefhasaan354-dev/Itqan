import Link from "next/link";
import {
  Baby,
  BookMarked,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Clock,
  Compass,
  FileQuestion,
  GraduationCap,
  HeartHandshake,
  HelpCircle,
  Library,
  Mail,
  MessageSquare,
  Newspaper,
  NotebookPen,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
  Wallet,
  Download,
  Award,
} from "lucide-react";
import { SacredReveal } from "@/components/motion/sacred-motion";
import type {
  PlatformSectionLink,
  SectionIconKey,
} from "@/config/sections-nav";

const ICON_MAP: Record<SectionIconKey, typeof BookOpen> = {
  courses: BookOpen,
  mushaf: BookMarked,
  downloads: Download,
  events: CalendarDays,
  competitions: Trophy,
  kids: Baby,
  prayer: Clock,
  placement: Compass,
  joinTeacher: UserPlus,
  parent: ShieldCheck,
  plan: NotebookPen,
  blog: Newspaper,
  faq: HelpCircle,
  schedule: CalendarDays,
  assignments: ClipboardCheck,
  support: MessageSquare,
  surveys: FileQuestion,
  teachers: GraduationCap,
  admissions: Users,
  library: Library,
  ijazah: Award,
  pricing: Wallet,
  about: HeartHandshake,
  contact: Mail,
  hifz: BookMarked,
  sources: ShieldCheck,
};

export function HomeSectionsGrid({ items }: { items: PlatformSectionLink[] }) {
  if (items.length === 0) return null;

  return (
    <section
      aria-label="أقسام المنصة"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <SacredReveal className="mb-8 text-center">
        <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          أقسام المنصة
        </h2>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          وصول سريع لجميع الأقسام والأنشطة المفعّلة في الأكاديمية.
        </p>
      </SacredReveal>

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {items.map((item, idx) => {
          const Icon = ICON_MAP[item.icon] ?? BookOpen;
          return (
            <SacredReveal key={item.href} delay={Math.min(idx * 0.03, 0.25)}>
              <Link
                href={item.href}
                className="sacred-card card-light-sweep group flex h-full flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 transition-colors hover:border-[var(--border-gold)]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-gold)]">
                    {item.labelAr}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    {item.descriptionAr}
                  </p>
                </div>
              </Link>
            </SacredReveal>
          );
        })}
      </div>
    </section>
  );
}
