export const MEETING_PROVIDER_IDS = [
  "external_link",
  "zoom",
  "google_meet",
  "jitsi",
] as const;

export type MeetingProviderId = (typeof MEETING_PROVIDER_IDS)[number];

export const MEETING_JOIN_EARLY_MINUTES = 15;

export interface MeetingSessionProvisionInput {
  titleAr: string;
  startsAt: string;
  endsAt: string;
  manualUrl: string;
}

export interface MeetingSessionProvisionResult {
  provider: MeetingProviderId;
  meetingUrl: string;
}

export interface MeetingJoinPolicyContext {
  sessionId: string;
  startsAt: string | Date;
  endsAt: string | Date;
  status: "scheduled" | "live" | "completed" | "cancelled";
  teacherId: string;
  courseId: string | null;
  actorUserId: string | null;
  isSuspended?: boolean;
  hasSessionsWritePermission: boolean;
  hasConfirmedBooking: boolean;
  isEnrolledInCourse: boolean;
  now?: Date;
}

export interface MeetingProvider {
  readonly id: MeetingProviderId;
  readonly labelAr: string;
  readonly labelEn: string;
  validateJoinUrl(
    rawUrl: string
  ): { ok: true; url: string } | { ok: false; error: string };
  provisionMeeting(
    input: MeetingSessionProvisionInput
  ): Promise<
    | { ok: true; data: MeetingSessionProvisionResult }
    | { ok: false; error: string }
  >;
}

const PRIVATE_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/i;

function validateHttpsMeetingUrl(
  rawUrl: string,
  allowedHostSuffixes?: string[]
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "رابط الحلقة المباشرة مطلوب." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "صيغة رابط الحلقة غير صالحة." };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "يجب أن يبدأ رابط الحلقة بـ https:// لأسباب أمنية.",
    };
  }

  if (PRIVATE_HOST_RE.test(parsed.hostname)) {
    return { ok: false, error: "لا يُسمح باستخدام روابط محلية أو داخلية." };
  }

  if (allowedHostSuffixes && allowedHostSuffixes.length > 0) {
    const host = parsed.hostname.toLowerCase();
    const matches = allowedHostSuffixes.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
    if (!matches) {
      return {
        ok: false,
        error: "نطاق الرابط لا يطابق مزوّد البث المحدد.",
      };
    }
  }

  return { ok: true, url: parsed.toString() };
}

class ConfiguredLinkMeetingProvider implements MeetingProvider {
  readonly id: MeetingProviderId;
  readonly labelAr: string;
  readonly labelEn: string;
  private readonly allowedSuffixes?: string[];

  constructor(
    id: MeetingProviderId,
    labelAr: string,
    labelEn: string,
    allowedSuffixes?: string[]
  ) {
    this.id = id;
    this.labelAr = labelAr;
    this.labelEn = labelEn;
    this.allowedSuffixes = allowedSuffixes;
  }

  validateJoinUrl(rawUrl: string) {
    return validateHttpsMeetingUrl(rawUrl, this.allowedSuffixes);
  }

  async provisionMeeting(input: MeetingSessionProvisionInput) {
    const validated = this.validateJoinUrl(input.manualUrl);
    if (!validated.ok) return validated;
    return {
      ok: true as const,
      data: {
        provider: this.id,
        meetingUrl: validated.url,
      },
    };
  }
}

const PROVIDERS: Record<MeetingProviderId, MeetingProvider> = {
  external_link: new ConfiguredLinkMeetingProvider(
    "external_link",
    "رابط اجتماع خارجي آمن",
    "External HTTPS Link"
  ),
  zoom: new ConfiguredLinkMeetingProvider("zoom", "زوم (Zoom)", "Zoom", [
    "zoom.us",
  ]),
  google_meet: new ConfiguredLinkMeetingProvider(
    "google_meet",
    "جوجل ميت (Google Meet)",
    "Google Meet",
    ["meet.google.com"]
  ),
  jitsi: new ConfiguredLinkMeetingProvider(
    "jitsi",
    "جيتسي (Jitsi Meet)",
    "Jitsi Meet",
    ["meet.jit.si", "8x8.vc"]
  ),
};

export function getMeetingProvider(id: string): MeetingProvider {
  if (id in PROVIDERS) {
    return PROVIDERS[id as MeetingProviderId];
  }
  return PROVIDERS.external_link;
}

export function listMeetingProviders(): MeetingProvider[] {
  return Object.values(PROVIDERS);
}

/**
 * Mirrors PostgreSQL `public.get_session_meeting_link(uuid)` in application server code.
 * Enforces that meeting URLs are NEVER disclosed except to:
 * - the owning teacher or an admin with `sessions.write`
 * - confirmed booked participants OR course-enrolled students ONLY during [starts_at - 15m, ends_at]
 */
export function canReadSessionMeetingLink(
  ctx: MeetingJoinPolicyContext
): boolean {
  if (!ctx.actorUserId || ctx.isSuspended) {
    return false;
  }

  if (ctx.actorUserId === ctx.teacherId || ctx.hasSessionsWritePermission) {
    return true;
  }

  if (ctx.status !== "scheduled" && ctx.status !== "live") {
    return false;
  }

  const nowMs = (ctx.now ?? new Date()).getTime();
  const startsMs = new Date(ctx.startsAt).getTime();
  const endsMs = new Date(ctx.endsAt).getTime();
  if (!Number.isFinite(startsMs) || !Number.isFinite(endsMs)) {
    return false;
  }

  const joinWindowStartMs = startsMs - MEETING_JOIN_EARLY_MINUTES * 60_000;
  if (nowMs < joinWindowStartMs || nowMs > endsMs) {
    return false;
  }

  return (
    ctx.hasConfirmedBooking || (ctx.courseId !== null && ctx.isEnrolledInCourse)
  );
}
