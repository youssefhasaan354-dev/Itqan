import "server-only";

import { writeAuditLog } from "@/lib/audit";
import {
  isSafeExternalCheckUrl,
  normalizeExternalLink,
} from "@/lib/links/external-links";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

interface LinkCandidate {
  sourceTable: string;
  sourceId: string;
  sourceTitleAr: string;
  fieldName: string;
  url: string;
}

const REQUEST_TIMEOUT_MS = 6000;
const MAX_LINKS_PER_RUN = 120;

async function probeUrl(url: string): Promise<{
  ok: boolean;
  httpStatus: number | null;
  provider: string | null;
  errorMessage: string | null;
}> {
  const normalized = normalizeExternalLink(url);
  if (!normalized.ok) {
    return {
      ok: false,
      httpStatus: null,
      provider: null,
      errorMessage: normalized.error,
    };
  }

  if (!isSafeExternalCheckUrl(normalized.data.url)) {
    return {
      ok: false,
      httpStatus: null,
      provider: normalized.data.provider,
      errorMessage: "الرابط خارج قائمة النطاقات المسموحة.",
    };
  }

  const runFetch = async (method: "HEAD" | "GET") => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetch(normalized.data.url, {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "AtharAlQuran-LinkCheck/1.0 (+https://itqan-eg.vercel.app)",
        },
        cache: "no-store",
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let res = await runFetch("HEAD");
    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await runFetch("GET");
    }

    // 2xx or 3xx redirects are treated as reachable for external platforms (e.g. Zoom/Meet/Drive)
    const ok = res.status >= 200 && res.status < 400;
    return {
      ok,
      httpStatus: res.status,
      provider: normalized.data.provider,
      errorMessage: ok ? null : `استجاب الخادم برمز ${res.status}`,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === "AbortError"
        ? "انتهت مهلة الاتصال (6 ثوانٍ)"
        : err instanceof Error
          ? err.message
          : "فشل الاتصال بالرابط";
    return {
      ok: false,
      httpStatus: null,
      provider: normalized.data.provider,
      errorMessage: msg.slice(0, 240),
    };
  }
}

/**
 * Daily bounded check across lessons, lesson_resources, and live_sessions
 * external links. Only probes allowlisted HTTPS hosts (SSRF-safe).
 */
export async function runDailyBrokenLinksCheck(options?: {
  actorId?: string | null;
}): Promise<{
  checkedCount: number;
  brokenCount: number;
  checkedAt: string;
}> {
  const admin = createSupabaseAdminClient();
  const checkedAt = new Date().toISOString();

  const [lessonsRes, resourcesRes, sessionsRes] = await Promise.all([
    admin
      .from("lessons")
      .select("id, title_ar, external_video_url, external_audio_url")
      .is("deleted_at", null)
      .or("external_video_url.not.is.null,external_audio_url.not.is.null")
      .limit(MAX_LINKS_PER_RUN),
    admin
      .from("lesson_resources")
      .select("id, title_ar, external_url")
      .is("deleted_at", null)
      .not("external_url", "is", null)
      .limit(MAX_LINKS_PER_RUN),
    admin
      .from("live_sessions")
      .select("id, title_ar, recording_url")
      .is("deleted_at", null)
      .not("recording_url", "is", null)
      .limit(40),
  ]);

  const candidates: LinkCandidate[] = [];

  for (const l of lessonsRes.data ?? []) {
    if (l.external_video_url?.trim()) {
      candidates.push({
        sourceTable: "lessons",
        sourceId: l.id,
        sourceTitleAr: l.title_ar,
        fieldName: "external_video_url",
        url: l.external_video_url.trim(),
      });
    }
    if (l.external_audio_url?.trim()) {
      candidates.push({
        sourceTable: "lessons",
        sourceId: l.id,
        sourceTitleAr: l.title_ar,
        fieldName: "external_audio_url",
        url: l.external_audio_url.trim(),
      });
    }
  }

  for (const r of resourcesRes.data ?? []) {
    if (r.external_url?.trim()) {
      candidates.push({
        sourceTable: "lesson_resources",
        sourceId: r.id,
        sourceTitleAr: r.title_ar,
        fieldName: "external_url",
        url: r.external_url.trim(),
      });
    }
  }

  for (const s of sessionsRes.data ?? []) {
    if (s.recording_url?.trim()) {
      candidates.push({
        sourceTable: "live_sessions",
        sourceId: s.id,
        sourceTitleAr: s.title_ar,
        fieldName: "recording_url",
        url: s.recording_url.trim(),
      });
    }
  }

  const bounded = candidates.slice(0, MAX_LINKS_PER_RUN);
  let brokenCount = 0;

  if (bounded.length > 0) {
    const results = [];
    for (const item of bounded) {
      const probe = await probeUrl(item.url);
      if (!probe.ok) brokenCount++;
      results.push({
        source_table: item.sourceTable,
        source_id: item.sourceId,
        source_title_ar: item.sourceTitleAr.slice(0, 180),
        field_name: item.fieldName,
        url: item.url.slice(0, 1000),
        provider: probe.provider,
        http_status: probe.httpStatus,
        ok: probe.ok,
        error_message: probe.errorMessage,
        checked_at: checkedAt,
      });
    }

    await admin.from("broken_link_checks").insert(results);

    // Keep table bounded by pruning records older than 60 days
    const pruneBefore = new Date(
      Date.now() - 60 * 24 * 60 * 60 * 1000
    ).toISOString();
    await admin
      .from("broken_link_checks")
      .delete()
      .lt("checked_at", pruneBefore);
  }

  await writeAuditLog({
    actorId: options?.actorId ?? null,
    impersonatorId: null,
    action: options?.actorId
      ? "manual_broken_links_check"
      : "cron_broken_links_check",
    entityType: "broken_link_checks",
    entityId: null,
    afterData: {
      checked_count: bounded.length,
      broken_count: brokenCount,
      checked_at: checkedAt,
    },
  });

  return {
    checkedCount: bounded.length,
    brokenCount,
    checkedAt,
  };
}
