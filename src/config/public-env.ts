import { z } from "zod";

export const optionalNonEmptyString = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z
    .string()
    .url()
    .optional()
    .default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: optionalNonEmptyString,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmptyString,
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: optionalNonEmptyString,
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export function isPreviewDeployEnv(
  env: Record<string, string | undefined> = process.env
): boolean {
  return (
    (env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV ?? "")
      .trim()
      .toLowerCase() === "preview"
  );
}

export function resolveDefaultAppUrl(
  env: Record<string, string | undefined> = process.env
): string {
  if (isPreviewDeployEnv(env)) {
    const previewHost =
      env.VERCEL_URL?.trim() ||
      env.NEXT_PUBLIC_VERCEL_URL?.trim() ||
      env.VERCEL_BRANCH_URL?.trim() ||
      env.NEXT_PUBLIC_VERCEL_BRANCH_URL?.trim();
    if (previewHost) {
      return `https://${previewHost.replace(/^https?:\/\//, "")}`;
    }
  }

  const explicit = env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit;

  const prodHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prodHost) return `https://${prodHost.replace(/^https?:\/\//, "")}`;

  const vercelHost =
    env.VERCEL_URL?.trim() ||
    env.NEXT_PUBLIC_VERCEL_URL?.trim() ||
    env.VERCEL_BRANCH_URL?.trim() ||
    env.NEXT_PUBLIC_VERCEL_BRANCH_URL?.trim();
  if (vercelHost) return `https://${vercelHost.replace(/^https?:\/\//, "")}`;

  return "http://localhost:3000";
}

export function getPublicEnv(): PublicEnv {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_APP_URL: resolveDefaultAppUrl(),
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
  });
}

export function isSupabaseConfigured(): boolean {
  const env = getPublicEnv();
  return Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getMissingSupabaseEnvVarNames(): string[] {
  const missing: string[] = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) {
    missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  if (
    typeof window === "undefined" &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  ) {
    missing.push("SUPABASE_SERVICE_ROLE_KEY");
  }
  return missing;
}

/**
 * Server-side check proving ALL 3 required Supabase env vars are set.
 * When false in production/deployed environments, public routes show the
 * branded "الموقع قيد التجهيز" coming-soon screen and admin/API fail closed.
 */
export function isDatabaseEnvReady(): boolean {
  return (
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
  );
}
