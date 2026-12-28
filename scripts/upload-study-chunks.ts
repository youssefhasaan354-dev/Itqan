/**
 * Upload generated static study chunks & 8-riwaya bundles to Supabase Storage
 * bucket `study-chunks` with immutable 1-year Cache-Control.
 *
 * Uses SUPABASE_URL + SUPABASE_SECRET_KEY / SERVICE_ROLE_KEY from .env.local.
 * Uploads ONLY `data/generated/study-chunks/` JSON files.
 * Safe to re-run (uses upsert: true and bounded concurrency).
 */
import { createClient } from "@supabase/supabase-js";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

function walkJson(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkJson(full, out);
    else if (entry.endsWith(".json") && entry !== "build-report.json") {
      out.push(full);
    }
  }
  return out;
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local"
    );
  }
  const args = new Set(process.argv.slice(2));
  const booksOnly = args.has("--books-only");
  const riwayatOnly = args.has("--riwayat-only");
  const skipPages = args.has("--skip-pages");

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const baseDir = path.join(process.cwd(), "data", "generated", "study-chunks");
  if (!existsSync(baseDir)) {
    throw new Error(
      "Missing data/generated/study-chunks. Run build-study-chunks.ts first."
    );
  }

  let files = walkJson(baseDir);
  files = files.filter((f) => {
    const rel = path.relative(baseDir, f).replace(/\\/g, "/");
    if (booksOnly && !rel.startsWith("books/")) return false;
    if (riwayatOnly && !rel.startsWith("riwayat/")) return false;
    if (skipPages && /^riwayat\/[^/]+\/p-\d+\.json$/.test(rel)) return false;
    return true;
  });

  console.log(
    `Uploading ${files.length} JSON chunks to bucket 'study-chunks'...`
  );
  const CONCURRENCY = 16;
  let idx = 0;
  let ok = 0;
  let failed = 0;
  let totalBytes = 0;

  async function worker() {
    while (idx < files.length) {
      const i = idx++;
      const file = files[i]!;
      const rel = path.relative(baseDir, file).replace(/\\/g, "/");
      const buf = readFileSync(file);
      let attempt = 0;
      while (attempt < 3) {
        attempt++;
        const { error } = await supabase.storage
          .from("study-chunks")
          .upload(rel, buf, {
            contentType: "application/json",
            cacheControl: "31536000",
            upsert: true,
          });
        if (!error) {
          ok++;
          totalBytes += buf.length;
          break;
        }
        if (attempt >= 3) {
          failed++;
          console.error(`FAIL ${rel}: ${error.message}`);
        } else {
          await new Promise((r) => setTimeout(r, 400 * attempt));
        }
      }
      if ((ok + failed) % 200 === 0 || ok + failed === files.length) {
        console.log(
          `Progress: ${ok + failed}/${files.length} (ok=${ok}, failed=${failed}, ${(totalBytes / (1024 * 1024)).toFixed(1)} MB)`
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  if (failed > 0) {
    throw new Error(`Upload finished with ${failed} failures`);
  }
  console.log(
    `DONE: uploaded ${ok} chunks (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) to study-chunks`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
