import nodemailer from "nodemailer";
import { getServerEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import {
  getSmtpConfigState,
  type SmtpConfigState,
} from "@/lib/email/smtp-config";
import {
  renderPlatformEmailTemplate,
  type PlatformEmailTemplateKey,
} from "@/lib/email/templates";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export { getSmtpConfigState, type SmtpConfigState };

export type EmailSendResultStatus = "sent" | "skipped" | "failed";

export async function dispatchPlatformEmail(params: {
  userId?: string | null;
  toEmail: string;
  templateKey: PlatformEmailTemplateKey;
  templateVars: {
    studentNameAr?: string;
    courseTitleAr?: string;
    reasonAr?: string;
    assignmentSummaryAr?: string;
    gradeLabelAr?: string;
    nextReviewDate?: string;
    sessionTitleAr?: string;
    sessionStartsAtLabel?: string;
    dueCount?: number;
  };
  skipPreferenceCheck?: boolean;
}): Promise<{ status: EmailSendResultStatus; reason?: string }> {
  if (!isDatabaseEnvReady()) {
    return { status: "skipped", reason: "database_not_configured" };
  }

  const cleanEmail = params.toEmail.trim();
  if (!cleanEmail) {
    return { status: "skipped", reason: "missing_recipient" };
  }

  const admin = createSupabaseAdminClient();
  const [env, siteConfig] = [getServerEnv(), await getSiteConfig()];
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

  let unsubscribeToken: string | null = null;
  let optedInReminders = true;

  if (params.userId) {
    const { data: prof } = await admin
      .from("profiles")
      .select("email_opt_in_reminders, email_unsubscribe_token")
      .eq("id", params.userId)
      .maybeSingle();

    if (prof) {
      optedInReminders = prof.email_opt_in_reminders ?? true;
      unsubscribeToken = prof.email_unsubscribe_token ?? null;
    }
  }

  const unsubscribeUrl = unsubscribeToken
    ? `${appUrl}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
    : null;

  const rendered = renderPlatformEmailTemplate(params.templateKey, {
    platformNameAr: siteConfig.platformNameAr,
    appUrl,
    ...params.templateVars,
    unsubscribeUrl,
  });

  const recordLog = async (
    status: EmailSendResultStatus,
    errorMessage?: string
  ) => {
    try {
      await admin.from("email_logs").insert({
        user_id: params.userId ?? null,
        recipient_email: cleanEmail,
        template_key: params.templateKey,
        subject_ar: rendered.subjectAr,
        status,
        error_message: errorMessage ?? null,
        metadata: {
          isEssential: rendered.isEssential,
        },
      });
    } catch (logErr) {
      console.error("[email] failed writing email_logs:", logErr);
    }
  };

  if (
    !rendered.isEssential &&
    !params.skipPreferenceCheck &&
    !optedInReminders
  ) {
    await recordLog("skipped", "user_unsubscribed_reminders");
    return { status: "skipped", reason: "user_unsubscribed_reminders" };
  }

  const smtp = getSmtpConfigState();
  if (
    !smtp.configured ||
    !smtp.host ||
    !smtp.user ||
    !env.SMTP_PASS ||
    !smtp.from
  ) {
    await recordLog("skipped", "smtp_not_configured");
    return { status: "skipped", reason: "smtp_not_configured" };
  }

  try {
    const transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: {
        user: smtp.user,
        pass: env.SMTP_PASS,
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    await transport.sendMail({
      from: smtp.from,
      to: cleanEmail,
      subject: rendered.subjectAr,
      text: rendered.text,
      html: rendered.html,
      headers:
        !rendered.isEssential && unsubscribeUrl
          ? {
              "List-Unsubscribe": `<${unsubscribeUrl}>`,
            }
          : undefined,
    });

    await recordLog("sent");
    return { status: "sent" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "SMTP send failure";
    console.error("[email] SMTP dispatch failed safely:", message);
    await recordLog("failed", message);
    return { status: "failed", reason: message };
  }
}

/**
 * Convenience helper resolving user email & name safely via Auth Admin without ever throwing.
 */
export async function notifyUserByEmailSafe(params: {
  userId: string;
  templateKey: PlatformEmailTemplateKey;
  templateVars?: Omit<
    Parameters<typeof dispatchPlatformEmail>[0]["templateVars"],
    "studentNameAr"
  > & { studentNameAr?: string };
}): Promise<void> {
  try {
    if (!isDatabaseEnvReady()) return;
    const admin = createSupabaseAdminClient();
    const [{ data: userRes }, { data: prof }] = await Promise.all([
      admin.auth.admin.getUserById(params.userId),
      admin
        .from("profiles")
        .select("full_name, is_suspended, deleted_at")
        .eq("id", params.userId)
        .maybeSingle(),
    ]);

    const email = userRes.user?.email;
    if (!email || prof?.is_suspended || prof?.deleted_at) return;

    await dispatchPlatformEmail({
      userId: params.userId,
      toEmail: email,
      templateKey: params.templateKey,
      templateVars: {
        studentNameAr: prof?.full_name ?? undefined,
        ...(params.templateVars ?? {}),
      },
    });
  } catch (err) {
    console.error("[email] notifyUserByEmailSafe suppressed error:", err);
  }
}

/**
 * Daily scheduled reminder runner (called inside Vercel daily cron safely):
 * 1) Spaced Hifz review reminders due today (`next_review_date <= today`).
 * 2) Upcoming live session reminders within next 24h (only when live_sessions_enabled).
 */
export async function runDailyEmailReminders(): Promise<{
  reviewRemindersProcessed: number;
  sessionRemindersProcessed: number;
}> {
  if (!isDatabaseEnvReady()) {
    return { reviewRemindersProcessed: 0, sessionRemindersProcessed: 0 };
  }

  const admin = createSupabaseAdminClient();
  const siteConfig = await getSiteConfig();
  const todayStr = new Date().toISOString().slice(0, 10);

  let reviewCount = 0;
  let sessionCount = 0;

  if (isVisibilityEnabled(siteConfig, "module_hifz_tracker")) {
    const { data: dueAssignments } = await admin
      .from("hifz_assignments")
      .select("student_id")
      .lte("next_review_date", todayStr)
      .in("status", ["assigned", "submitted", "needs_revision"])
      .is("deleted_at", null)
      .limit(200);

    const byStudent = new Map<string, number>();
    for (const row of dueAssignments ?? []) {
      byStudent.set(row.student_id, (byStudent.get(row.student_id) ?? 0) + 1);
    }

    for (const [studentId, dueCount] of byStudent.entries()) {
      await notifyUserByEmailSafe({
        userId: studentId,
        templateKey: "daily_review_reminder",
        templateVars: { dueCount },
      });
      reviewCount++;
    }
  }

  if (isVisibilityEnabled(siteConfig, "live_sessions_enabled")) {
    const nowIso = new Date().toISOString();
    const tomorrowIso = new Date(Date.now() + 86_400_000).toISOString();

    const { data: sessions } = await admin
      .from("live_sessions")
      .select("id, title_ar, starts_at")
      .eq("status", "scheduled")
      .gte("starts_at", nowIso)
      .lte("starts_at", tomorrowIso)
      .is("deleted_at", null)
      .limit(30);

    for (const sess of sessions ?? []) {
      const { data: bookings } = await admin
        .from("bookings")
        .select("user_id")
        .eq("session_id", sess.id)
        .eq("status", "confirmed")
        .limit(100);

      for (const bk of bookings ?? []) {
        await notifyUserByEmailSafe({
          userId: bk.user_id,
          templateKey: "session_reminder",
          templateVars: {
            sessionTitleAr: sess.title_ar,
            sessionStartsAtLabel: new Date(sess.starts_at).toLocaleString(
              "ar-EG",
              {
                dateStyle: "medium",
                timeStyle: "short",
              }
            ),
          },
        });
        sessionCount++;
      }
    }
  }

  return {
    reviewRemindersProcessed: reviewCount,
    sessionRemindersProcessed: sessionCount,
  };
}
