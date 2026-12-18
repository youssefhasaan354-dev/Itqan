import { beforeEach, describe, expect, it, vi } from "vitest";
import { homeSectionFormSchema } from "@/features/admin/cms-schemas";
import { trackFormSchema } from "@/features/admin/content-schemas";
import {
  buildSafeReciterAudioUrl,
  isAllowedAudioHost,
} from "@/lib/quran/audio-security";

const mockConsumeRateLimit = vi.fn();
const mockCreateSupabaseServerClient = vi.fn();
const mockGetMushafCatalogData = vi.fn();
const mockGetMushafSearchIndex = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/config/public-env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/public-env")>();
  return { ...actual, isDatabaseEnvReady: () => true };
});
vi.mock("@/lib/supabase/site-settings", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/supabase/site-settings")>();
  const { DEFAULT_SITE_CONFIG } = await import("@/config/site");
  return {
    ...actual,
    getSiteConfig: async () => DEFAULT_SITE_CONFIG,
  };
});

vi.mock("@/lib/auth/session", () => ({
  getAuthSessionContext: async () => null,
}));

vi.mock("@/lib/security/rate-limit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: (...args: unknown[]) =>
    mockCreateSupabaseServerClient(...args),
}));

vi.mock("@/lib/quran/mushaf", () => ({
  getMushafCatalogData: (...args: unknown[]) =>
    mockGetMushafCatalogData(...args),
  getMushafSearchIndex: (...args: unknown[]) =>
    mockGetMushafSearchIndex(...args),
}));

const VALID_RECITER_UUID = "11111111-1111-4111-8111-111111111111";

describe("Phase 3c-1 Audio Host Allowlist & Param Validation", () => {
  it("accepts strictly allowlisted HTTPS audio hosts and valid surah/ayah coords", () => {
    expect(isAllowedAudioHost("verses.quran.com")).toBe(true);
    expect(isAllowedAudioHost("EVERYAYAH.COM")).toBe(true);
    expect(isAllowedAudioHost("evil.example.com")).toBe(false);

    const url = buildSafeReciterAudioUrl({
      audioBaseUrl: "https://everyayah.com/data/Alafasy_128kbps/",
      surahNumber: 2,
      ayahNumber: 255,
    });
    expect(url).toBe("https://everyayah.com/data/Alafasy_128kbps/002255.mp3");
  });

  it("rejects arbitrary, HTTP, SSRF, userinfo, port, traversal, and out-of-range inputs", () => {
    const badBases = [
      "https://evil.example.com/audio",
      "http://everyayah.com/data/Alafasy_128kbps",
      "https://127.0.0.1/audio",
      "http://169.254.169.254/latest/meta-data",
      "https://everyayah.com:8443/data/Alafasy_128kbps",
      "https://user@everyayah.com/data/Alafasy_128kbps",
      "https://everyayah.com/data/../secret",
      "not-a-url",
    ];
    for (const audioBaseUrl of badBases) {
      expect(
        buildSafeReciterAudioUrl({
          audioBaseUrl,
          surahNumber: 1,
          ayahNumber: 1,
        })
      ).toBeNull();
    }

    expect(
      buildSafeReciterAudioUrl({
        audioBaseUrl: "https://everyayah.com/data/Alafasy_128kbps",
        surahNumber: 0,
        ayahNumber: 1,
      })
    ).toBeNull();
    expect(
      buildSafeReciterAudioUrl({
        audioBaseUrl: "https://everyayah.com/data/Alafasy_128kbps",
        surahNumber: 115,
        ayahNumber: 1,
      })
    ).toBeNull();
    expect(
      buildSafeReciterAudioUrl({
        audioBaseUrl: "https://everyayah.com/data/Alafasy_128kbps",
        surahNumber: 2,
        ayahNumber: 287,
      })
    ).toBeNull();
  });
});

describe("Phase 3c-1 /api/mushaf/audio & /api/mushaf/search hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, remaining: 50 });
  });

  it("returns 429 on /api/mushaf/audio when rate limit is exceeded", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
    });
    const { GET } = await import("@/app/api/mushaf/audio/route");
    const res = await GET(
      new Request(
        `http://localhost/api/mushaf/audio?reciterId=${VALID_RECITER_UUID}&ayahIds=1`
      )
    );
    expect(res.status).toBe(429);
  });

  it("returns 400 for malformed reciterId, invalid ayahIds, or >60 ayahs", async () => {
    const { GET } = await import("@/app/api/mushaf/audio/route");

    const badUuid = await GET(
      new Request(
        "http://localhost/api/mushaf/audio?reciterId=not-uuid&ayahIds=1"
      )
    );
    expect(badUuid.status).toBe(400);

    const badList = await GET(
      new Request(
        `http://localhost/api/mushaf/audio?reciterId=${VALID_RECITER_UUID}&ayahIds=1;drop`
      )
    );
    expect(badList.status).toBe(400);

    const tooLargeId = await GET(
      new Request(
        `http://localhost/api/mushaf/audio?reciterId=${VALID_RECITER_UUID}&ayahIds=6237`
      )
    );
    expect(tooLargeId.status).toBe(400);

    const sixtyOne = Array.from({ length: 61 }, (_, i) => String(i + 1)).join(
      ","
    );
    const tooMany = await GET(
      new Request(
        `http://localhost/api/mushaf/audio?reciterId=${VALID_RECITER_UUID}&ayahIds=${sixtyOne}`
      )
    );
    expect(tooMany.status).toBe(400);
  });

  it("rejects unallowlisted reciter audio_base_url stored in DB with HTTP 400", async () => {
    const fakeClient = {
      from: (table: string) => {
        if (table === "reciters") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: VALID_RECITER_UUID,
                      audio_base_url: "https://untrusted-cdn.example/mp3",
                      supports_word_sync: false,
                    },
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "ayahs") {
          return {
            select: () => ({
              in: () => ({
                order: async () => ({
                  data: [{ id: 1, surah_number: 1, ayah_number: 1 }],
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              in: () => ({
                order: async () => ({ data: [] }),
              }),
            }),
          }),
        };
      },
    };
    mockCreateSupabaseServerClient.mockResolvedValueOnce(fakeClient);

    const { GET } = await import("@/app/api/mushaf/audio/route");
    const res = await GET(
      new Request(
        `http://localhost/api/mushaf/audio?reciterId=${VALID_RECITER_UUID}&ayahIds=1`
      )
    );
    expect(res.status).toBe(400);
  });

  it("returns 200 with server-constructed URL when reciter host is allowlisted", async () => {
    const fakeClient = {
      from: (table: string) => {
        if (table === "reciters") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: VALID_RECITER_UUID,
                      audio_base_url: "https://verses.quran.com/Alafasy/mp3",
                      supports_word_sync: true,
                    },
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "ayahs") {
          return {
            select: () => ({
              in: () => ({
                order: async () => ({
                  data: [{ id: 7, surah_number: 1, ayah_number: 7 }],
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              in: () => ({
                order: async () => ({ data: [] }),
              }),
            }),
          }),
        };
      },
    };
    mockCreateSupabaseServerClient.mockResolvedValueOnce(fakeClient);

    const { GET } = await import("@/app/api/mushaf/audio/route");
    const res = await GET(
      new Request(
        `http://localhost/api/mushaf/audio?reciterId=${VALID_RECITER_UUID}&ayahIds=7`
      )
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tracks: Array<{ audioUrl: string }> };
    expect(body.tracks[0]?.audioUrl).toBe(
      "https://verses.quran.com/Alafasy/mp3/001007.mp3"
    );
  });

  it("enforces rate limiting and Zod validation on /api/mushaf/search", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
    });
    const { GET } = await import("@/app/api/mushaf/search/route");
    const limited = await GET(
      new Request("http://localhost/api/mushaf/search?q=2:255")
    );
    expect(limited.status).toBe(429);

    const invalid = await GET(
      new Request("http://localhost/api/mushaf/search?q=")
    );
    expect(invalid.status).toBe(400);
  });
});

describe("Content safety validation rules", () => {
  it("requires reviewedConfirmed and reviewedBy before publishing home sections", () => {
    const missingCheckbox = homeSectionFormSchema.safeParse({
      sectionKey: "about",
      titleAr: "عنوان القسم",
      subtitleOrBodyAr: "نص القسم التعريفي",
      status: "published",
      reviewedConfirmed: false,
      reviewedBy: "لجنة المراجعة",
    });
    expect(missingCheckbox.success).toBe(false);

    const missingReviewer = homeSectionFormSchema.safeParse({
      sectionKey: "about",
      titleAr: "عنوان القسم",
      subtitleOrBodyAr: "نص القسم التعريفي",
      status: "published",
      reviewedConfirmed: true,
      reviewedBy: "",
    });
    expect(missingReviewer.success).toBe(false);

    const approvedPublish = homeSectionFormSchema.safeParse({
      sectionKey: "about",
      titleAr: "عنوان القسم",
      subtitleOrBodyAr: "نص القسم التعريفي",
      status: "published",
      reviewedConfirmed: true,
      reviewedBy: "الشيخ د. أحمد",
    });
    expect(approvedPublish.success).toBe(true);

    const draftAllowed = homeSectionFormSchema.safeParse({
      sectionKey: "about",
      titleAr: "عنوان القسم",
      subtitleOrBodyAr: "نص القسم التعريفي",
      status: "draft",
      reviewedConfirmed: false,
      reviewedBy: "",
    });
    expect(draftAllowed.success).toBe(true);
  });

  it("accepts tracks flagged for scholar review in draft status", () => {
    const parsed = trackFormSchema.safeParse({
      slug: "ijazah-sanad",
      titleAr: "الإجازة والسند",
      status: "draft",
      requiresScholarReview: true,
    });
    expect(parsed.success).toBe(true);
  });
});
