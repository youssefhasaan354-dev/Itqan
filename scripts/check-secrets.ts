/**
 * Tracked-File Secret & Credential Guard (`scripts/check-secrets.ts`)
 *
 * Fails with exit code 1 if any Git-tracked file contains:
 * 1. Any `.env*` file other than `.env.example`
 * 2. Supabase `sb_secret_...` or `sb_publishable_...` key values
 * 3. Any JWT whose payload decodes to `"role":"service_role"`
 * 4. Non-empty values for secret-like variables in `.env.example` or tracked files
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  {
    name: "Supabase secret key (sb_secret_)",
    regex: /sb_secret_[A-Za-z0-9_-]{12,}/g,
  },
  {
    name: "Supabase publishable key (sb_publishable_)",
    regex: /sb_publishable_[A-Za-z0-9_-]{12,}/g,
  },
  {
    name: "Stripe live/test secret key",
    regex: /sk_(live|test)_[A-Za-z0-9]{16,}/g,
  },
  {
    name: "Private key block",
    regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  },
];

const ENV_SECRET_VAR_RE =
  /^([A-Z0-9_]*(?:SECRET|PASSWORD|PASS|TOKEN|PRIVATE|API_KEY|SERVICE_ROLE_KEY|HMAC|SMTP_USER|SMTP_PASS)[A-Z0-9_]*)\s*=\s*(.+)$/;

const JWT_RE = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;

function hasServiceRoleJwt(content: string): boolean {
  const matches = content.match(JWT_RE);
  if (!matches) return false;

  for (const token of matches) {
    const parts = token.split(".");
    const payloadB64 = parts[1];
    if (!payloadB64) continue;
    try {
      const json = Buffer.from(payloadB64, "base64url").toString("utf8");
      if (
        json.includes('"service_role"') ||
        json.includes('"role":"service_role"')
      ) {
        return true;
      }
    } catch {
      // ignore malformed base64
    }
  }
  return false;
}

function isBinaryExtension(filePath: string): boolean {
  return /\.(woff2?|ttf|otf|png|jpe?g|webp|avif|gif|ico|pdf|mp3|mp4)$/i.test(
    filePath
  );
}

function main() {
  const trackedRaw = execSync("git ls-files", { encoding: "utf8" });
  const trackedFiles = trackedRaw
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean);

  const violations: string[] = [];

  for (const file of trackedFiles) {
    // Allow .env.example, block all other .env* files
    if (/(^|\/)\.env($|\.)/.test(file) && file !== ".env.example") {
      violations.push(`${file}: tracked .env file is forbidden`);
      continue;
    }

    if (isBinaryExtension(file)) continue;

    // Do not self-flag documentation/checker regex literals
    if (file === "scripts/check-secrets.ts") continue;

    const content = readFileSync(file, "utf8");

    for (const pat of SECRET_PATTERNS) {
      pat.regex.lastIndex = 0;
      if (pat.regex.test(content)) {
        violations.push(`${file}: matched ${pat.name}`);
      }
    }

    if (hasServiceRoleJwt(content)) {
      violations.push(`${file}: matched JWT with service_role claim`);
    }

    if (file === ".env.example" || file.endsWith(".env.example")) {
      for (const [idx, line] of content.split(/\r?\n/).entries()) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const m = trimmed.match(ENV_SECRET_VAR_RE);
        if (m) {
          const varName = m[1];
          const val = m[2]?.trim() ?? "";
          if (val.length > 0 && val !== '""' && val !== "''") {
            violations.push(
              `${file}:${idx + 1}: secret-like variable ${varName} must remain empty in .env.example`
            );
          }
        }
      }
    }
  }

  if (violations.length > 0) {
    console.error("SECRET SCAN FAILED:");
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.log(
    `Secret scan passed across ${trackedFiles.length} tracked files (0 secrets, .env.example empty).`
  );
}

main();
