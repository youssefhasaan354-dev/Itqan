import { createHmac, timingSafeEqual } from "node:crypto";

export const IMPERSONATION_COOKIE_NAME = "itqan_impersonation";
export const IMPERSONATION_TTL_SECONDS = 60 * 60; // 1 hour max window

export interface ImpersonationPayload {
  impersonatorId: string;
  targetUserId: string;
  exp: number; // Unix seconds
}

function deriveSigningKey(secret: string): Buffer {
  return createHmac("sha256", "itqan-impersonation-v1").update(secret).digest();
}

export function signImpersonationToken(
  payload: ImpersonationPayload,
  secret: string
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = createHmac("sha256", deriveSigningKey(secret))
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyImpersonationToken(
  token: string | undefined,
  secret: string,
  expectedImpersonatorId: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): ImpersonationPayload | null {
  if (!token || !secret) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = createHmac("sha256", deriveSigningKey(secret))
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<ImpersonationPayload>;

    if (
      typeof parsed.impersonatorId !== "string" ||
      typeof parsed.targetUserId !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (parsed.impersonatorId !== expectedImpersonatorId) {
      return null;
    }

    if (parsed.exp <= nowSeconds) {
      return null;
    }

    return {
      impersonatorId: parsed.impersonatorId,
      targetUserId: parsed.targetUserId,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
