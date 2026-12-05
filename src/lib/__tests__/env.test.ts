import { describe, expect, it } from "vitest";
import { publicEnvSchema, serverEnvSchema } from "@/config/env";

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
});
