import crypto from "node:crypto";

/**
 * Unambiguous uppercase alphanumeric safe alphabet (excludes 0/O and 1/I).
 * 32 characters => 5 bits of entropy per character.
 */
export const CERTIFICATE_SAFE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CERTIFICATE_MIN_CODE_LENGTH = 12;

/**
 * Generates an unguessable 16-character random verification code grouped as XXXX-XXXX-XXXX-XXXX
 * (80 bits of entropy via `crypto.randomInt`, zero predictable sequence or year prefix).
 */
export function generateCertificateVerificationCode(): string {
  const chars: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    const idx = crypto.randomInt(0, CERTIFICATE_SAFE_ALPHABET.length);
    chars.push(CERTIFICATE_SAFE_ALPHABET[idx]!);
  }
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}-${chars.slice(12, 16).join("")}`;
}

export function isValidCertificateCodeFormat(code: string): boolean {
  const stripped = code.trim().toUpperCase().replace(/-/g, "");
  if (stripped.length < CERTIFICATE_MIN_CODE_LENGTH) return false;
  return [...stripped].every((ch) => CERTIFICATE_SAFE_ALPHABET.includes(ch));
}
