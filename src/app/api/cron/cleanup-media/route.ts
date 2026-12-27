import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { runDailyEmailReminders } from "@/lib/email/mailer";
import { runDailyBrokenLinksCheck } from "@/lib/links/broken-link-checker";
import {
  cleanupExpiredRecitationAudio,
  cleanupStaleMediaAssets,
  verifyCronAuthorization,
} from "@/lib/media/cleanup";

async function handleCleanup(request: NextRequest) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { ok: false, error: "Service unavailable: database env not configured" },
      { status: 503 }
    );
  }

  const { CRON_SECRET } = getServerEnv();
  const authHeader = request.headers.get("authorization");

  if (!verifyCronAuthorization(authHeader, CRON_SECRET)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized cron invocation" },
      { status: 401 }
    );
  }

  try {
    const [
      summary,
      recitationAudioPurge,
      dailyEmailReminders,
      brokenLinksCheck,
    ] = await Promise.all([
      cleanupStaleMediaAssets(),
      cleanupExpiredRecitationAudio(),
      runDailyEmailReminders(),
      runDailyBrokenLinksCheck(),
    ]);
    return NextResponse.json(
      {
        ok: true,
        ...summary,
        recitationAudioPurge,
        dailyEmailReminders,
        brokenLinksCheck,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to clean up stale media";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handleCleanup(request);
}

export async function POST(request: NextRequest) {
  return handleCleanup(request);
}
