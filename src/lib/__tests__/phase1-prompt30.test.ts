import { describe, expect, it } from "vitest";
import { LAUNCH_MODE_VISIBILITY_DEFAULTS } from "@/config/visibility";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import {
  accountDeletionRequestSchema,
  contactMessageSchema,
  updateProfileSchema,
} from "@/features/account/account-schemas";
import { pricingPlanFormSchema } from "@/features/admin/phase2c3-schemas";
import { validateAndStripAvatarMetadata } from "@/lib/security/image-strip";

function buildSyntheticJpegWithExif(): Uint8Array {
  // SOI + APP0 (JFIF, len 16) + APP1 (Exif\0\0 + secret GPS/camera bytes) + COM ("Phone GPS") + SOS + scan + EOI
  const app0 = [
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ];
  const exifBody = Array.from(
    Buffer.from("Exif\0\0SECRET_CAMERA_GPS", "ascii")
  );
  const app1Len = exifBody.length + 2;
  const app1 = [0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff, ...exifBody];
  const comBody = Array.from(Buffer.from("COMMENT_LEAK", "ascii"));
  const comLen = comBody.length + 2;
  const com = [0xff, 0xfe, (comLen >> 8) & 0xff, comLen & 0xff, ...comBody];
  const sosAndEoi = [
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xbb,
    0xff, 0xd9,
  ];
  return new Uint8Array([0xff, 0xd8, ...app0, ...app1, ...com, ...sosAndEoi]);
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  // Zero CRC sufficient for structural parser test
  return out;
}

function buildSyntheticPngWithText(): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = makePngChunk("IHDR", new Uint8Array(13));
  const textChunk = makePngChunk(
    "tEXt",
    Buffer.from("Author\0SecretName", "ascii")
  );
  const exifChunk = makePngChunk("eXIf", Buffer.from("EXIF_LEAK", "ascii"));
  const idat = makePngChunk("IDAT", new Uint8Array([1, 2, 3, 4]));
  const iend = makePngChunk("IEND", new Uint8Array(0));
  return Buffer.concat([sig, ihdr, textChunk, exifChunk, idat, iend]);
}

function makeWebpChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length % 2;
  const out = new Uint8Array(8 + payload.length + pad);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = fourCC.charCodeAt(i);
  view.setUint32(4, payload.length, true);
  out.set(payload, 8);
  return out;
}

function buildSyntheticWebpWithExif(): Uint8Array {
  // VP8X flags: bit 4 (0x10 animation=0), bit 3 (0x08 EXIF=1), bit 2 (0x04 XMP=1) -> 0x0c
  const vp8xPayload = new Uint8Array([0x0c, 0, 0, 0, 10, 0, 0, 10, 0, 0]);
  const vp8x = makeWebpChunk("VP8X", vp8xPayload);
  const vp8 = makeWebpChunk("VP8 ", new Uint8Array([0x11, 0x22, 0x33, 0x44]));
  const exif = makeWebpChunk("EXIF", Buffer.from("WEBP_EXIF_SECRET", "ascii"));
  const xmp = makeWebpChunk("XMP ", Buffer.from("<xmp>LEAK</xmp>", "ascii"));
  const body = Buffer.concat([
    Buffer.from("WEBP", "ascii"),
    vp8x,
    vp8,
    exif,
    xmp,
  ]);
  const header = new Uint8Array(8);
  header.set(Buffer.from("RIFF", "ascii"), 0);
  new DataView(header.buffer).setUint32(4, body.length, true);
  return Buffer.concat([header, body]);
}

describe("Prompt 3.0 Phase 1 — Avatar EXIF/Metadata Stripper", () => {
  it("strips JPEG APP1 (Exif) and COM segments while keeping valid SOI/APP0/SOS/EOI", () => {
    const dirty = buildSyntheticJpegWithExif();
    expect(Buffer.from(dirty).includes(Buffer.from("SECRET_CAMERA_GPS"))).toBe(
      true
    );

    const res = validateAndStripAvatarMetadata(dirty, "image/jpeg");
    expect(res.valid).toBe(true);
    if (!res.valid) return;
    const outStr = Buffer.from(res.strippedBytes).toString("latin1");
    expect(outStr.includes("SECRET_CAMERA_GPS")).toBe(false);
    expect(outStr.includes("COMMENT_LEAK")).toBe(false);
    expect(outStr.includes("JFIF")).toBe(true);
    expect(res.strippedBytes[0]).toBe(0xff);
    expect(res.strippedBytes[1]).toBe(0xd8);
    expect(res.strippedBytes[res.strippedBytes.length - 2]).toBe(0xff);
    expect(res.strippedBytes[res.strippedBytes.length - 1]).toBe(0xd9);
  });

  it("strips PNG tEXt and eXIf chunks while keeping IHDR, IDAT, and IEND", () => {
    const dirty = buildSyntheticPngWithText();
    const res = validateAndStripAvatarMetadata(dirty, "image/png");
    expect(res.valid).toBe(true);
    if (!res.valid) return;
    const outStr = Buffer.from(res.strippedBytes).toString("latin1");
    expect(outStr.includes("SecretName")).toBe(false);
    expect(outStr.includes("EXIF_LEAK")).toBe(false);
    expect(outStr.includes("IHDR")).toBe(true);
    expect(outStr.includes("IDAT")).toBe(true);
    expect(outStr.includes("IEND")).toBe(true);
  });

  it("strips WebP EXIF and XMP chunks and clears VP8X metadata flags", () => {
    const dirty = buildSyntheticWebpWithExif();
    const res = validateAndStripAvatarMetadata(dirty, "image/webp");
    expect(res.valid).toBe(true);
    if (!res.valid) return;
    const outStr = Buffer.from(res.strippedBytes).toString("latin1");
    expect(outStr.includes("WEBP_EXIF_SECRET")).toBe(false);
    expect(outStr.includes("<xmp>LEAK</xmp>")).toBe(false);
    expect(outStr.includes("VP8 ")).toBe(true);
    // VP8X flags at byte offset 20 (12 riff+webp + 8 chunk header) must have EXIF(0x08)|XMP(0x04) cleared
    expect(res.strippedBytes[20]! & 0x2c).toBe(0);
  });

  it("rejects mismatched magic bytes, SVG payloads, and files exceeding 2 MB", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(validateAndStripAvatarMetadata(svg, "image/svg+xml").valid).toBe(
      false
    );
    expect(validateAndStripAvatarMetadata(svg, "image/png").valid).toBe(false);
    const tooLarge = new Uint8Array(2 * 1024 * 1024 + 10);
    expect(validateAndStripAvatarMetadata(tooLarge, "image/png").valid).toBe(
      false
    );
    expect(
      validateAndStripAvatarMetadata(new Uint8Array(0), "image/jpeg").valid
    ).toBe(false);
  });
});

describe("Prompt 3.0 Phase 1 — Launch Visibility Defaults & Schemas", () => {
  const phase1Flags = [
    "page_profile",
    "page_notifications",
    "page_student_certificates",
    "page_student_sessions",
    "page_contact",
    "page_about",
    "page_faq",
    "page_teachers",
    "page_pricing",
  ] as const;

  it("keeps all 9 Phase 1 visibility flags OFF by default", () => {
    for (const flag of phase1Flags) {
      expect(LAUNCH_MODE_VISIBILITY_DEFAULTS[flag], `${flag} default`).toBe(
        false
      );
      expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, flag)).toBe(false);
    }
  });

  it("requires BOTH live_sessions_enabled and page_student_sessions for /sessions", () => {
    const onlyPageFlag = {
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: {
        ...DEFAULT_SITE_CONFIG.visibilityRegistry,
        page_student_sessions: true,
        live_sessions_enabled: false,
      },
    };
    expect(isVisibilityEnabled(onlyPageFlag, "page_student_sessions")).toBe(
      false
    );

    const bothFlags = {
      ...onlyPageFlag,
      visibilityRegistry: {
        ...onlyPageFlag.visibilityRegistry,
        live_sessions_enabled: true,
      },
    };
    expect(isVisibilityEnabled(bothFlags, "page_student_sessions")).toBe(true);
  });

  it("validates Phase 1 schemas strictly", () => {
    expect(
      accountDeletionRequestSchema.safeParse({
        reason: "رغبة شخصية",
        retentionAcknowledged: false,
      }).success
    ).toBe(false);

    expect(
      accountDeletionRequestSchema.safeParse({
        reason: "رغبة شخصية",
        retentionAcknowledged: true,
      }).success
    ).toBe(true);

    expect(
      updateProfileSchema.safeParse({
        fullName: "أ",
        dailyGoalMinutes: 15,
        preferredReciterId: null,
        hideNameOnCertificates: false,
      }).success
    ).toBe(false);

    expect(
      contactMessageSchema.safeParse({
        name: "أحمد",
        email: "ahmed@example.com",
        subject: "استفسار",
        message: "السلام عليكم، أود السؤال عن مواعيد التلاوة.",
      }).success
    ).toBe(true);

    const parsedPlan = pricingPlanFormSchema.parse({
      slug: "monthly-plan",
      nameAr: "الباقة الشهرية",
      priceCents: 15000,
    });
    expect(parsedPlan.status).toBe("draft");
    expect(parsedPlan.currency).toBe("EGP");
  });
});
