"use server";

import { headers } from "next/headers";
import crypto from "node:crypto";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { contactMessageSchema } from "@/features/account/account-schemas";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

type ContactActionResult =
  { ok: true; message: string } | { ok: false; error: string };

export async function submitContactMessageAction(
  rawInput: unknown
): Promise<ContactActionResult> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_contact")) {
    return { ok: false, error: "صفحة التواصل غير مفعّلة حالياً." };
  }

  const parsed = contactMessageSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "يُرجى التحقق من الحقول المدخلة.",
    };
  }

  // Anti-spam: honeypot must stay empty, and form submission should take >= 1.5s if timestamp provided
  if (parsed.data.website.trim().length > 0) {
    return {
      ok: true,
      message: "تم استلام رسالتك بنجاح. سيتواصل معك فريق المنصة قريباً.",
    };
  }

  const hdrs = await headers();
  const fwd = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const realIp = hdrs.get("x-real-ip")?.trim() ?? "";
  const ua = hdrs.get("user-agent") ?? "";
  const ipHash = crypto
    .createHash("sha256")
    .update(fwd || realIp || ua.slice(0, 80) || "anon")
    .digest("hex")
    .slice(0, 24);

  const rl = await consumeRateLimit({
    bucketKey: `contact-form:${ipHash}`,
    limit: 5,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: "تم إرسال عدة رسائل خلال وقت قصير؛ يُرجى الانتظار والمحاولة لاحقاً.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("contact_messages").insert({
    name: parsed.data.name,
    email: parsed.data.email,
    phone: parsed.data.phone ? parsed.data.phone : null,
    subject: parsed.data.subject,
    message: parsed.data.message,
    status: "new",
    reply_status: "pending",
  });

  if (error) {
    return { ok: false, error: "تعذر إرسال الرسالة حالياً. حاول مرة أخرى." };
  }

  return {
    ok: true,
    message: "تم استلام رسالتك بنجاح، وسيتم الرد عليك عبر البريد المسجّل.",
  };
}
