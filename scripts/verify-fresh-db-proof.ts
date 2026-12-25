import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./env-loader";
import {
  upsertAyahsBatch,
  upsertLegacyReciterWithAudio,
  upsertSurahsBatch,
  type AyahUpsertRow,
  type SurahUpsertRow,
} from "../src/lib/quran/import-helpers";
import { syncMultiRiwayaRecitations } from "../src/lib/quran/sync-recitations";
import type { Database } from "../src/lib/supabase/types";

function buildFixtureSurahs(): SurahUpsertRow[] {
  return [
    {
      number: 1,
      name_ar: "الفاتحة",
      name_uthmani: "الفاتحة",
      name_en: "Al-Fatihah",
      revelation_place: "makkah",
      ayah_count: 7,
      bismillah_pre: false,
      page_start: 1,
      page_end: 1,
    },
    {
      number: 112,
      name_ar: "الإخلاص",
      name_uthmani: "الإخلاص",
      name_en: "Al-Ikhlas",
      revelation_place: "makkah",
      ayah_count: 4,
      bismillah_pre: true,
      page_start: 604,
      page_end: 604,
    },
  ];
}

function buildFixtureAyahs(): AyahUpsertRow[] {
  const fatihaTexts = [
    "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ",
    "ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ",
    "ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ",
    "مَـٰلِكِ يَوْمِ ٱلدِّينِ",
    "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ",
    "ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ",
    "صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّالِّينَ",
  ];
  const ikhlasTexts = [
    "قُلْ هُوَ ٱللَّهُ أَحَدٌ",
    "ٱللَّهُ ٱلصَّمَدُ",
    "لَمْ يَلِدْ وَلَمْ يُولَدْ",
    "وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ",
  ];

  const rows: AyahUpsertRow[] = [];
  fatihaTexts.forEach((text, i) => {
    const ayahNumber = i + 1;
    rows.push({
      id: ayahNumber,
      surah_number: 1,
      ayah_number: ayahNumber,
      verse_key: `1:${ayahNumber}`,
      text_uthmani: text,
      text_uthmani_tajweed: text,
      text_imlaei_simple: text,
      page: 1,
      juz: 1,
      hizb: 1,
      rub_el_hizb: 1,
      sajdah: null,
      words_meta: [],
    });
  });

  ikhlasTexts.forEach((text, i) => {
    const ayahNumber = i + 1;
    rows.push({
      id: 7 + ayahNumber,
      surah_number: 112,
      ayah_number: ayahNumber,
      verse_key: `112:${ayahNumber}`,
      text_uthmani: text,
      text_uthmani_tajweed: text,
      text_imlaei_simple: text,
      page: 604,
      juz: 30,
      hizb: 60,
      rub_el_hizb: 240,
      sajdah: null,
      words_meta: [],
    });
  });

  return rows;
}

async function main() {
  loadLocalEnv();

  assert.equal(
    process.env.ALLOW_TEST_USERS,
    "true",
    "ALLOW_TEST_USERS=true must be set for fresh-DB fixture proof."
  );

  const url = (
    process.env.TEST_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
  const anonKey = (
    process.env.TEST_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  const serviceKey = (
    process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  assert.ok(url && anonKey && serviceKey, "Missing Supabase env credentials.");
  assert.notEqual(
    (process.env.APP_ENV || "").toLowerCase(),
    "production",
    "Refusing to run fresh-DB proof when APP_ENV=production."
  );
  assert.notEqual(
    (process.env.VERCEL_ENV || "").toLowerCase(),
    "production",
    "Refusing to run fresh-DB proof when VERCEL_ENV=production."
  );

  const admin = createClient<Database>(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const anon = createClient<Database>(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1) Guard: ensure target DB is NOT marked production AND starts genuinely empty
  const { data: settingsRow } = await admin
    .from("site_settings")
    .select("project_environment")
    .eq("id", 1)
    .maybeSingle();
  assert.notEqual(
    settingsRow?.project_environment,
    "production",
    "FATAL: Refusing to seed fixture into a DB marked production."
  );

  const [surahsCount, ayahsCount, recitersCount, setsCount] = await Promise.all(
    [
      admin.from("surahs").select("number", { count: "exact", head: true }),
      admin.from("ayahs").select("id", { count: "exact", head: true }),
      admin.from("reciters").select("id", { count: "exact", head: true }),
      admin
        .from("recitation_sets")
        .select("id", { count: "exact", head: true }),
    ]
  );

  assert.equal(
    surahsCount.count,
    0,
    "Expected empty surahs table on fresh DB."
  );
  assert.equal(ayahsCount.count, 0, "Expected empty ayahs table on fresh DB.");
  assert.equal(
    recitersCount.count,
    0,
    "Expected empty reciters table on fresh DB."
  );
  assert.equal(
    setsCount.count,
    0,
    "Expected empty recitation_sets table on fresh DB."
  );

  // 2) Load fixture through the EXACT shared production import functions
  const fixtureSurahs = buildFixtureSurahs();
  const fixtureAyahs = buildFixtureAyahs();
  await upsertSurahsBatch(admin, fixtureSurahs);
  await upsertAyahsBatch(admin, fixtureAyahs);

  const rec1Id = await upsertLegacyReciterWithAudio(
    admin,
    {
      slug: "fixture-reciter-word-sync",
      nameAr: "قارئ اختبار ١ (مقطع كلمات)",
      styleAr: "مرتل",
      sourceProvider: "quran_com",
      sourceId: "9001",
      audioBaseUrl: "https://verses.quran.com",
      supportsWordSync: true,
      sortOrder: 1,
    },
    fixtureAyahs.map((a) => ({
      ayahId: a.id!,
      audioUrl: `https://verses.quran.com/fixture1/${String(a.surah_number).padStart(3, "0")}${String(a.ayah_number).padStart(3, "0")}.mp3`,
      segments: [[1, 0, 500]],
    }))
  );

  const rec2Id = await upsertLegacyReciterWithAudio(
    admin,
    {
      slug: "fixture-reciter-ayah-only",
      nameAr: "قارئ اختبار ٢ (آية فقط)",
      styleAr: "مرتل",
      sourceProvider: "quran_com",
      sourceId: "9002",
      audioBaseUrl: "https://verses.quran.com",
      supportsWordSync: false,
      sortOrder: 2,
    },
    fixtureAyahs.map((a) => ({
      ayahId: a.id!,
      audioUrl: `https://verses.quran.com/fixture2/${String(a.surah_number).padStart(3, "0")}${String(a.ayah_number).padStart(3, "0")}.mp3`,
      segments: null,
    }))
  );
  assert.ok(rec1Id && rec2Id);

  // 3) Run sync-recitations TWICE and prove exact counts + 0 inserts on 2nd run
  const run1 = await syncMultiRiwayaRecitations(admin);
  assert.equal(run1.setsInserted, 2, "Run 1 should insert 2 recitation sets.");
  assert.equal(
    run1.filesInserted,
    22,
    "Run 1 should insert 22 recitation files (2 x 11)."
  );
  assert.equal(
    run1.timingsInserted,
    11,
    "Run 1 should insert 11 timing rows (reciter 1 only)."
  );
  assert.equal(run1.totalSets, 2);
  assert.equal(run1.totalFiles, 22);
  assert.equal(run1.totalTimings, 11);
  assert.equal(run1.perSetReport.length, 2);
  for (const s of run1.perSetReport) {
    assert.equal(s.filesCount, 11, `Expected 11 files for ${s.reciterNameAr}`);
    assert.equal(
      s.completeSurahsCount,
      2,
      `Expected 2 complete surahs (1 & 112) in coverage view for ${s.reciterNameAr}`
    );
  }

  const run2 = await syncMultiRiwayaRecitations(admin);
  assert.equal(run2.setsInserted, 0, "Run 2 must insert 0 sets.");
  assert.equal(run2.filesInserted, 0, "Run 2 must insert 0 files.");
  assert.equal(run2.timingsInserted, 0, "Run 2 must insert 0 timings.");
  assert.equal(run2.totalSets, 2);
  assert.equal(run2.totalFiles, 22);
  assert.equal(run2.totalTimings, 11);

  // 4) Assert public vs admin access on recitation_set_coverage_view
  const { data: hafsRiwaya } = await admin
    .from("riwayat")
    .select("id")
    .eq("slug", "hafs-an-asim")
    .maybeSingle();
  assert.ok(
    hafsRiwaya?.id,
    "Expected hafs-an-asim riwaya row from migrations."
  );

  const { data: draftSet, error: draftErr } = await admin
    .from("recitation_sets")
    .insert({
      reciter_id: rec1Id,
      riwaya_id: hafsRiwaya.id,
      title_ar: "مجموعة مسودة للاختبار",
      style: "murattal",
      granularity: "ayah_files",
      storage_provider: "supabase",
      storage_prefix: "fresh-db-draft-check",
      rights_source_text: "",
      status: "draft",
    })
    .select("id")
    .single();
  assert.ifError(draftErr);
  assert.ok(draftSet?.id);

  // Create throwaway student user to test authenticated student visibility
  const studentEmail = `freshdb.student.${Date.now()}@test.local`;
  const studentPassword = "FreshDbProofPassword!123";
  const { data: studentUserRes, error: stuErr } =
    await admin.auth.admin.createUser({
      email: studentEmail,
      password: studentPassword,
      email_confirm: true,
    });
  assert.ifError(stuErr);
  const studentUserId = studentUserRes.user!.id;

  try {
    const studentClient = createClient<Database>(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: signErr } = await studentClient.auth.signInWithPassword({
      email: studentEmail,
      password: studentPassword,
    });
    assert.ifError(signErr);

    const [anonCov, studentCov, adminCov] = await Promise.all([
      anon
        .from("recitation_set_coverage_view")
        .select("set_id, files_count, complete_surahs_count"),
      studentClient
        .from("recitation_set_coverage_view")
        .select("set_id, files_count, complete_surahs_count"),
      admin
        .from("recitation_set_coverage_view")
        .select("set_id, files_count, complete_surahs_count"),
    ]);

    assert.ifError(anonCov.error);
    assert.ifError(studentCov.error);
    assert.ifError(adminCov.error);

    assert.equal(
      anonCov.data?.length,
      2,
      "Anon should see only 2 published sets in coverage view."
    );
    assert.equal(
      anonCov.data?.some((r) => r.set_id === draftSet.id),
      false,
      "Anon MUST NOT see draft set in coverage view."
    );

    assert.equal(
      studentCov.data?.length,
      2,
      "Student should see only 2 published sets in coverage view."
    );
    assert.equal(
      studentCov.data?.some((r) => r.set_id === draftSet.id),
      false,
      "Student MUST NOT see draft set in coverage view."
    );

    assert.equal(
      adminCov.data?.length,
      3,
      "Admin (service_role) must see all 3 sets (2 published + 1 draft) in coverage view."
    );
    assert.equal(
      adminCov.data?.some((r) => r.set_id === draftSet.id),
      true,
      "Admin (service_role) must see draft set in coverage view."
    );
  } finally {
    await admin.from("recitation_sets").delete().eq("id", draftSet.id);
    await admin.auth.admin.deleteUser(studentUserId);
  }

  console.log(
    "FRESH-DB PROOF PASSED: empty DB migrations -> fixture import -> 2x sync-recitations (2 sets, 22 files, 11 timings, 0 on 2nd run) -> public vs admin coverage view ACL verified."
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
