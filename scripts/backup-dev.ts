import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./env-loader";

loadLocalEnv();

const REPO_ROOT = path.resolve(process.cwd());
const EXPECTED_DEV_REF = "kcyqjtbgzoiyqdgygpdb";

const BACKUP_TABLES = [
  "site_settings",
  "roles",
  "permissions",
  "role_permissions",
  "profiles",
  "pages_content",
  "pages_content_versions",
  "faqs",
  "testimonials",
  "blog_posts",
  "tracks",
  "courses",
  "course_modules",
  "lessons",
  "lesson_resources",
  "quizzes",
  "quiz_questions",
  "quiz_options",
  "enrollments",
  "lesson_progress",
  "quiz_attempts",
  "hifz_assignments",
  "hifz_memorisation_plans",
  "khatma_plans",
  "recitation_submissions",
  "guardian_consents",
  "parent_student_links",
  "live_sessions",
  "session_bookings",
  "session_attendance",
  "events",
  "event_registrations",
  "competitions",
  "competition_results",
  "teacher_applications",
  "kids_resources",
  "contact_messages",
  "notifications",
  "announcements",
  "email_templates",
  "certificates",
  "pricing_plans",
  "coupons",
  "orders",
  "payments",
  "fee_invoices",
  "manual_payment_methods",
  "media_assets",
  "study_books",
  "riwayat",
  "mushaf_editions",
  "reciters",
  "recitation_sets",
  "audit_log",
];

const STORAGE_BUCKETS = [
  "public-assets",
  "user-avatars",
  "payment-receipts",
  "teacher-cvs",
  "recitations",
  "mushaf-fonts",
  "study-chunks",
  "course-media",
  "course-resources",
];

function stampFolderName(): string {
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `athar-dev-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}-${p(now.getMinutes())}-${p(now.getSeconds())}`;
}

function resolveBackupRoot(): string {
  const outIdx = process.argv.indexOf("--out");
  const rawArg = outIdx !== -1 ? process.argv[outIdx + 1] : undefined;
  const candidate = rawArg
    ? path.resolve(rawArg)
    : path.resolve(REPO_ROOT, "..", "backups");

  const rel = path.relative(REPO_ROOT, candidate);
  if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
    throw new Error(
      `Refusing to write backup inside repository (${candidate}). Pass an external folder outside ${REPO_ROOT}.`
    );
  }
  return candidate;
}

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

async function listBucketFiles(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  bucket: string,
  prefix = ""
): Promise<Array<{ path: string; size: number; updatedAt: string | null }>> {
  const results: Array<{
    path: string;
    size: number;
    updatedAt: string | null;
  }> = [];
  const { data, error } = await admin.storage
    .from(bucket)
    .list(prefix, { limit: 1000, offset: 0 });
  if (error || !Array.isArray(data)) return results;

  for (const item of data) {
    if (!item?.name) continue;
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) {
      const nested = await listBucketFiles(admin, bucket, fullPath);
      results.push(...nested);
    } else {
      const meta = (item.metadata ?? {}) as Record<string, unknown>;
      results.push({
        path: fullPath,
        size: typeof meta.size === "number" ? meta.size : 0,
        updatedAt: typeof item.updated_at === "string" ? item.updated_at : null,
      });
    }
  }
  return results;
}

async function exportAllRows(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  table: string
): Promise<{ rows: unknown[]; skipped?: string }> {
  const allRows: unknown[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await admin
      .from(table)
      .select("*")
      .range(offset, offset + pageSize - 1);
    if (error) {
      return { rows: [], skipped: error.message };
    }
    const batch = Array.isArray(data) ? data : [];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return { rows: allRows };
}

function tryLogicalSqlDump(outDir: string): {
  ok: boolean;
  file?: string;
  note: string;
} {
  const dbUrl =
    process.env.BACKUP_DATABASE_URL?.trim() ||
    process.env.SUPABASE_DB_URL?.trim() ||
    "";
  const rawSql = path.join(outDir, "database-full.sql");

  if (dbUrl) {
    const res = spawnSync(
      "pg_dump",
      ["--no-owner", "--no-privileges", dbUrl, "-f", rawSql],
      { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" }
    );
    if (res.status === 0 && fs.existsSync(rawSql)) {
      const gz = zlib.gzipSync(fs.readFileSync(rawSql), { level: 9 });
      const gzPath = `${rawSql}.gz`;
      fs.writeFileSync(gzPath, gz);
      fs.unlinkSync(rawSql);
      return {
        ok: true,
        file: path.basename(gzPath),
        note: "pg_dump succeeded",
      };
    }
  }

  const cliArgs = dbUrl
    ? ["db", "dump", "--db-url", dbUrl, "--file", rawSql]
    : ["db", "dump", "--linked", "--file", rawSql];
  const cli = spawnSync("supabase", cliArgs, {
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
  });
  if (cli.status === 0 && fs.existsSync(rawSql)) {
    const gz = zlib.gzipSync(fs.readFileSync(rawSql), { level: 9 });
    const gzPath = `${rawSql}.gz`;
    fs.writeFileSync(gzPath, gz);
    fs.unlinkSync(rawSql);
    return {
      ok: true,
      file: path.basename(gzPath),
      note: "supabase db dump succeeded",
    };
  }

  if (fs.existsSync(rawSql)) {
    fs.unlinkSync(rawSql);
  }
  return {
    ok: false,
    note: "Full SQL dump skipped (Docker / pg_dump or BACKUP_DATABASE_URL unavailable locally); REST JSON table snapshot exported instead.",
  };
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!supabaseUrl || !serviceKey) {
    console.error(
      "[backup-dev] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local."
    );
    process.exit(1);
  }

  if (!supabaseUrl.includes(EXPECTED_DEV_REF)) {
    console.error(
      `[backup-dev] Safety guard: URL does not match itqan-dev (${EXPECTED_DEV_REF}). Aborting.`
    );
    process.exit(1);
  }

  const backupRoot = resolveBackupRoot();
  const folderName = stampFolderName();
  const outDir = path.join(backupRoot, folderName);
  fs.mkdirSync(outDir, { recursive: true });

  console.log(
    `[backup-dev] Exporting itqan-dev backup outside repo: ${outDir}`
  );

  // 1. Optional full SQL dump (when pg_dump/Docker or BACKUP_DATABASE_URL available)
  const sqlDump = tryLogicalSqlDump(outDir);
  console.log(`[backup-dev] SQL dump: ${sqlDump.note}`);

  // 2. Complete JSON snapshot of every academy/CMS/user/commerce table
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const dbSnapshotDir = path.join(outDir, "tables");
  fs.mkdirSync(dbSnapshotDir, { recursive: true });

  const tableSummary: Array<{
    table: string;
    rows: number;
    sha256: string | null;
    skipped?: string;
  }> = [];

  for (const table of BACKUP_TABLES) {
    const { rows, skipped } = await exportAllRows(admin, table);
    if (skipped) {
      tableSummary.push({ table, rows: 0, sha256: null, skipped });
      continue;
    }
    const buf = Buffer.from(JSON.stringify(rows, null, 2), "utf8");
    fs.writeFileSync(path.join(dbSnapshotDir, `${table}.json`), buf);
    tableSummary.push({ table, rows: rows.length, sha256: sha256(buf) });
  }

  // 3. Complete Storage inventory (all buckets & paths)
  const storageInventory: Record<
    string,
    Array<{ path: string; size: number; updatedAt: string | null }>
  > = {};
  let totalStorageFiles = 0;
  let totalStorageBytes = 0;

  const { data: listedBuckets } = await admin.storage.listBuckets();
  const bucketNames = Array.from(
    new Set([
      ...STORAGE_BUCKETS,
      ...(listedBuckets ?? []).map((b) => b.name).filter(Boolean),
    ])
  );

  for (const bucket of bucketNames) {
    const files = await listBucketFiles(admin, bucket);
    storageInventory[bucket] = files;
    totalStorageFiles += files.length;
    totalStorageBytes += files.reduce((sum, f) => sum + f.size, 0);
  }

  const storageBuf = Buffer.from(
    JSON.stringify(storageInventory, null, 2),
    "utf8"
  );
  fs.writeFileSync(path.join(outDir, "storage-inventory.json"), storageBuf);

  // 4. Write manifest with checksums
  const manifest = {
    createdAt: new Date().toISOString(),
    projectRef: EXPECTED_DEV_REF,
    note: "Free-plan backup for itqan-dev. Quran source tables (ayahs/surahs) are reproducible via pnpm import-quran and excluded by default to keep snapshots small. NEVER commit this folder to Git.",
    sqlDump,
    tablesExported: tableSummary.filter((t) => !t.skipped).length,
    tablesSkipped: tableSummary.filter((t) => t.skipped),
    totalRows: tableSummary.reduce((sum, t) => sum + t.rows, 0),
    storageBuckets: bucketNames.length,
    totalStorageFiles,
    totalStorageBytes,
    storageInventorySha256: sha256(storageBuf),
    tables: tableSummary,
  };

  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );

  console.log(
    `[backup-dev] Done! Exported ${manifest.tablesExported} tables (${manifest.totalRows} rows) and ${totalStorageFiles} storage file entries (${(totalStorageBytes / (1024 * 1024)).toFixed(2)} MB catalogued).`
  );
  console.log(`[backup-dev] Manifest: ${path.join(outDir, "manifest.json")}`);
}

main().catch((err) => {
  console.error("[backup-dev] FAILED:", err);
  process.exit(1);
});
