import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Loads `.env.local` and `.env` into `process.env` without overriding
 * already-set shell environment variables.
 */
export function loadLocalEnv(rootDir = process.cwd()): void {
  const candidates = [".env.local", ".env"];
  for (const filename of candidates) {
    const filePath = path.join(rootDir, filename);
    if (!existsSync(filePath)) continue;

    const raw = readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const eqIndex = trimmed.indexOf("=");
      if (eqIndex <= 0) continue;

      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();

      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}
