import crypto from "node:crypto";

const MAGIC_HEADER = Buffer.from("ATHARBK1", "ascii");
const SALT_BYTES = 16;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const MIN_PASSPHRASE_LENGTH = 16;

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  const normalized = passphrase.trim();
  if (normalized.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(
      `Backup encryption passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`
    );
  }
  return crypto.scryptSync(normalized, salt, 32, {
    N: 16384,
    r: 8,
    p: 1,
  });
}

/**
 * Encrypts a compressed backup buffer with AES-256-GCM and a per-backup random salt + IV.
 * Binary format: ATHARBK1 (8B) | salt (16B) | iv (12B) | authTag (16B) | ciphertext
 */
export function encryptBackupBuffer(
  plaintext: Buffer,
  passphrase: string
): Buffer {
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = deriveKey(passphrase, salt);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([MAGIC_HEADER, salt, iv, authTag, encrypted]);
}

/**
 * Decrypts a `.sql.gz.enc` payload created by `encryptBackupBuffer`.
 * Fails closed on tampered header, tag mismatch, or wrong passphrase.
 */
export function decryptBackupBuffer(
  payload: Buffer,
  passphrase: string
): Buffer {
  const minLen =
    MAGIC_HEADER.byteLength + SALT_BYTES + IV_BYTES + AUTH_TAG_BYTES;
  if (payload.byteLength <= minLen) {
    throw new Error("Encrypted backup payload is truncated or invalid.");
  }

  const header = payload.subarray(0, MAGIC_HEADER.byteLength);
  if (!header.equals(MAGIC_HEADER)) {
    throw new Error("Unsupported encrypted backup header.");
  }

  let cursor = MAGIC_HEADER.byteLength;
  const salt = payload.subarray(cursor, cursor + SALT_BYTES);
  cursor += SALT_BYTES;
  const iv = payload.subarray(cursor, cursor + IV_BYTES);
  cursor += IV_BYTES;
  const authTag = payload.subarray(cursor, cursor + AUTH_TAG_BYTES);
  cursor += AUTH_TAG_BYTES;
  const ciphertext = payload.subarray(cursor);

  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
