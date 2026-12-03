/**
 * Demo Content Seed Script (`scripts/seed-demo.ts`)
 * Every inserted record is tagged `is_demo = true` so admins can remove all
 * demo data with a single action. Contains zero AI-invented religious claims.
 */
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./env-loader";

async function main() {
  loadLocalEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local."
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const demoTracks = [
    {
      slug: "noorani-qaida",
      title_ar: "القاعدة النورانية (محتوى تجريبي)",
      subtitle_ar: "تأسيس النطق الصحيح للحروف العربية",
      sort_order: 1,
      status: "published",
      is_demo: true,
    },
    {
      slug: "tajweed",
      title_ar: "أحكام التجويد (محتوى تجريبي)",
      subtitle_ar: "المخارج والصفات وتطبيقات التلاوة",
      sort_order: 2,
      status: "published",
      is_demo: true,
    },
    {
      slug: "hifz",
      title_ar: "الحفظ والمراجعة (محتوى تجريبي)",
      subtitle_ar: "خطط متابعة أسبوعية وإشراف مباشر",
      sort_order: 3,
      status: "published",
      is_demo: true,
    },
  ];

  const { error } = await supabase
    .from("tracks")
    .upsert(demoTracks, { onConflict: "slug" });

  if (error) throw error;
  console.log("Seeded demo tracks labeled (محتوى تجريبي).");
}

main().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exit(1);
});
