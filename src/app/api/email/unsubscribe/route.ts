import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { hashClientIpFromRequest } from "@/lib/quran/audio-security";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const tokenSchema = z
  .string()
  .trim()
  .min(20)
  .max(128)
  .regex(/^[a-f0-9]+$/i);

export async function POST(req: Request) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { ok: false, error: "الخدمة غير متاحة حالياً." },
      { status: 503 }
    );
  }

  const rl = await consumeRateLimit({
    bucketKey: `email-unsub:${hashClientIpFromRequest(req)}`,
    limit: 20,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "تم تجاوز عدد المحاولات مؤقتاً." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  const parsed = tokenSchema.safeParse(body.token ?? searchParams.get("token"));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "رمز إلغاء الاشتراك غير صالح." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: updated, error } = await admin
    .from("profiles")
    .update({ email_opt_in_reminders: false })
    .eq("email_unsubscribe_token", parsed.data)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    return NextResponse.json(
      { ok: false, error: "تعذر العثور على سجل الاشتراك المطلوب." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: "تم إيقاف رسائل التذكير البريدية بنجاح.",
  });
}
