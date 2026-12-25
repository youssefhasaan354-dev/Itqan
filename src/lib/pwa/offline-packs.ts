"use client";

import {
  computeOfflinePackSha256,
  type OfflinePackAyahItem,
} from "./offline-pack-crypto";

export type { OfflinePackAyahItem };

const DB_NAME = "athar-offline-mushaf-v1";
const DB_VERSION = 1;
const EDITIONS_STORE = "edition_packs";
const AUDIO_STORE = "audio_surahs";

export interface StoredEditionPack {
  slug: string;
  nameAr: string;
  riwayaSlug: string;
  pagesCount: number;
  cacheVersion: number;
  manifestChecksum: string | null;
  layoutSource: string;
  fontUrl: string | null;
  packSha256: string;
  ayahsCount: number;
  approxBytes: number;
  downloadedAt: string;
  surahs: Array<{
    number: number;
    nameAr: string;
    nameUthmani: string;
    revelationPlace: string;
    ayahCount: number;
    bismillahPre: boolean;
    pageStart: number;
    pageEnd: number;
  }>;
  ayahs: OfflinePackAyahItem[];
}

export interface StoredAudioSurahPack {
  key: string; // `${setId}:${surahNumber}`
  setId: string;
  reciterId: string;
  reciterNameAr: string;
  surahNumber: number;
  cacheVersion: number;
  tracksCount: number;
  approxBytes: number;
  downloadedAt: string;
}

const OFFLINE_AUDIO_CACHE = "athar-offline-audio-v1";

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB غير متاح في هذا المتصفح."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(EDITIONS_STORE)) {
        db.createObjectStore(EDITIONS_STORE, { keyPath: "slug" });
      }
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("تعذر فتح قاعدة التخزين المحلي."));
  });
}

export async function estimateOfflineStorage(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  availableBytes: number;
  supported: boolean;
}> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return {
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
      supported: false,
    };
  }
  try {
    const est = await navigator.storage.estimate();
    const usageBytes = est.usage ?? 0;
    const quotaBytes = est.quota ?? 0;
    return {
      usageBytes,
      quotaBytes,
      availableBytes: Math.max(0, quotaBytes - usageBytes),
      supported: true,
    };
  } catch {
    return {
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
      supported: false,
    };
  }
}

export async function verifyStoredEditionPackIntegrity(
  pack: StoredEditionPack
): Promise<boolean> {
  if (!pack || !Array.isArray(pack.ayahs) || pack.ayahs.length === 0) {
    return false;
  }
  const actualHash = await computeOfflinePackSha256(
    pack.slug,
    pack.cacheVersion,
    pack.ayahs
  );
  return actualHash === pack.packSha256;
}

export async function downloadEditionOfflinePack(
  editionSlug: string,
  expectedCacheVersion: number,
  onProgress?: (pct: number, label: string) => void
): Promise<StoredEditionPack> {
  onProgress?.(10, "فحص المساحة المتاحة على الجهاز...");
  const quota = await estimateOfflineStorage();
  if (
    quota.supported &&
    quota.quotaBytes > 0 &&
    quota.availableBytes < 4_500_000
  ) {
    throw new Error(
      "المساحة الحرة على الجهاز غير كافية (يلزم ٥ ميجابايت على الأقل لحفظ المصحف)."
    );
  }

  onProgress?.(25, "جارٍ تحميل آيات وتخطيط الطبعة...");
  const res = await fetch(
    `/api/mushaf/edition-pack?edition=${encodeURIComponent(editionSlug)}`
  );
  if (!res.ok) {
    const errJson = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(errJson?.error ?? "تعذر تنزيل باقة المصحف.");
  }

  onProgress?.(60, "التحقق من السلامة والبصمة الرقمية للباقة...");
  const rawText = await res.text();
  const payload = JSON.parse(rawText) as {
    edition: {
      slug: string;
      nameAr: string;
      riwayaSlug: string;
      pagesCount: number;
      cacheVersion: number;
      manifestChecksum: string | null;
      layoutSource: string;
      fontUrl: string | null;
    };
    packSha256: string;
    ayahsCount: number;
    surahs: StoredEditionPack["surahs"];
    ayahs: OfflinePackAyahItem[];
  };

  if (payload.edition.cacheVersion < expectedCacheVersion) {
    throw new Error("نسخة الكاش المستلمة قديمة؛ يُرجى تحديث الصفحة والمحاولة.");
  }

  const computedHash = await computeOfflinePackSha256(
    payload.edition.slug,
    payload.edition.cacheVersion,
    payload.ayahs
  );
  if (computedHash !== payload.packSha256) {
    throw new Error(
      "فشل التحقق من تكامل نصوص المصحف المنزّلة (checksum mismatch)."
    );
  }

  // Ensure custom or Uthmani font file is also cached if Cache API exists
  if (payload.edition.fontUrl && typeof caches !== "undefined") {
    try {
      const assetCache = await caches.open("athar-pwa-assets-v2");
      await assetCache.add(payload.edition.fontUrl);
    } catch {
      // Non-fatal; SW precache also caches main Uthmani font
    }
  }

  const record: StoredEditionPack = {
    slug: payload.edition.slug,
    nameAr: payload.edition.nameAr,
    riwayaSlug: payload.edition.riwayaSlug,
    pagesCount: payload.edition.pagesCount,
    cacheVersion: payload.edition.cacheVersion,
    manifestChecksum: payload.edition.manifestChecksum,
    layoutSource: payload.edition.layoutSource,
    fontUrl: payload.edition.fontUrl,
    packSha256: payload.packSha256,
    ayahsCount: payload.ayahsCount,
    approxBytes: new TextEncoder().encode(rawText).byteLength,
    downloadedAt: new Date().toISOString(),
    surahs: payload.surahs,
    ayahs: payload.ayahs,
  };

  onProgress?.(85, "حفظ الباقة في ذاكرة الجهاز الآمنة...");
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(EDITIONS_STORE, "readwrite");
    tx.objectStore(EDITIONS_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("تعذر حفظ الباقة محلياً."));
  });

  onProgress?.(100, "اكتمل الحفظ للقراءة دون إنترنت.");
  return record;
}

export async function listOfflineEditionPacks(): Promise<StoredEditionPack[]> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<StoredEditionPack[]>((resolve, reject) => {
      const tx = db.transaction(EDITIONS_STORE, "readonly");
      const req = tx.objectStore(EDITIONS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredEditionPack[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getOfflineEditionPack(
  slug: string
): Promise<StoredEditionPack | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openOfflineDb();
    return await new Promise<StoredEditionPack | null>((resolve, reject) => {
      const tx = db.transaction(EDITIONS_STORE, "readonly");
      const req = tx.objectStore(EDITIONS_STORE).get(slug);
      req.onsuccess = () =>
        resolve((req.result as StoredEditionPack | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteOfflineEditionPack(slug: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(EDITIONS_STORE, "readwrite");
    tx.objectStore(EDITIONS_STORE).delete(slug);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function downloadSurahAudioOffline(params: {
  setId: string;
  reciterId: string;
  reciterNameAr: string;
  surahNumber: number;
  ayahIds: number[];
  cacheVersion: number;
  onProgress?: (pct: number) => void;
}): Promise<StoredAudioSurahPack> {
  if (params.ayahIds.length === 0) {
    throw new Error("لا توجد آيات صالحة لهذه السورة.");
  }
  const quota = await estimateOfflineStorage();
  if (
    quota.supported &&
    quota.quotaBytes > 0 &&
    quota.availableBytes < 10_000_000
  ) {
    throw new Error("المساحة الحرة على الجهاز قد لا تكفي لتنزيل ملفات الصوت.");
  }

  const chunkSize = 50;
  const allUrls = new Set<string>();
  for (let i = 0; i < params.ayahIds.length; i += chunkSize) {
    const batch = params.ayahIds.slice(i, i + chunkSize);
    const qs = new URLSearchParams({
      reciterId: params.reciterId,
      ayahIds: batch.join(","),
      setId: params.setId,
      surahNumber: String(params.surahNumber),
    });
    const res = await fetch(`/api/mushaf/audio?${qs.toString()}`);
    if (!res.ok) {
      throw new Error("تعذر جلب روابط التلاوة الصوتية للسورة.");
    }
    const json = (await res.json()) as {
      tracks?: Array<{ audioUrl: string }>;
    };
    for (const tr of json.tracks ?? []) {
      allUrls.add(tr.audioUrl);
    }
  }

  if (allUrls.size === 0) {
    throw new Error(
      "لا توجد ملفات صوتية منشورة لهذه السورة عند القارئ المحدد."
    );
  }

  const urlList = Array.from(allUrls);
  let totalBytes = 0;
  const cache =
    typeof caches !== "undefined"
      ? await caches.open(OFFLINE_AUDIO_CACHE)
      : null;

  for (let idx = 0; idx < urlList.length; idx++) {
    const audioUrl = urlList[idx]!;
    const resp = await fetch(audioUrl);
    if (!resp.ok) {
      throw new Error("تعذر تنزيل أحد الملفات الصوتية للسورة.");
    }
    const blob = await resp.blob();
    totalBytes += blob.size;
    if (cache) {
      await cache.put(
        new Request(audioUrl),
        new Response(blob, {
          headers: { "Content-Type": blob.type || "audio/mpeg" },
        })
      );
    }
    params.onProgress?.(Math.round(((idx + 1) / urlList.length) * 100));
  }

  const rec: StoredAudioSurahPack = {
    key: `${params.setId}:${params.surahNumber}`,
    setId: params.setId,
    reciterId: params.reciterId,
    reciterNameAr: params.reciterNameAr,
    surahNumber: params.surahNumber,
    cacheVersion: params.cacheVersion,
    tracksCount: urlList.length,
    approxBytes: totalBytes,
    downloadedAt: new Date().toISOString(),
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, "readwrite");
    tx.objectStore(AUDIO_STORE).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return rec;
}

export async function listOfflineAudioSurahs(): Promise<
  StoredAudioSurahPack[]
> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<StoredAudioSurahPack[]>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, "readonly");
      const req = tx.objectStore(AUDIO_STORE).getAll();
      req.onsuccess = () =>
        resolve((req.result as StoredAudioSurahPack[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteOfflineAudioPack(key: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, "readwrite");
    tx.objectStore(AUDIO_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
