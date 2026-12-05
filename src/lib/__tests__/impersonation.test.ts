import { describe, expect, it } from "vitest";
import {
  signImpersonationToken,
  verifyImpersonationToken,
} from "@/lib/auth/impersonation";

describe("Impersonation HMAC token", () => {
  const secret = "test-signing-secret-0123456789";

  it("signs and verifies a valid token for the matching impersonator", () => {
    const token = signImpersonationToken(
      {
        impersonatorId: "super-1",
        targetUserId: "student-1",
        exp: 2000,
      },
      secret
    );

    const verified = verifyImpersonationToken(token, secret, "super-1", 1000);
    expect(verified).toEqual({
      impersonatorId: "super-1",
      targetUserId: "student-1",
      exp: 2000,
    });
  });

  it("rejects tampered, expired, or wrong-impersonator tokens", () => {
    const token = signImpersonationToken(
      {
        impersonatorId: "super-1",
        targetUserId: "student-1",
        exp: 2000,
      },
      secret
    );

    expect(
      verifyImpersonationToken(`${token}tamper`, secret, "super-1", 1000)
    ).toBeNull();
    expect(verifyImpersonationToken(token, secret, "super-1", 2500)).toBeNull();
    expect(
      verifyImpersonationToken(token, secret, "other-admin", 1000)
    ).toBeNull();
    expect(
      verifyImpersonationToken(token, "wrong-secret", "super-1", 1000)
    ).toBeNull();
  });
});
