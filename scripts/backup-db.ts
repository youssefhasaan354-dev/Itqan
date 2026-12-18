import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import zlib from "node:zlib";

function parseArgs(): { outDir: string } {
  const idx = process.argv.indexOf("--out");
  const outArg = idx !== -1 ? process.argv[idx + 1] : undefined;
  if (outArg) {
    return { outDir: path.resolve(process.cwd(), outArg) };
  }
  return { outDir: path.resolve(process.cwd(), ".backups") };
}

function main() {
  const { outDir } = parseArgs();
  fs.mkdirSync(outDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rawPath = path.join(outDir, `athar-db-${stamp}.sql`);
  const gzPath = `${rawPath}.gz`;
  const dbUrl =
    process.env.BACKUP_DATABASE_URL?.trim() ||
    process.env.SUPABASE_DB_URL?.trim() ||
    "";

  if (!dbUrl && process.env.ALLOW_LINKED_BACKUP !== "true") {
    console.error(
      "Missing BACKUP_DATABASE_URL (or SUPABASE_DB_URL). Set the direct Postgres URI for backups or pass ALLOW_LINKED_BACKUP=true for the linked dev project."
    );
    process.exit(1);
  }

  const args = dbUrl
    ? ["db", "dump", "--db-url", dbUrl, "--file", rawPath]
    : ["db", "dump", "--linked", "--file", rawPath];

  console.log("[backup:db] Running logical backup via Supabase CLI...");
  const result = spawnSync("supabase", args, {
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
  });

  if (result.status !== 0 || !fs.existsSync(rawPath)) {
    const pgCheck = dbUrl
      ? spawnSync(
          "pg_dump",
          ["--no-owner", "--no-privileges", dbUrl, "-f", rawPath],
          {
            stdio: ["ignore", "pipe", "pipe"],
            encoding: "utf8",
          }
        )
      : null;
    if (!pgCheck || pgCheck.status !== 0 || !fs.existsSync(rawPath)) {
      console.error(
        "[backup:db] Logical dump failed. Verify Supabase CLI / pg_dump installation and connection credentials."
      );
      process.exit(1);
    }
  }

  const sqlBytes = fs.readFileSync(rawPath);
  const gzBytes = zlib.gzipSync(sqlBytes, { level: 9 });
  fs.writeFileSync(gzPath, gzBytes);
  fs.unlinkSync(rawPath);

  console.log(
    `[backup:db] Success: ${path.basename(gzPath)} (${(gzBytes.byteLength / 1024).toFixed(1)} KB)`
  );
}

main();
