import dns from "node:dns";

dns.setDefaultResultOrder("ipv4first");
import { createClient } from "@supabase/supabase-js";
import { syncMultiRiwayaRecitations } from "../src/lib/quran/sync-recitations";
import type { Database } from "../src/lib/supabase/types";
import { loadLocalEnv } from "./env-loader";

async function main() {
  loadLocalEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for sync-recitations."
    );
  }

  const supabase = createClient<Database>(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const result = await syncMultiRiwayaRecitations(supabase);
  console.log("\n=== MULTI-RIWAYA RECITATION SYNC REPORT ===");
  console.log(
    `Inserted now: sets=${result.setsInserted}, files=${result.filesInserted}, timings=${result.timingsInserted}`
  );
  console.log(
    `Totals synced: sets=${result.totalSets}, files=${result.totalFiles}, timings=${result.totalTimings}`
  );
  for (const r of result.perSetReport) {
    console.log(
      `- ${r.reciterNameAr} [${r.style}/${r.status}] -> files=${r.filesCount}, complete_surahs=${r.completeSurahsCount}/114, timings=${r.timingsCount}`
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
