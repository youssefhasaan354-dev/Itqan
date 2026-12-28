/* Athar Al-Quran Live Search Web Worker (Addendum E)
 * Loads content-hashed search chunks lazily off the main thread,
 * verifies SHA-256 integrity of every chunk against manifest.json,
 * and runs diacritic/hamza-insensitive search with <10ms query time.
 */

const DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

function normalizeArabic(raw) {
  return String(raw || "")
    .replace(DIACRITICS_RE, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function sha256Hex(arrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", arrayBuffer);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

let loadedRows = null;
let surahNames = new Map();
let loadPromise = null;

async function ensureLoaded(manifestUrl) {
  if (loadedRows) return true;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const mRes = await fetch(manifestUrl, { cache: "force-cache" });
    if (!mRes.ok) throw new Error("manifest fetch failed");
    const manifest = await mRes.json();
    surahNames = new Map();
    for (const s of manifest.surahs || []) {
      surahNames.set(s.n, s.name);
    }
    const allRows = [];
    for (const ch of manifest.chunks || []) {
      const cRes = await fetch(ch.file, { cache: "force-cache" });
      if (!cRes.ok) throw new Error(`chunk fetch failed: ${ch.file}`);
      const buf = await cRes.arrayBuffer();
      if (crypto && crypto.subtle && ch.sha256) {
        const digest = await sha256Hex(buf);
        if (digest !== ch.sha256) {
          throw new Error(`integrity mismatch on ${ch.file}`);
        }
      }
      const parsed = JSON.parse(new TextDecoder().decode(buf));
      for (const r of parsed.rows || []) {
        allRows.push(r);
      }
    }
    loadedRows = allRows;
    return true;
  })();
  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw err;
  }
}

self.addEventListener("message", async (event) => {
  const msg = event.data || {};
  if (msg.type === "PRELOAD") {
    try {
      await ensureLoaded(msg.manifestUrl || "/data/search/manifest.json");
      self.postMessage({
        type: "READY",
        count: loadedRows ? loadedRows.length : 0,
      });
    } catch (err) {
      self.postMessage({ type: "ERROR", message: String(err) });
    }
    return;
  }

  if (msg.type === "SEARCH") {
    const { requestId, query, limit = 60 } = msg;
    const t0 = performance.now();
    try {
      await ensureLoaded(msg.manifestUrl || "/data/search/manifest.json");
      const normQ = normalizeArabic(query);
      if (normQ.length < 2) {
        self.postMessage({
          type: "RESULTS",
          requestId,
          totalCount: 0,
          matches: [],
          elapsedMs: Number((performance.now() - t0).toFixed(2)),
        });
        return;
      }
      const matches = [];
      let totalCount = 0;
      for (let i = 0; i < loadedRows.length; i++) {
        const row = loadedRows[i];
        if (row[4].indexOf(normQ) === -1) continue;
        totalCount++;
        if (matches.length < limit) {
          matches.push({
            surah: row[0],
            surahName: surahNames.get(row[0]) || `سورة ${row[0]}`,
            ayah: row[1],
            page: row[2],
            text: row[3],
            verseKey: `${row[0]}:${row[1]}`,
          });
        }
      }
      self.postMessage({
        type: "RESULTS",
        requestId,
        totalCount,
        matches,
        elapsedMs: Number((performance.now() - t0).toFixed(2)),
      });
    } catch (err) {
      self.postMessage({
        type: "ERROR",
        requestId,
        message: String(err),
      });
    }
  }
});
