/**
 * Shared validation for manual payment methods (Vodafone Cash, InstaPay, Bank Transfer, Fawry/Cash).
 * Ensures incomplete or placeholder payment instructions/account identifiers are rejected in admin
 * and hidden on public checkout.
 */

const PLACEHOLDER_ACCOUNT_PATTERNS: RegExp[] = [
  /^0{6,}$/,
  /^010{9}$/,
  /^EG0{10,}$/i,
  /^x{3,}/i,
  /^(todo|tbd|placeholder|example|test|demo|none|null|n\/a)$/i,
  /(itqan|athar|test|demo)@instapay/i,
  /يُحدَّث|يحدث\s*من\s*الإدارة|قيد\s*التحديث|تجريبي/i,
];

const PLACEHOLDER_INSTRUCTIONS_PATTERNS: RegExp[] = [
  /(todo|tbd|placeholder|example|lorem\s+ipsum)/i,
  /يُحدَّث\s*لاحقاً|يُضاف\s*لاحقاً|مثال\s*تجريبي|قيد\s*الإعداد/i,
];

export interface ManualMethodCandidate {
  provider: string;
  isEnabled: boolean;
  instructionsAr?: string | null;
  accountIdentifier?: string | null;
}

export function isPlaceholderPaymentValue(value: string): boolean {
  const clean = value.trim();
  if (!clean) return false;
  return (
    PLACEHOLDER_ACCOUNT_PATTERNS.some((re) => re.test(clean)) ||
    PLACEHOLDER_INSTRUCTIONS_PATTERNS.some((re) => re.test(clean))
  );
}

export function validateManualMethodCompleteness(candidate: {
  provider: string;
  isEnabled: boolean;
  instructionsAr?: string | null;
  accountIdentifier?: string | null;
}): { valid: true } | { valid: false; error: string } {
  if (candidate.provider !== "manual" || !candidate.isEnabled) {
    return { valid: true };
  }

  const instructions = (candidate.instructionsAr ?? "").trim();
  const account = (candidate.accountIdentifier ?? "").trim();

  if (instructions.length < 15) {
    return {
      valid: false,
      error:
        "لا يمكن تفعيل وسيلة الدفع اليدوية قبل كتابة تعليمات التحويل الواضحة (١٥ حرفاً على الأقل).",
    };
  }

  if (account.length < 4) {
    return {
      valid: false,
      error:
        "لا يمكن تفعيل وسيلة الدفع اليدوية قبل إدخال رقم المحفظة أو الحساب/العنوان البنكي.",
    };
  }

  if (
    isPlaceholderPaymentValue(instructions) ||
    isPlaceholderPaymentValue(account)
  ) {
    return {
      valid: false,
      error: "لا يُسمح بتفعيل وسيلة دفع ببيانات تجريبية أو افتراضية غير حقيقية.",
    };
  }

  return { valid: true };
}

export function isManualMethodReadyForCheckout(
  candidate: ManualMethodCandidate
): boolean {
  if (!candidate.isEnabled) return false;
  return validateManualMethodCompleteness(candidate).valid;
}
