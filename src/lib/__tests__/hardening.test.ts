import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { verifyCronAuthorization } from "@/lib/media/cleanup";
import { fetchMediaWithAutoRefresh } from "@/lib/media/client-signed-url";
import {
  DEFAULT_LESSON_MEDIA_SIGNED_URL_SECONDS,
  getLessonMediaSignedUrlTtlSeconds,
} from "@/lib/media/signed-url";

describe("Pre-2c Hardening", () => {
  it("defaults lesson Signed URL TTL to 2 hours (7200s) and honors env override", () => {
    const prev = process.env.LESSON_SIGNED_URL_TTL_SECONDS;
    delete process.env.LESSON_SIGNED_URL_TTL_SECONDS;
    expect(DEFAULT_LESSON_MEDIA_SIGNED_URL_SECONDS).toBe(7200);
    expect(getLessonMediaSignedUrlTtlSeconds()).toBe(7200);

    process.env.LESSON_SIGNED_URL_TTL_SECONDS = "10800";
    expect(getLessonMediaSignedUrlTtlSeconds()).toBe(10800);

    if (prev !== undefined) {
      process.env.LESSON_SIGNED_URL_TTL_SECONDS = prev;
    } else {
      delete process.env.LESSON_SIGNED_URL_TTL_SECONDS;
    }
  });

  it("auto-refreshes expired Signed URLs once when storage returns 403", async () => {
    const onRefreshed = vi.fn();
    const mockFetch = vi
      .fn<typeof fetch>()
      // Initial request to expired signed URL returns 403
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      // Refresh call to /api/media/lesson-url returns fresh 2h signed URL
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            url: "https://cdn.example/fresh-signed-url",
            expiresInSeconds: 7200,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      // Retry against fresh signed URL succeeds with 200
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const res = await fetchMediaWithAutoRefresh(
      {
        lessonId: "11111111-1111-4111-8111-111111111111",
        mediaId: "22222222-2222-4222-8222-222222222222",
        currentUrl: "https://cdn.example/expired-signed-url",
        onRefreshed,
      },
      mockFetch
    );

    expect(res.status).toBe(200);
    expect(onRefreshed).toHaveBeenCalledWith({
      url: "https://cdn.example/fresh-signed-url",
      expiresInSeconds: 7200,
    });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("verifies CRON_SECRET authorization header using constant-time equality", () => {
    expect(
      verifyCronAuthorization(
        "Bearer super-secret-cron-token",
        "super-secret-cron-token"
      )
    ).toBe(true);
    expect(
      verifyCronAuthorization("Bearer wrong-token", "super-secret-cron-token")
    ).toBe(false);
    expect(verifyCronAuthorization(null, "super-secret-cron-token")).toBe(
      false
    );
    expect(verifyCronAuthorization("Bearer anything", undefined)).toBe(false);
  });
});
