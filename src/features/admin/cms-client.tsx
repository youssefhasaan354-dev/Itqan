"use client";

import { useState } from "react";
import {
  FaqTab,
  TestimonialsTab,
  type AdminFaqRow,
  type AdminTestimonialRow,
  type SimpleCourseOption,
} from "@/features/admin/cms/faq-testimonials-tabs";
import {
  LegalPagesTab,
  type LegalPageData,
} from "@/features/admin/cms/legal-pages-tab";
import {
  AboutPageTab,
  type AboutSectionEditorRow,
  type EditableAboutPageData,
} from "@/features/admin/cms/about-page-tab";
import {
  HomeSectionsTab,
  type EditableHomeSection,
} from "@/features/admin/cms/home-sections-tab";

interface CmsClientProps {
  initialFaqs: AdminFaqRow[];
  initialTestimonials: AdminTestimonialRow[];
  initialLegalPages: LegalPageData[];
  initialHomeSections: EditableHomeSection[];
  initialAboutPage: EditableAboutPageData;
  initialAboutSections?: AboutSectionEditorRow[];
  courses: SimpleCourseOption[];
}

export function CmsClient({
  initialFaqs,
  initialTestimonials,
  initialLegalPages,
  initialHomeSections,
  initialAboutPage,
  initialAboutSections = [],
  courses,
}: CmsClientProps) {
  const [tab, setTab] = useState<
    "faqs" | "testimonials" | "legal" | "home" | "about"
  >("faqs");
  const [showDeleted, setShowDeleted] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            المحتوى التعريفي والصفحات القانونية
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            إدارة الأسئلة الشائعة، واعتماد آراء الطلاب، وتحرير الصفحات القانونية
            مع حفظ سجل الإصدارات.
          </p>
        </div>

        {tab !== "legal" && tab !== "home" && tab !== "about" && (
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
          >
            {showDeleted ? "عرض العناصر النشطة" : "عرض سلة المحذوفات"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        <button
          type="button"
          onClick={() => {
            setTab("faqs");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "faqs"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          الأسئلة الشائعة
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("testimonials");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "testimonials"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          آراء الطلاب والاعتماد
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("legal");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "legal"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          الصفحات القانونية والإصدارات
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("home");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "home"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          أقسام الصفحة الرئيسية
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("about");
            setFeedback(null);
          }}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            tab === "about"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          }`}
        >
          صفحة عن المنصة
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === "faqs" && (
        <FaqTab
          initialFaqs={initialFaqs}
          showDeleted={showDeleted}
          onFeedback={setFeedback}
        />
      )}
      {tab === "testimonials" && (
        <TestimonialsTab
          initialItems={initialTestimonials}
          courses={courses}
          showDeleted={showDeleted}
          onFeedback={setFeedback}
        />
      )}
      {tab === "legal" && (
        <LegalPagesTab
          initialPages={initialLegalPages}
          onFeedback={setFeedback}
        />
      )}
      {tab === "home" && (
        <HomeSectionsTab
          initialSections={initialHomeSections}
          onFeedback={setFeedback}
        />
      )}
      {tab === "about" && (
        <AboutPageTab
          initialSections={initialAboutSections}
          initialData={initialAboutPage}
          onFeedback={setFeedback}
        />
      )}
    </div>
  );
}
