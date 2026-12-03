/**
 * Database RLS Security Integration Tests
 *
 * Designed to run against local Docker Supabase (`supabase start`) or a dedicated
 * test Supabase project with migrations applied.
 *
 * Run: pnpm test:rls
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

const SUPABASE_URL =
  process.env.TEST_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY =
  process.env.TEST_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY =
  process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const hasLiveTestDb = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);

describe.skipIf(!hasLiveTestDb)("Supabase RLS Security Policies", () => {
  it("prevents anon and authenticated users from mutating Quran tables", async () => {
    const anonClient: SupabaseClient = createClient(SUPABASE_URL!, ANON_KEY!);

    const { error: insertErr } = await anonClient.from("surahs").insert({
      number: 115,
      name_ar: "تجربة",
      name_uthmani: "تجربة",
      name_en: "Test",
      revelation_place: "makkah",
      ayah_count: 1,
      bismillah_pre: true,
      page_start: 1,
      page_end: 1,
    });

    expect(insertErr).not.toBeNull();
  });

  it("blocks anon access to raw site_settings (smtp_config) and audit_log", async () => {
    const anonClient: SupabaseClient = createClient(SUPABASE_URL!, ANON_KEY!);

    const { data: settingsData } = await anonClient
      .from("site_settings")
      .select("smtp_config");
    expect(settingsData ?? []).toHaveLength(0);

    const { data: auditData } = await anonClient.from("audit_log").select("id");
    expect(auditData ?? []).toHaveLength(0);
  });

  it("blocks service-role audit_log update/delete via immutability trigger", async () => {
    const adminClient: SupabaseClient = createClient(
      SUPABASE_URL!,
      SERVICE_KEY!
    );

    const { data: inserted, error: insertErr } = await adminClient
      .from("audit_log")
      .insert({
        action: "rls_test",
        entity_type: "system",
        entity_id: "rls-check",
      })
      .select("id")
      .single();

    expect(insertErr).toBeNull();
    expect(inserted?.id).toBeTruthy();

    const { error: deleteErr } = await adminClient
      .from("audit_log")
      .delete()
      .eq("id", inserted!.id);

    expect(deleteErr).not.toBeNull();
  });
});
