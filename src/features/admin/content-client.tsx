"use client";

import { useRouter } from "next/navigation";
import { BookOpen, Film, Image as ImageIcon, Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import type { NumeralStyle } from "@/config/site";
import {
  changeContentStatusAction,
  reorderContentItemsAction,
} from "@/features/admin/content-actions";
import type { ContentStatusValue } from "@/features/admin/content-schemas";
import { CoursesModulesTab } from "./content/courses-modules-tab";
import { LessonsTab } from "./content/lessons-tab";
import { MediaTab } from "./content/media-tab";
import { TracksTab } from "./content/tracks-tab";
import type {
  BrokenLinkCheckItem,
  ContentFeedback,
  CourseItem,
  LessonExternalResourceItem,
  LessonItem,
  MediaAssetItem,
  ModuleItem,
  TrackItem,
} from "./content/types";

export type {
  BrokenLinkCheckItem,
  CourseItem,
  LessonExternalResourceItem,
  LessonItem,
  MediaAssetItem,
  ModuleItem,
  TrackItem,
} from "./content/types";

interface ContentLibraryClientProps {
  initialTracks: TrackItem[];
  initialCourses: CourseItem[];
  initialModules: ModuleItem[];
  initialLessons: LessonItem[];
  initialExternalResources: LessonExternalResourceItem[];
  initialMedia: MediaAssetItem[];
  initialBrokenLinks: BrokenLinkCheckItem[];
  teachers: Array<{ id: string; label: string; isTeacher: boolean }>;
  canWriteCourses: boolean;
  canWriteMedia: boolean;
  numeralStyle: NumeralStyle;
}

type ContentTab = "tracks" | "courses" | "lessons" | "media";

export function ContentLibraryClient({
  initialTracks,
  initialCourses,
  initialModules,
  initialLessons,
  initialExternalResources,
  initialMedia,
  initialBrokenLinks,
  teachers,
  canWriteCourses,
  canWriteMedia,
  numeralStyle,
}: ContentLibraryClientProps) {
  const t = useTranslations("admin.content");
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<ContentTab>("tracks");
  const [feedback, setFeedback] = useState<ContentFeedback | null>(null);

  const publicImageAssets = useMemo(
    () =>
      initialMedia.filter(
        (m) => m.bucket === "public-assets" && m.mimeType.startsWith("image/")
      ),
    [initialMedia]
  );

  const notifyResult = (res: {
    ok: boolean;
    message?: string;
    error?: string;
  }) => {
    setFeedback(
      res.ok
        ? { type: "success", text: res.message ?? "تم الحفظ بنجاح." }
        : { type: "error", text: res.error ?? "تعذر تنفيذ العملية." }
    );
    if (res.ok) router.refresh();
  };

  const handleStatusChange = (
    entity: "tracks" | "courses" | "lessons",
    id: string,
    status: ContentStatusValue
  ) => {
    startTransition(async () => {
      setFeedback(null);
      const res = await changeContentStatusAction({ entity, id, status });
      notifyResult(res);
    });
  };

  const handleReorder = (
    entity: "tracks" | "courses" | "modules" | "lessons",
    orderedIds: string[] | null
  ) => {
    if (!orderedIds) return;
    startTransition(async () => {
      setFeedback(null);
      const res = await reorderContentItemsAction({ entity, orderedIds });
      notifyResult(res);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {t("heading")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-xs font-medium">
          {(
            [
              { id: "tracks", label: t("tracksTab"), icon: Layers },
              { id: "courses", label: t("coursesTab"), icon: BookOpen },
              { id: "lessons", label: t("lessonsTab"), icon: Film },
              { id: "media", label: t("mediaTab"), icon: ImageIcon },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-colors ${
                  activeTab === tab.id
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl p-4 text-xs font-medium ${
            feedback.type === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {activeTab === "tracks" && (
        <TracksTab
          tracks={initialTracks}
          canWriteCourses={canWriteCourses}
          numeralStyle={numeralStyle}
          onStatusChange={handleStatusChange}
          onReorder={handleReorder}
          notifyResult={notifyResult}
          clearFeedback={() => setFeedback(null)}
        />
      )}

      {activeTab === "courses" && (
        <CoursesModulesTab
          tracks={initialTracks}
          courses={initialCourses}
          modules={initialModules}
          publicImageAssets={publicImageAssets}
          teachers={teachers}
          canWriteCourses={canWriteCourses}
          numeralStyle={numeralStyle}
          onStatusChange={handleStatusChange}
          onReorder={handleReorder}
          notifyResult={notifyResult}
          clearFeedback={() => setFeedback(null)}
        />
      )}

      {activeTab === "lessons" && (
        <LessonsTab
          courses={initialCourses}
          modules={initialModules}
          lessons={initialLessons}
          externalResources={initialExternalResources}
          canWriteCourses={canWriteCourses}
          onStatusChange={handleStatusChange}
          onReorder={handleReorder}
          notifyResult={notifyResult}
          clearFeedback={() => setFeedback(null)}
        />
      )}

      {activeTab === "media" && (
        <MediaTab
          mediaAssets={initialMedia}
          brokenLinks={initialBrokenLinks}
          canWriteMedia={canWriteMedia}
          canWriteCourses={canWriteCourses}
          numeralStyle={numeralStyle}
          setFeedback={setFeedback}
          notifyResult={notifyResult}
        />
      )}
    </div>
  );
}
