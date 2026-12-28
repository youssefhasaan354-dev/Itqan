import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  isBookPubliclyVisible,
  PROD_UNCLEARED_CONFIRM_PHRASE,
} from "@/lib/quran/rights-gate";

describe("Addendum A: Book publishing gates & admin-only rights_status", () => {
  it("publishes owner_decision_permission_pending in preview/dev but hides it in production while global switch is OFF", () => {
    const book = {
      id: "al-mokhtasar-quranenc",
      isPublished: true,
      rightsStatus: "owner_decision_permission_pending" as const,
    };

    expect(
      isBookPubliclyVisible({
        book,
        isProductionEnv: false,
        publishUnclearedInProduction: false,
      })
    ).toBe(true);

    expect(
      isBookPubliclyVisible({
        book,
        isProductionEnv: true,
        publishUnclearedInProduction: false,
      })
    ).toBe(false);

    expect(
      isBookPubliclyVisible({
        book,
        isProductionEnv: true,
        publishUnclearedInProduction: true,
      })
    ).toBe(true);
  });

  it("always keeps cleared books visible when published, and always hides restricted/unknown in production", () => {
    expect(
      isBookPubliclyVisible({
        book: { id: "jalalayn", isPublished: true, rightsStatus: "cleared" },
        isProductionEnv: true,
        publishUnclearedInProduction: false,
      })
    ).toBe(true);

    expect(
      isBookPubliclyVisible({
        book: {
          id: "quranpedia-tadabbur-notes",
          isPublished: true,
          rightsStatus: "unknown",
        },
        isProductionEnv: true,
        publishUnclearedInProduction: true,
      })
    ).toBe(false);

    expect(
      isBookPubliclyVisible({
        book: {
          id: "any-restricted",
          isPublished: true,
          rightsStatus: "restricted",
        },
        isProductionEnv: false,
        publishUnclearedInProduction: true,
      })
    ).toBe(false);
    expect(PROD_UNCLEARED_CONFIRM_PHRASE.length).toBeGreaterThan(15);
  });

  it("never leaks rights_status or permission_status in public books API", () => {
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/mushaf/study/books/route.ts"),
      "utf8"
    );
    const returnBlock = routeSrc.slice(
      routeSrc.lastIndexOf("return NextResponse.json(")
    );
    expect(returnBlock).not.toContain("rightsStatus");
    expect(returnBlock).not.toContain("permissionStatus");
    expect(returnBlock).not.toContain("rights_status");
  });
});

describe("Addendum D: Riwayat integrity manifest & mismatch ranges", () => {
  it("verifies all 8 riwayat ayah counts, zero unmapped ayahs, mismatch ranges, and 30-page review sheets", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "data/riwayat-integrity-manifest.json"),
        "utf8"
      )
    ) as {
      samplePagesChecked: number[];
      riwayat: Array<{
        slug: string;
        expectedAyahCount: number;
        actualAyahCount: number;
        unmappedCount: number;
        diffCountVsHafs: number;
        multiAyahMergeCount: number;
        surahsWithMismatchCount: number;
        mismatchRangesBySurah: Array<{ surah: number; count: number }>;
        humanReviewSheet: string;
        publicStatus: string;
      }>;
    };

    expect(manifest.samplePagesChecked).toHaveLength(30);
    expect(manifest.riwayat).toHaveLength(8);

    const bySlug = new Map(manifest.riwayat.map((r) => [r.slug, r]));
    expect(bySlug.get("hafs")?.actualAyahCount).toBe(6236);
    expect(bySlug.get("shubah")?.actualAyahCount).toBe(6236);
    expect(bySlug.get("warsh")?.actualAyahCount).toBe(6214);
    expect(bySlug.get("qalun")?.actualAyahCount).toBe(6214);
    expect(bySlug.get("duri")?.actualAyahCount).toBe(6218);
    expect(bySlug.get("susi")?.actualAyahCount).toBe(6218);
    expect(bySlug.get("bazzi")?.actualAyahCount).toBe(6220);
    expect(bySlug.get("qunbul")?.actualAyahCount).toBe(6220);

    for (const r of manifest.riwayat) {
      expect(r.actualAyahCount).toBe(r.expectedAyahCount);
      expect(r.unmappedCount).toBe(0);
      expect(fs.existsSync(path.join(process.cwd(), r.humanReviewSheet))).toBe(
        true
      );
      if (r.slug !== "hafs") {
        expect(r.publicStatus).toBe("awaiting_human_review");
      }
      if (r.diffCountVsHafs > 0) {
        const summed = r.mismatchRangesBySurah.reduce((a, b) => a + b.count, 0);
        expect(summed).toBe(r.diffCountVsHafs);
        expect(r.multiAyahMergeCount).toBeGreaterThan(0);
      }
    }
  });
});

describe("Addendum E & F: Content-hashed search manifest integrity & notes excluded", () => {
  it("verifies SHA-256 checksums of all 6 hashed search chunks", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "public/data/search/manifest.json"),
        "utf8"
      )
    ) as {
      totalAyahs: number;
      chunks: Array<{ file: string; ayahCount: number; sha256: string }>;
    };

    expect(manifest.totalAyahs).toBe(6236);
    expect(manifest.chunks.length).toBe(6);

    let sumAyahs = 0;
    for (const ch of manifest.chunks) {
      const buf = fs.readFileSync(
        path.join(process.cwd(), "public", ch.file.replace(/^\//, ""))
      );
      const sha = crypto.createHash("sha256").update(buf).digest("hex");
      expect(sha).toBe(ch.sha256);
      sumAyahs += ch.ayahCount;
    }
    expect(sumAyahs).toBe(6236);
  });

  it("excludes quranpedia-tadabbur-notes and never leaks rights_status in public catalog.json", () => {
    const raw = fs.readFileSync(
      path.join(process.cwd(), "public/data/study/catalog.json"),
      "utf8"
    );
    expect(raw).not.toContain("permissionStatus");
    expect(raw).not.toContain("rightsStatus");
    expect(raw).not.toContain("rights_status");
    expect(raw).not.toContain("owner_decision_permission_pending");
    const cat = JSON.parse(raw) as { books: Array<{ id: string }> };
    expect(cat.books.some((b) => b.id === "quranpedia-tadabbur-notes")).toBe(
      false
    );
  });
});
