import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import {
  HifzClient,
  type HifzAssignmentItem,
  type HifzJuzProgress,
  type HifzSubmissionItem,
  type HifzSurahMeta,
  type HifzTimestampNote,
} from "@/features/hifz/hifz-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import { evaluateRecitationRecordingEligibility } from "@/lib/hifz/child-safety";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "الحفظ والمراجعة والتلاوات",
};

export const dynamic = "force-dynamic";

function parseNotesArray(raw: unknown): HifzTimestampNote[] {
  if (!Array.isArray(raw)) return [];
  const out: HifzTimestampNote[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== "string" || typeof obj.text !== "string") continue;
    out.push({
      id: obj.id,
      type: obj.type === "voice" ? "voice" : "text",
      timestampSec: typeof obj.timestampSec === "number" ? obj.timestampSec : 0,
      ayahNumber: typeof obj.ayahNumber === "number" ? obj.ayahNumber : null,
      text: obj.text,
      voiceMediaId:
        typeof obj.voiceMediaId === "string" ? obj.voiceMediaId : null,
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }
  return out;
}

export default async function StudentHifzPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "module_hifz_tracker")) {
    notFound();
  }

  if (!ctx) {
    redirect("/login?redirect=/hifz");
  }

  const studentId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const [
    profileRes,
    consentRes,
    assignmentsRes,
    submissionsRes,
    surahsRes,
    ayahJuzRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("birth_year, full_name")
      .eq("id", studentId)
      .maybeSingle(),
    admin
      .from("guardian_consents")
      .select(
        "id, guardian_name, guardian_relation, consent_text_version, retention_days_reviewed_snapshot, retention_days_unreviewed_snapshot, status, admin_notes, recorded_at, approved_at, withdrawn_at"
      )
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("hifz_assignments")
      .select(
        "id, teacher_id, assignment_type, from_surah, from_ayah, to_surah, to_ayah, due_date, next_review_date, status, teacher_notes, consecutive_excellent, created_at"
      )
      .eq("student_id", studentId)
      .is("deleted_at", null)
      .order("next_review_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    admin
      .from("recitation_submissions")
      .select(
        "id, assignment_id, teacher_id, surah_number, from_ayah, to_ayah, audio_media_id, audio_deleted_at, duration_seconds, size_bytes, mime_type, student_notes, teacher_feedback, teacher_feedback_notes, grade, rating, status, reviewed_at, created_at"
      )
      .eq("student_id", studentId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(60),
    admin
      .from("surahs")
      .select("number, name_ar, ayah_count")
      .order("number", { ascending: true }),
    admin
      .from("ayahs")
      .select("surah_number, juz")
      .order("surah_number", { ascending: true }),
  ]);

  const teacherIds = Array.from(
    new Set([
      ...(assignmentsRes.data ?? []).map((a) => a.teacher_id),
      ...(submissionsRes.data ?? []).map((s) => s.teacher_id),
    ])
  );
  const { data: teachersData } =
    teacherIds.length > 0
      ? await admin
          .from("profiles")
          .select("id, full_name")
          .in("id", teacherIds)
      : { data: [] };

  const teacherMap = new Map(
    (teachersData ?? []).map((t) => [t.id, t.full_name])
  );
  const surahsList = surahsRes.data ?? [];
  const surahNameMap = new Map(surahsList.map((s) => [s.number, s.name_ar]));

  // Derive accurate Surah -> Juz sets strictly from DB ayahs table
  const surahJuzMap = new Map<number, Set<number>>();
  for (const row of ayahJuzRes.data ?? []) {
    if (typeof row.juz !== "number") continue;
    const set = surahJuzMap.get(row.surah_number) ?? new Set<number>();
    set.add(row.juz);
    surahJuzMap.set(row.surah_number, set);
  }

  const assignments: HifzAssignmentItem[] = (assignmentsRes.data ?? []).map(
    (a) => ({
      id: a.id,
      teacherName: teacherMap.get(a.teacher_id) ?? "المعلم",
      assignmentType: a.assignment_type,
      fromSurah: a.from_surah,
      fromSurahNameAr: surahNameMap.get(a.from_surah) ?? `سورة ${a.from_surah}`,
      fromAyah: a.from_ayah,
      toSurah: a.to_surah,
      toSurahNameAr: surahNameMap.get(a.to_surah) ?? `سورة ${a.to_surah}`,
      toAyah: a.to_ayah,
      dueDate: a.due_date,
      nextReviewDate: a.next_review_date,
      status: a.status,
      teacherNotes: a.teacher_notes ?? "",
      consecutiveExcellent: a.consecutive_excellent ?? 0,
      createdAt: a.created_at,
    })
  );

  const submissions: HifzSubmissionItem[] = (submissionsRes.data ?? []).map(
    (s) => ({
      id: s.id,
      assignmentId: s.assignment_id,
      teacherName: teacherMap.get(s.teacher_id) ?? "المعلم",
      surahNumber: s.surah_number,
      surahNameAr: surahNameMap.get(s.surah_number) ?? `سورة ${s.surah_number}`,
      fromAyah: s.from_ayah,
      toAyah: s.to_ayah,
      hasAudio: Boolean(s.audio_media_id) && !s.audio_deleted_at,
      audioDeletedAt: s.audio_deleted_at,
      durationSeconds: s.duration_seconds ?? 0,
      sizeBytes: s.size_bytes ?? 0,
      mimeType: s.mime_type ?? null,
      studentNotes: s.student_notes ?? "",
      teacherFeedback: s.teacher_feedback ?? "",
      teacherNotes: parseNotesArray(s.teacher_feedback_notes),
      grade: (s.grade as HifzSubmissionItem["grade"]) ?? null,
      status: s.status,
      reviewedAt: s.reviewed_at,
      createdAt: s.created_at,
    })
  );

  // Build verified Surah & 30-Juz progress summary
  const approvedSurahs = new Set<number>();
  const activeSurahs = new Set<number>();
  for (const a of assignments) {
    const start = Math.min(a.fromSurah, a.toSurah);
    const end = Math.max(a.fromSurah, a.toSurah);
    for (let s = start; s <= end; s++) {
      if (a.status === "approved") approvedSurahs.add(s);
      else activeSurahs.add(s);
    }
  }

  const surahs: HifzSurahMeta[] = surahsList.map((s) => ({
    number: s.number,
    nameAr: s.name_ar,
    ayahCount: s.ayah_count,
    state: approvedSurahs.has(s.number)
      ? "approved"
      : activeSurahs.has(s.number)
        ? "in_progress"
        : "unstarted",
  }));

  const juzProgress: HifzJuzProgress[] = Array.from(
    { length: 30 },
    (_, i) => i + 1
  ).map((juz) => {
    const surahsInJuz = surahs.filter((s) =>
      surahJuzMap.get(s.number)?.has(juz)
    );
    const approvedCount = surahsInJuz.filter(
      (s) => s.state === "approved"
    ).length;
    const inProgressCount = surahsInJuz.filter(
      (s) => s.state === "in_progress"
    ).length;
    return {
      juz,
      totalSurahs: surahsInJuz.length,
      approvedSurahs: approvedCount,
      inProgressSurahs: inProgressCount,
    };
  });

  const latestConsent = consentRes.data
    ? {
        id: consentRes.data.id,
        guardianName: consentRes.data.guardian_name,
        guardianRelation: consentRes.data.guardian_relation,
        consentTextVersion: consentRes.data.consent_text_version,
        status: consentRes.data.status as
          "pending" | "approved" | "rejected" | "withdrawn" | "superseded",
        adminNotes: consentRes.data.admin_notes ?? "",
        recordedAt: consentRes.data.recorded_at,
        approvedAt: consentRes.data.approved_at,
        withdrawnAt: consentRes.data.withdrawn_at,
      }
    : null;

  const eligibility = evaluateRecitationRecordingEligibility({
    legalApproved: siteConfig.recitationRecordingLegalApproved,
    birthYear: profileRes.data?.birth_year ?? null,
    consentStatus: latestConsent?.status ?? null,
    configuredRetentionReviewed: siteConfig.recitationRetentionDaysReviewed,
    configuredRetentionUnreviewed: siteConfig.recitationRetentionDaysUnreviewed,
    consentRetentionReviewedSnapshot:
      consentRes.data?.retention_days_reviewed_snapshot ?? null,
    consentRetentionUnreviewedSnapshot:
      consentRes.data?.retention_days_unreviewed_snapshot ?? null,
    consentVersion: consentRes.data?.consent_text_version ?? null,
  });

  return (
    <HifzClient
      studentName={profileRes.data?.full_name ?? ctx.effectiveUser.fullName}
      birthYear={profileRes.data?.birth_year ?? null}
      latestConsent={latestConsent}
      eligibility={eligibility}
      recordingModuleEnabled={isVisibilityEnabled(
        siteConfig,
        "module_recitation_submissions"
      )}
      retentionDaysReviewed={siteConfig.recitationRetentionDaysReviewed}
      retentionDaysUnreviewed={siteConfig.recitationRetentionDaysUnreviewed}
      assignments={assignments}
      submissions={submissions}
      surahs={surahs}
      juzProgress={juzProgress}
      numeralStyle={siteConfig.numeralStyle}
    />
  );
}
