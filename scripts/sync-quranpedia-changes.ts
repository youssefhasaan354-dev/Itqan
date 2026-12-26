/**
 * Quranpedia Changes Tracker (`pnpm sources:sync-changes`)
 *
 * Queries `https://quranpedia.net/api/v1/changes?since=<YYYY-MM-DD>` (per LICENSE.md)
 * to detect any upstream corrections or newly removed copyrighted books since the last dump version.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

async function main() {
  const manifestPath = path.join(
    process.cwd(),
    "data",
    "downloads",
    "quranpedia",
    "manifest.json"
  );
  let sinceDate = "2026-12-25";
  const argSince = process.argv.find((a) => a.startsWith("--since="));
  if (argSince) {
    sinceDate = argSince.slice("--since=".length);
  } else if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      version?: string;
    };
    if (manifest.version) sinceDate = manifest.version;
  }

  const url = `https://quranpedia.net/api/v1/changes?since=${encodeURIComponent(sinceDate)}`;
  console.log(`Checking Quranpedia changes feed: ${url}`);
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} querying Quranpedia changes endpoint`);
  }
  const body = (await res.json()) as {
    changed?: unknown;
    removed?: unknown;
    meta?: { until?: string };
  };
  console.log("Changes summary:", JSON.stringify(body, null, 2).slice(0, 2000));
  if (body.meta?.until) {
    console.log(`Next sync cursor: --since=${body.meta.until}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
