import { afterEach, describe, expect, it } from "vitest";
import { isDatabaseEnvReady } from "@/config/public-env";
import {
  DEFAULT_SITE_CONFIG,
  isLiveSessionsEnabled,
  isOnlinePaymentsEnabled,
  isVisibilityEnabled,
} from "@/config/site";
import { mergeVisibilityRegistry } from "@/config/visibility";
import { normalizeYouTubeSource } from "@/lib/media/youtube";
import {
  buildCourseWhatsAppUrl,
  isValidWhatsAppNumberInput,
  normalizeWhatsAppNumber,
} from "@/lib/whatsapp";

describe("Launch Mode visibility registry", () => {
  it("keeps launch-mode defaults exact", () => {
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_home")).toBe(true);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_courses")).toBe(true);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_mushaf")).toBe(true);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_quran_sources")).toBe(
      true
    );
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_privacy_terms")).toBe(
      true
    );
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_auth")).toBe(true);
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_student_dashboard")
    ).toBe(true);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_certificates")).toBe(
      true
    );

    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_blog")).toBe(false);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_live_sessions")).toBe(
      false
    );
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "page_orders_checkout")
    ).toBe(false);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "home_faq")).toBe(false);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "home_testimonials")).toBe(
      false
    );
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "mushaf_riwaya_selectors")
    ).toBe(false);
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "module_recitation_submissions")
    ).toBe(false);
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "module_hifz_tracker")
    ).toBe(false);
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "module_teacher_area")
    ).toBe(false);
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "module_khatma_plans")
    ).toBe(false);
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "module_study_tools")).toBe(
      false
    );
    expect(
      isVisibilityEnabled(DEFAULT_SITE_CONFIG, "module_course_reviews")
    ).toBe(false);
    expect(isOnlinePaymentsEnabled(DEFAULT_SITE_CONFIG)).toBe(false);
    expect(isLiveSessionsEnabled(DEFAULT_SITE_CONFIG)).toBe(false);
  });

  it("enforces module coupling for live sessions and online checkout", () => {
    const partialLive = {
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: mergeVisibilityRegistry({
        page_live_sessions: true,
        live_sessions_enabled: false,
      }),
    };
    expect(isVisibilityEnabled(partialLive, "page_live_sessions")).toBe(false);

    const partialOrders = {
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: mergeVisibilityRegistry({
        page_orders_checkout: true,
        online_payments_enabled: false,
      }),
    };
    expect(isVisibilityEnabled(partialOrders, "page_orders_checkout")).toBe(
      false
    );

    const enabledLive = {
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: mergeVisibilityRegistry({
        page_live_sessions: true,
        live_sessions_enabled: true,
      }),
    };
    expect(isVisibilityEnabled(enabledLive, "page_live_sessions")).toBe(true);
  });
});

describe("YouTube URL and ID normalizer", () => {
  it("normalizes YouTube URLs and raw IDs to privacy-enhanced embed and watch URLs", () => {
    const fromWatch = normalizeYouTubeSource(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s"
    );
    expect(fromWatch.ok).toBe(true);
    if (fromWatch.ok) {
      expect(fromWatch.data.videoId).toBe("dQw4w9WgXcQ");
      expect(fromWatch.data.canonicalWatchUrl).toBe(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
      );
      expect(fromWatch.data.embedUrl).toBe(
        "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&enablejsapi=1"
      );
    }

    const fromShort = normalizeYouTubeSource("https://youtu.be/M7lc1UVf-VE");
    expect(fromShort.ok).toBe(true);
    if (fromShort.ok) {
      expect(fromShort.data.videoId).toBe("M7lc1UVf-VE");
    }

    const fromBareId = normalizeYouTubeSource("aqz-KE-bpKQ");
    expect(fromBareId.ok).toBe(true);
    if (fromBareId.ok) {
      expect(fromBareId.data.canonicalWatchUrl).toBe(
        "https://www.youtube.com/watch?v=aqz-KE-bpKQ"
      );
    }
  });

  it("rejects non-YouTube domains, http links, scripts, and malformed IDs", () => {
    expect(
      normalizeYouTubeSource("https://evil.com/watch?v=dQw4w9WgXcQ").ok
    ).toBe(false);
    expect(normalizeYouTubeSource("https://vimeo.com/12345678").ok).toBe(false);
    expect(
      normalizeYouTubeSource("http://youtube.com/watch?v=dQw4w9WgXcQ").ok
    ).toBe(false);
    expect(normalizeYouTubeSource("javascript:alert(1)").ok).toBe(false);
    expect(normalizeYouTubeSource("too-short").ok).toBe(false);
  });
});

describe("WhatsApp subscription URL builder", () => {
  it("normalizes numbers and builds a clean wa.me URL without PII", () => {
    expect(normalizeWhatsAppNumber("+20 101 234 5678")).toBe("201012345678");
    expect(normalizeWhatsAppNumber("")).toBe("");
    expect(isValidWhatsAppNumberInput("00201012345678")).toBe(true);
    expect(isValidWhatsAppNumberInput("abc")).toBe(false);

    const hidden = buildCourseWhatsAppUrl({
      whatsappNumber: "",
      courseTitle: "دورة التجويد",
      courseUrl: "https://athar.example/courses/tajweed",
    });
    expect(hidden).toBeNull();

    const link = buildCourseWhatsAppUrl({
      whatsappNumber: "+20 101 234 5678",
      courseTitle: "دورة التجويد المصور",
      courseUrl: "https://athar.example/courses/tajweed",
    });
    expect(link).not.toBeNull();
    expect(link).toMatch(/^https:\/\/wa\.me\/201012345678\?text=/);
    const decodedText = new URL(link!).searchParams.get("text") ?? "";
    expect(decodedText).toContain("دورة التجويد المصور");
    expect(decodedText).toContain("https://athar.example/courses/tajweed");
    expect(link).not.toContain("@");
  });
});

describe("Missing env fails closed", () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
  });

  it("reports not ready when any required Supabase env var is absent", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(isDatabaseEnvReady()).toBe(false);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(isDatabaseEnvReady()).toBe(false);
  });
});
