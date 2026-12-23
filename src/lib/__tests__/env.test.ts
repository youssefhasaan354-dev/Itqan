import { describe, expect, it } from "vitest";
import { publicEnvSchema, serverEnvSchema } from "@/config/env";
import { isPreviewDeployEnv, resolveDefaultAppUrl } from "@/config/public-env";

describe("Environment schemas (including sb_publishable_ / sb_secret_ keys)", () => {
  it("accepts new Supabase sb_publishable_ and sb_secret_ key formats", () => {
    const samplePubKey = ["sb", "publishable", "example", "000000"].join("_");
    const sampleSecKey = ["sb", "secret", "example", "000000"].join("_");

    const pub = publicEnvSchema.parse({
      NEXT_PUBLIC_APP_URL: "https://itqan.example.com",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: samplePubKey,
    });
    expect(pub.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe(samplePubKey);

    const srv = serverEnvSchema.parse({
      NEXT_PUBLIC_APP_URL: "https://itqan.example.com",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: samplePubKey,
      SUPABASE_SERVICE_ROLE_KEY: sampleSecKey,
    });
    expect(srv.SUPABASE_SERVICE_ROLE_KEY).toBe(sampleSecKey);
  });

  it("normalizes empty optional strings to undefined", () => {
    const pub = publicEnvSchema.parse({
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "   ",
    });
    expect(pub.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(pub.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBeUndefined();
  });

  it("derives preview base URL from VERCEL_URL / VERCEL_BRANCH_URL instead of VERCEL_PROJECT_PRODUCTION_URL", () => {
    expect(isPreviewDeployEnv({ VERCEL_ENV: "preview" })).toBe(true);
    expect(isPreviewDeployEnv({ VERCEL_ENV: "production" })).toBe(false);

    expect(
      resolveDefaultAppUrl({
        VERCEL_ENV: "preview",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        VERCEL_URL: "itqan-git-preview-demo.vercel.app",
        VERCEL_BRANCH_URL: "itqan-git-preview.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "itqan-eg.vercel.app",
      })
    ).toBe("https://itqan-git-preview-demo.vercel.app");

    expect(
      resolveDefaultAppUrl({
        VERCEL_ENV: "preview",
        VERCEL_BRANCH_URL: "itqan-git-preview.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "itqan-eg.vercel.app",
      })
    ).toBe("https://itqan-git-preview.vercel.app");

    expect(
      resolveDefaultAppUrl({
        VERCEL_ENV: "production",
        VERCEL_URL: "itqan-abc123.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "athar-alquran.example.com",
      })
    ).toBe("https://athar-alquran.example.com");
  });
});
