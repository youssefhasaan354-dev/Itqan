import { z } from "zod";
import {
  getPublicEnv,
  isPreviewDeployEnv,
  isSupabaseConfigured,
  optionalNonEmptyString,
  publicEnvSchema,
  resolveDefaultAppUrl,
  type PublicEnv,
} from "./public-env";

export {
  getPublicEnv,
  isPreviewDeployEnv,
  isSupabaseConfigured,
  publicEnvSchema,
  resolveDefaultAppUrl,
  type PublicEnv,
};

export const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: optionalNonEmptyString,
  SMTP_HOST: optionalNonEmptyString,
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: optionalNonEmptyString,
  SMTP_PASS: optionalNonEmptyString,
  SMTP_FROM: optionalNonEmptyString,
  PAYMOB_API_KEY: optionalNonEmptyString,
  PAYMOB_INTEGRATION_ID: optionalNonEmptyString,
  PAYMOB_IFRAME_ID: optionalNonEmptyString,
  PAYMOB_HMAC_SECRET: optionalNonEmptyString,
  STRIPE_SECRET_KEY: optionalNonEmptyString,
  STRIPE_WEBHOOK_SECRET: optionalNonEmptyString,
  UPSTASH_REDIS_REST_URL: optionalNonEmptyString,
  UPSTASH_REDIS_REST_TOKEN: optionalNonEmptyString,
  BUNNY_STREAM_API_KEY: optionalNonEmptyString,
  BUNNY_STREAM_LIBRARY_ID: optionalNonEmptyString,
  BUNNY_STREAM_CDN_HOSTNAME: optionalNonEmptyString,
  CRON_SECRET: optionalNonEmptyString,
  ALLOWED_AUDIO_HOSTS: optionalNonEmptyString,
  AUDIO_STORAGE_PROVIDER: z
    .enum(["supabase", "r2", "bunny"])
    .optional()
    .default("supabase"),
  SUPABASE_STORAGE_MAX_FILE_SIZE_MB: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .optional()
    .default(50),
  AUDIO_STORAGE_MAX_FILE_SIZE_MB: z.coerce
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .default(200),
  R2_ACCOUNT_ID: optionalNonEmptyString,
  R2_ACCESS_KEY_ID: optionalNonEmptyString,
  R2_SECRET_ACCESS_KEY: optionalNonEmptyString,
  R2_AUDIO_BUCKET: optionalNonEmptyString,
  R2_PUBLIC_BASE_URL: optionalNonEmptyString,
  BUNNY_STORAGE_ZONE: optionalNonEmptyString,
  BUNNY_STORAGE_API_KEY: optionalNonEmptyString,
  BUNNY_AUDIO_CDN_HOSTNAME: optionalNonEmptyString,
  LESSON_SIGNED_URL_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86400)
    .optional(),
  VIDEO_SIGNED_URL_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(7200)
    .optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must never be called in client bundles.");
  }

  return serverEnvSchema.parse({
    NEXT_PUBLIC_APP_URL: resolveDefaultAppUrl(),
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT || undefined,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
    PAYMOB_API_KEY: process.env.PAYMOB_API_KEY,
    PAYMOB_INTEGRATION_ID: process.env.PAYMOB_INTEGRATION_ID,
    PAYMOB_IFRAME_ID: process.env.PAYMOB_IFRAME_ID,
    PAYMOB_HMAC_SECRET: process.env.PAYMOB_HMAC_SECRET,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    BUNNY_STREAM_API_KEY: process.env.BUNNY_STREAM_API_KEY,
    BUNNY_STREAM_LIBRARY_ID: process.env.BUNNY_STREAM_LIBRARY_ID,
    BUNNY_STREAM_CDN_HOSTNAME: process.env.BUNNY_STREAM_CDN_HOSTNAME,
    CRON_SECRET: process.env.CRON_SECRET,
    ALLOWED_AUDIO_HOSTS: process.env.ALLOWED_AUDIO_HOSTS,
    AUDIO_STORAGE_PROVIDER: process.env.AUDIO_STORAGE_PROVIDER || "supabase",
    SUPABASE_STORAGE_MAX_FILE_SIZE_MB:
      process.env.SUPABASE_STORAGE_MAX_FILE_SIZE_MB || undefined,
    AUDIO_STORAGE_MAX_FILE_SIZE_MB:
      process.env.AUDIO_STORAGE_MAX_FILE_SIZE_MB || undefined,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_AUDIO_BUCKET: process.env.R2_AUDIO_BUCKET,
    R2_PUBLIC_BASE_URL: process.env.R2_PUBLIC_BASE_URL,
    BUNNY_STORAGE_ZONE: process.env.BUNNY_STORAGE_ZONE,
    BUNNY_STORAGE_API_KEY: process.env.BUNNY_STORAGE_API_KEY,
    BUNNY_AUDIO_CDN_HOSTNAME: process.env.BUNNY_AUDIO_CDN_HOSTNAME,
    LESSON_SIGNED_URL_TTL_SECONDS:
      process.env.LESSON_SIGNED_URL_TTL_SECONDS || undefined,
    VIDEO_SIGNED_URL_TTL_SECONDS:
      process.env.VIDEO_SIGNED_URL_TTL_SECONDS || undefined,
  });
}
