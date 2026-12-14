import { describe, expect, it } from "vitest";
import { paymentMethodFormSchema } from "@/features/admin/phase3a-schemas";
import {
  CERTIFICATE_SAFE_ALPHABET,
  generateCertificateVerificationCode,
  isValidCertificateCodeFormat,
} from "@/lib/certificates/code";
import {
  isManualMethodReadyForCheckout,
  isPlaceholderPaymentValue,
  validateManualMethodCompleteness,
} from "@/lib/payments/method-validation";

describe("Security Hardening: Manual Payment Method Validation & Certificates", () => {
  it("blocks enabling a manual payment method with empty or placeholder instructions/account", () => {
    const cases = [
      {
        code: "instapay",
        provider: "manual" as const,
        nameAr: "إنستاباي",
        nameEn: "InstaPay",
        instructionsAr: "",
        accountIdentifier: "",
        isEnabled: true,
      },
      {
        code: "instapay",
        provider: "manual" as const,
        nameAr: "إنستاباي",
        nameEn: "InstaPay",
        instructionsAr: "حوّل المبلغ عبر التطبيق ثم ارفع صورة الإيصال.",
        accountIdentifier: "athar@instapay",
        isEnabled: true,
      },
      {
        code: "vodafone_cash",
        provider: "manual" as const,
        nameAr: "فودافون كاش",
        nameEn: "Vodafone Cash",
        instructionsAr: "حوّل إلى رقم المحفظة أدناه وأرفق الإيصال.",
        accountIdentifier: "01000000000",
        isEnabled: true,
      },
      {
        code: "bank_transfer",
        provider: "manual" as const,
        nameAr: "تحويل بنكي",
        nameEn: "Bank Transfer",
        instructionsAr: "حوّل قيمة الدورة إلى الحساب الموضح.",
        accountIdentifier: "EG000000000000000000000000000",
        isEnabled: true,
      },
    ];

    for (const item of cases) {
      const parsed = paymentMethodFormSchema.safeParse(item);
      expect(parsed.success).toBe(false);
      expect(isManualMethodReadyForCheckout(item)).toBe(false);
    }
  });

  it("allows saving a disabled empty manual method and hides it from checkout", () => {
    const disabledEmpty = {
      code: "fawry_cash",
      provider: "manual" as const,
      nameAr: "فوري",
      nameEn: "Fawry",
      instructionsAr: "",
      accountIdentifier: "",
      isEnabled: false,
    };

    expect(paymentMethodFormSchema.safeParse(disabledEmpty).success).toBe(true);
    expect(isManualMethodReadyForCheckout(disabledEmpty)).toBe(false);
  });

  it("allows enabling a manual method with real non-placeholder account and instructions", () => {
    const realMethod = {
      code: "instapay",
      provider: "manual" as const,
      nameAr: "إنستاباي",
      nameEn: "InstaPay",
      instructionsAr:
        "حوّل رسوم الدورة عبر تطبيق إنستاباي إلى الحساب الرسمي أدناه ثم ارفع صورة الإيصال.",
      accountIdentifier: "academy-finance@nbe.eg",
      isEnabled: true,
    };

    expect(isPlaceholderPaymentValue(realMethod.accountIdentifier)).toBe(false);
    expect(validateManualMethodCompleteness(realMethod).valid).toBe(true);
    expect(paymentMethodFormSchema.safeParse(realMethod).success).toBe(true);
    expect(isManualMethodReadyForCheckout(realMethod)).toBe(true);
  });

  it("generates unguessable >=12-char random certificate codes from safe alphabet", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const code = generateCertificateVerificationCode();
      const stripped = code.replace(/-/g, "");
      expect(stripped.length).toBeGreaterThanOrEqual(16);
      expect(isValidCertificateCodeFormat(code)).toBe(true);
      for (const ch of stripped) {
        expect(CERTIFICATE_SAFE_ALPHABET).toContain(ch);
      }
      seen.add(code);
    }
    expect(seen.size).toBe(40);
    expect(isValidCertificateCodeFormat("ITQ-123")).toBe(false);
  });
});
