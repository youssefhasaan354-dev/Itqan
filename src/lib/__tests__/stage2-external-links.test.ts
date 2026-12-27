import { describe, expect, it } from "vitest";
import {
  getExternalProviderLabelAr,
  isSafeExternalCheckUrl,
  normalizeExternalLink,
} from "@/lib/links/external-links";

describe("Stage 2 external links allowlist validator", () => {
  it("accepts and normalizes YouTube watch/short/embed links as embeddable", () => {
    const res = normalizeExternalLink("https://youtu.be/dQw4w9WgXcQ");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.provider).toBe("youtube");
      expect(res.data.embedMode).toBe("embed");
      expect(res.data.embedUrl).toBe(
        "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1"
      );
    }
  });

  it("maps Google Drive file links to safe /preview embed and folders to external_only", () => {
    const fileRes = normalizeExternalLink(
      "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing"
    );
    expect(fileRes.ok).toBe(true);
    if (fileRes.ok) {
      expect(fileRes.data.provider).toBe("google_drive");
      expect(fileRes.data.embedMode).toBe("embed");
      expect(fileRes.data.embedUrl).toBe(
        "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/preview"
      );
    }

    const folderRes = normalizeExternalLink(
      "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv"
    );
    expect(folderRes.ok).toBe(true);
    if (folderRes.ok) {
      expect(folderRes.data.embedMode).toBe("external_only");
      expect(folderRes.data.embedUrl).toBeNull();
    }
  });

  it("allows Zoom, Google Meet, Telegram, and SoundCloud as external_only", () => {
    const urls = [
      ["https://us02web.zoom.us/j/1234567890", "zoom"],
      ["https://meet.google.com/abc-defg-hij", "google_meet"],
      ["https://t.me/athar_alquran", "telegram"],
      ["https://soundcloud.com/reciter/surah-fatiha", "soundcloud"],
    ] as const;

    for (const [url, expectedProvider] of urls) {
      const res = normalizeExternalLink(url);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.provider).toBe(expectedProvider);
        expect(res.data.embedMode).toBe("external_only");
        expect(getExternalProviderLabelAr(res.data.provider)).toBeTruthy();
      }
    }
  });

  it("rejects HTTP, javascript:, credentials-in-URL, localhost, and unapproved hosts", () => {
    const badUrls = [
      "http://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "javascript:alert(1)",
      "https://user:pass@drive.google.com/file/d/123456789012/view",
      "https://127.0.0.1/secret",
      "https://evil.example.com/file.pdf",
      "https://fake-youtube.com/watch?v=dQw4w9WgXcQ",
    ];
    for (const url of badUrls) {
      expect(normalizeExternalLink(url).ok).toBe(false);
      expect(isSafeExternalCheckUrl(url)).toBe(false);
    }
  });

  it("enforces field-level allowedProviders filtering", () => {
    const res = normalizeExternalLink("https://zoom.us/j/123456", [
      "youtube",
      "soundcloud",
    ]);
    expect(res.ok).toBe(false);
  });
});
