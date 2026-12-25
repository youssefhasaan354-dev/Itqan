export interface OfflinePackAyahItem {
  id: number;
  surahNumber: number;
  surahNameAr: string;
  ayahNumber: number;
  verseKey: string;
  textUthmani: string;
  juz: number;
  hizb: number;
  page: number;
  sajdah: string | null;
}

export function serializePackRowsForDigest(
  editionSlug: string,
  cacheVersion: number,
  ayahs: readonly OfflinePackAyahItem[]
): string {
  const parts = [`v1:${editionSlug}:${cacheVersion}:${ayahs.length}`];
  for (const a of ayahs) {
    parts.push(`${a.surahNumber}:${a.ayahNumber}:${a.page}:${a.textUthmani}`);
  }
  return parts.join("\n");
}

/**
 * Computes a lowercase hex SHA-256 digest over an offline edition pack
 * using Web Crypto (`globalThis.crypto.subtle`) so both Node 22 server
 * and browser IndexedDB verification compute the exact same checksum.
 */
export async function computeOfflinePackSha256(
  editionSlug: string,
  cacheVersion: number,
  ayahs: readonly OfflinePackAyahItem[]
): Promise<string> {
  const payload = serializePackRowsForDigest(editionSlug, cacheVersion, ayahs);
  const encoded = new TextEncoder().encode(payload);
  const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(hashBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
