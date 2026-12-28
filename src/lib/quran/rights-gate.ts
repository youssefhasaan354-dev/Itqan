/**
 * Server-side book publishing gate & explicit confirmation helpers.
 *
 * `rights_status` is strictly ADMIN-ONLY and MUST never be returned in public
 * API payloads or rendered in public UI components.
 */

export type BookRightsStatus =
  "cleared" | "owner_decision_permission_pending" | "unknown" | "restricted";

export const PROD_UNCLEARED_CONFIRM_PHRASE =
  "أتحمل مسؤولية نشر الكتب غير المرخصة في الإنتاج";

export interface BookGateInput {
  id: string;
  isPublished: boolean;
  rightsStatus: BookRightsStatus;
}

/**
 * Determines whether a study book may be served to public readers.
 * - Preview/dev/demo: publishes every book where `is_published = true` (owner decision).
 * - Production: while `publish_uncleared_books_in_production` is OFF (default),
 *   ONLY books whose `rights_status === 'cleared'` are visible.
 *   `restricted` and `unknown` are ALWAYS hidden in production unless explicitly cleared.
 */
export function isBookPubliclyVisible(params: {
  book: BookGateInput;
  isProductionEnv: boolean;
  publishUnclearedInProduction: boolean;
}): boolean {
  const { book, isProductionEnv, publishUnclearedInProduction } = params;
  if (!book.isPublished) return false;
  if (book.rightsStatus === "restricted") return false;
  if (!isProductionEnv) return true;
  if (book.rightsStatus === "cleared") return true;
  if (
    publishUnclearedInProduction &&
    book.rightsStatus === "owner_decision_permission_pending"
  ) {
    return true;
  }
  return false;
}

export function isProductionBookGateActive(
  projectEnvironment?: string | null
): boolean {
  if (projectEnvironment === "production") return true;
  if (process.env.VERCEL_ENV === "production") return true;
  return false;
}
