import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import zlib from "node:zlib";
import {
  decryptBackupBuffer,
  encryptBackupBuffer,
} from "../src/lib/security/backup-crypto";

function parseArgs(): {
  outDir: string;
  requireEncryption: boolean;
  decryptFile: string | null;
} {
  const outIdx = process.argv.indexOf("--out");
  const outArg = outIdx !== -1 ? process.argv[outIdx + 1] : undefined;
  const decryptIdx = process.argv.indexOf("--decrypt");
  const decryptArg =
    decryptIdx !== -1 ? process.argv[decryptIdx + 1] : undefined;

  return {
    outDir: outArg
      ? path.resolve(process.cwd(), outArg)
      : path.resolve(process.cwd(), ".backups"),
    requireEncryption: process.argv.includes("--require-encryption"),
    decryptFile: decryptArg ? path.resolve(process.cwd(), decryptArg) : null,
  };
}

function runDecrypt(filePath: string, passphrase: string) {
  if (!fs.existsSync(filePath)) {
    console.error(`[backup:db] Encrypted file not found: ${filePath}`);
    process.exit(1);
  }
  const encrypted = fs.readFileSync(filePath);
  const gzBytes = decryptBackupBuffer(encrypted, passphrase);
  const outPath = filePath.replace(/\.enc$/, "");
  fs.writeFileSync(outPath, gzBytes);
  console.log(`[backup:db] Decrypted to ${outPath}`);
}

function main() {
  const { outDir, requireEncryption, decryptFile } = parseArgs();
  const passphrase = process.env.BACKUP_ENCRYPTION_PASSPHRASE?.trim() ?? "";

  if (decryptFile) {
    if (!passphrase) {
      console.error(
        "[backup:db] Missing BACKUP_ENCRYPTION_PASSPHRASE for --decrypt."
      );
      process.exit(1);
    }
    runDecrypt(decryptFile, passphrase);
    return;
  }

  if (requireEncryption && !passphrase) {
    console.error(
      "[backup:db] --require-encryption is active but BACKUP_ENCRYPTION_PASSPHRASE is missing."
    );
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rawPath = path.join(outDir, `athar-db-${stamp}.sql`);
  const gzPath = `${rawPath}.gz`;
  const encPath = `${gzPath}.enc`;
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

  console.log(
    "[backup:db] Running logical Postgres backup (Note: Storage files are NOT included in pg_dump/supabase db dump)..."
  );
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
  fs.unlinkSync(rawPath);

  if (passphrase) {
    const encBytes = encryptBackupBuffer(gzBytes, passphrase);
    fs.writeFileSync(encPath, encBytes);
    console.log(
      `[backup:db] Encrypted Success: ${path.basename(encPath)} (${(encBytes.byteLength / 1024).toFixed(1)} KB, AES-256-GCM)`
    );
    return;
  }

  fs.writeFileSync(gzPath, gzBytes);
  console.warn(
    "[backup:db] WARNING: Saved unencrypted .sql.gz because BACKUP_ENCRYPTION_PASSPHRASE is not set."
  );
  console.log(
    `[backup:db] Success: ${path.basename(gzPath)} (${(gzBytes.byteLength / 1024).toFixed(1)} KB)`
  );
}

main();
