"use client";

import { useState } from "react";
import {
  Baby,
  CalendarDays,
  ClipboardCheck,
  NotebookPen,
  Trophy,
  UserPlus,
} from "lucide-react";
import {
  CompetitionsTab,
  type AdminCompetitionResultRow,
  type AdminCompetitionRow,
} from "@/features/admin/extensions/competitions-tab";
import {
  EventsTab,
  type AdminEventRow,
} from "@/features/admin/extensions/events-tab";
import {
  KidsTab,
  type AdminKidsResourceRow,
} from "@/features/admin/extensions/kids-tab";
import {
  PlacementsTab,
  type AdminPlacementRow,
} from "@/features/admin/extensions/placements-tab";
import {
  PlansTab,
  type AdminMemorisationPlanRow,
} from "@/features/admin/extensions/plans-tab";
import {
  TeachersTab,
  type AdminTeacherAppRow,
} from "@/features/admin/extensions/teachers-tab";

export type ExtensionTabKey =
  "events" | "competitions" | "teachers" | "kids" | "placements" | "plans";

export function ExtensionsAdminClient({
  canEvents,
  canCourses,
  canUsers,
  events,
  competitions,
  competitionResults,
  teacherApplications,
  kidsResources,
  placementResults,
  memorisationPlans,
  users,
  halaqat,
  initialTab,
}: {
  canEvents: boolean;
  canCourses: boolean;
  canUsers: boolean;
  events: AdminEventRow[];
  competitions: AdminCompetitionRow[];
  competitionResults: AdminCompetitionResultRow[];
  teacherApplications: AdminTeacherAppRow[];
  kidsResources: AdminKidsResourceRow[];
  placementResults: AdminPlacementRow[];
  memorisationPlans: AdminMemorisationPlanRow[];
  users: Array<{ id: string; label: string }>;
  halaqat: Array<{ id: string; title_ar: string }>;
  initialTab?: ExtensionTabKey;
}) {
  const tabs: Array<{
    key: ExtensionTabKey;
    label: string;
    icon: typeof CalendarDays;
    visible: boolean;
  }> = [
    {
      key: "events",
      label: "الفعاليات",
      icon: CalendarDays,
      visible: canEvents,
    },
    {
      key: "competitions",
      label: "المسابقات والنتائج",
      icon: Trophy,
      visible: canCourses,
    },
    {
      key: "teachers",
      label: "طلبات المعلمين",
      icon: UserPlus,
      visible: canUsers,
    },
    {
      key: "kids",
      label: "ركن الأطفال",
      icon: Baby,
      visible: canCourses,
    },
    {
      key: "placements",
      label: "تحديد المستوى",
      icon: ClipboardCheck,
      visible: canUsers,
    },
    {
      key: "plans",
      label: "خطط الحفظ",
      icon: NotebookPen,
      visible: canCourses,
    },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);
  const defaultTab =
    visibleTabs.find((t) => t.key === initialTab)?.key ??
    visibleTabs[0]?.key ??
    "events";

  const [activeTab, setActiveTab] = useState<ExtensionTabKey>(defaultTab);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">
          إدارة الفعاليات والمسابقات والأنشطة
        </h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          إدارة الفعاليات، المسابقات والنتائج الخاصة، طلبات انضمام المعلمين، ركن
          الأطفال، اعتماد تحديد المستوى، وخطط الحفظ اليومية.
        </p>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl p-3 text-xs font-medium ${
            feedback.ok
              ? "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border border-red-500/30 bg-red-500/10 text-red-600"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div
        role="tablist"
        aria-label="أقسام إدارة الأنشطة"
        className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3"
      >
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(t.key);
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-gold)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "events" && canEvents && (
        <EventsTab items={events} onFeedback={setFeedback} />
      )}
      {activeTab === "competitions" && canCourses && (
        <CompetitionsTab
          competitions={competitions}
          results={competitionResults}
          users={users}
          onFeedback={setFeedback}
        />
      )}
      {activeTab === "teachers" && canUsers && (
        <TeachersTab items={teacherApplications} onFeedback={setFeedback} />
      )}
      {activeTab === "kids" && canCourses && (
        <KidsTab items={kidsResources} onFeedback={setFeedback} />
      )}
      {activeTab === "placements" && canUsers && (
        <PlacementsTab
          items={placementResults}
          users={users}
          halaqat={halaqat}
          onFeedback={setFeedback}
        />
      )}
      {activeTab === "plans" && canCourses && (
        <PlansTab
          items={memorisationPlans}
          users={users}
          onFeedback={setFeedback}
        />
      )}
    </div>
  );
}
