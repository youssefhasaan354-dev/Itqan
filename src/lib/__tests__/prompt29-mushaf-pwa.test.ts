import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { verifyEditionStatusSchema } from "@/features/admin/mushaf-schemas";
import { recitationSetFormSchema } from "@/features/admin/reciters-schemas";
import { computeOfflinePackSha256 } from "@/lib/pwa/offline-pack-crypto";
import { validateWoff2FontBytes } from "@/lib/security/file-validation";

describe("Prompt 2.9: Edition Font, Offline Rights, Offline Pack Integrity & SW Security", () => {
  it("validates genuine WOFF2 magic bytes ('wOF2') and rejects non-woff2 payloads", () => {
    const valid = new Uint8Array(64);
    valid[0] = 0x77; // w
    valid[1] = 0x4f; // O
    valid[2] = 0x46; // F
    valid[3] = 0x32; // 2
    expect(validateWoff2FontBytes(valid, "font/woff2")).toEqual({
      valid: true,
    });

    const spoofed = new Uint8Array(64);
    spoofed[0] = 0x3c; // '<' SVG/HTML
    expect(validateWoff2FontBytes(spoofed, "font/woff2").valid).toBe(false);

    expect(validateWoff2FontBytes(valid, "text/html").valid).toBe(false);
  });

  it("requires human sample verification note & reviewer before verifying/publishing an edition", () => {
    const missingSample = verifyEditionStatusSchema.safeParse({
      editionId: "00000000-0000-0000-0000-000000000001",
      targetStatus: "published",
      verifiedBy: "الشيخ أحمد",
      sampleVerifiedNote: "",
    });
    expect(missingSample.success).toBe(false);

    const complete = verifyEditionStatusSchema.safeParse({
      editionId: "00000000-0000-0000-0000-000000000001",
      targetStatus: "published",
      verifiedBy: "الشيخ أحمد",
      sampleVerifiedNote: "تمت مراجعة عينة الفاتحة والبقرة بالخط المخصص",
    });
    expect(complete.success).toBe(true);
  });

  it("defaults recitation_sets.offlineAllowed to false until explicitly confirmed", () => {
    const parsed = recitationSetFormSchema.parse({
      reciterId: "00000000-0000-0000-0000-000000000001",
      riwayaId: "00000000-0000-0000-0000-000000000002",
      titleAr: "المصحف المرتل برواية ورش",
      style: "murattal",
      granularity: "ayah_files",
      storageProvider: "supabase",
      storagePrefix: "warsh/reciter-a",
      rightsSourceText: "إذن رسمي موثق بالتوزيع",
      status: "draft",
    });
    expect(parsed.offlineAllowed).toBe(false);
  });

  it("computes deterministic SHA-256 pack digests and detects tampering or version changes", async () => {
    const sampleRows = [
      {
        id: 1,
        surahNumber: 1,
        surahNameAr: "الفاتحة",
        ayahNumber: 1,
        verseKey: "1:1",
        textUthmani: "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ",
        juz: 1,
        hizb: 1,
        page: 1,
        sajdah: null,
      },
    ];
    const hashV1 = await computeOfflinePackSha256(
      "hafs-default",
      1,
      sampleRows
    );
    const hashV2 = await computeOfflinePackSha256(
      "hafs-default",
      2,
      sampleRows
    );
    const hashTampered = await computeOfflinePackSha256("hafs-default", 1, [
      { ...sampleRows[0]!, textUthmani: "نص معدل" },
    ]);

    expect(hashV1).toMatch(/^[0-9a-f]{64}$/);
    expect(hashV1).not.toBe(hashV2);
    expect(hashV1).not.toBe(hashTampered);
  });

  it("enforces sensitive route denylist, Set-Cookie guard, and kill switch in public/sw.js", () => {
    const swSource = fs.readFileSync(
      path.join(process.cwd(), "public", "sw.js"),
      "utf-8"
    );
    for (const requiredToken of [
      '"/admin"',
      '"/dashboard"',
      '"/learn"',
      '"/orders"',
      '"/teacher"',
      '"/login"',
      '"/api/admin"',
      '"/api/media"',
      '"/api/webhooks"',
      '"/api/checkout"',
      "Set-Cookie",
      "X-Athar-Auth",
      "KILL_SWITCH",
      "SKIP_WAITING",
      "self.registration.unregister()",
      "shell-v3",
      "mushaf-v3",
      "assets-v3",
      "study-v1",
      "cache.delete(cacheKey)",
    ]) {
      expect(swSource).toContain(requiredToken);
    }

    const offlinePacksSource = fs.readFileSync(
      path.join(process.cwd(), "src", "lib", "pwa", "offline-packs.ts"),
      "utf-8"
    );
    expect(offlinePacksSource).toContain("athar-pwa-assets-v3");
    expect(offlinePacksSource).toContain("athar-offline-audio-v1");
  });
});
