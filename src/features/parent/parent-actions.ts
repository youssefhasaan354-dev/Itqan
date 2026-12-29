"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isVisibilityEnabled } from "@/config/site";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { generateVerificationCode } from "@/lib/academy/timezone";
import { writeAuditLog } from "@/lib/audit";
import {
  assertActionPermission,
  getAuthSessionContext,
} from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

function hashInviteCode(raw: string): string {
  return crypto
    .createHash("sha256")
    .update(raw.trim().toUpperCase())
    .digest("hex");
}

export async function generateParentInviteCodeAction(
  rawInput: unknown
): Promise<ActionResult<{ code: string; expiresAt: string }>> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      childId: z.string().uuid("معرّف الطالب غير صالح"),
      expiresInDays: z.coerce.number().int().min(1).max(30).default(7),
    })
    .safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة.",
    };
  }

  const rawCode = `PRNT-${generateVerificationCode(10)}`;
  const codeHash = hashInviteCode(rawCode);
  const expiresAt = new Date(
    Date.now() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("parent_invite_codes").insert({
    child_id: parsed.data.childId,
    code_hash: codeHash,
    created_by: auth.ctx.realUser.userId,
    expires_at: expiresAt,
  });

  if (error) return { ok: false, error: "تعذر توليد رمز الدعوة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "generate_parent_invite_code",
    entityType: "parent_invite_codes",
    entityId: parsed.data.childId,
    afterData: { expires_at: expiresAt },
  });

  revalidatePath("/admin/users");
  return {
    ok: true,
    data: { code: rawCode, expiresAt },
    message:
      "تم توليد رمز الدعوة أحادي الاستخدام. سلّمه لولي الأمر بأمان (لن يظهر مجدداً).",
  };
}

export async function redeemParentInviteCodeAction(
  rawCode: unknown
): Promise<ActionResult<{ childId: string }>> {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_parent_portal")) {
    return { ok: false, error: "بوابة ولي الأمر غير مفعّلة حالياً." };
  }
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parentId = ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `parent-redeem:${parentId}`,
    limit: 10,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "محاولات كثيرة. يُرجى المحاولة لاحقاً." };
  }

  const parsed = z.string().trim().min(6).max(40).safeParse(rawCode);
  if (!parsed.success) return { ok: false, error: "رمز الدعوة غير صالح." };

  const codeHash = hashInviteCode(parsed.data);
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  // Atomically consume single-use valid invite code (never consume for self-link)
  const { data: invite, error: invErr } = await admin
    .from("parent_invite_codes")
    .update({ used_by: parentId, used_at: nowIso })
    .eq("code_hash", codeHash)
    .neq("child_id", parentId)
    .is("used_at", null)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .select("id, child_id")
    .maybeSingle();

  if (invErr || !invite) {
    return {
      ok: false,
      error: "الرمز غير صالح أو منتهي الصلاحية أو استُخدم مسبقاً.",
    };
  }

  if (invite.child_id === parentId) {
    return { ok: false, error: "لا يمكن ربط الحساب بنفسه." };
  }

  const { error: linkErr } = await admin.from("parent_child_links").upsert(
    {
      parent_id: parentId,
      child_id: invite.child_id,
      status: "approved",
      approved_at: nowIso,
      revoked_at: null,
      notes: "linked via single-use invite code",
    },
    { onConflict: "parent_id,child_id" }
  );

  if (linkErr) return { ok: false, error: "تعذر إتمام ربط الحساب." };

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "redeem_parent_invite_code",
    entityType: "parent_child_links",
    entityId: invite.child_id,
    afterData: {
      parent_id: parentId,
      child_id: invite.child_id,
      status: "approved",
    },
  });

  revalidatePath("/parent");
  revalidatePath(`/admin/users/${invite.child_id}`);
  return {
    ok: true,
    data: { childId: invite.child_id },
    message: "تم ربط حساب الطالب بنجاح.",
  };
}

export async function adminSetParentLinkStatusAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      parentId: z.string().uuid(),
      childId: z.string().uuid(),
      status: z.enum(["approved", "revoked"]),
      notes: z.string().trim().max(300).optional().default(""),
    })
    .safeParse(rawInput);

  if (!parsed.success || parsed.data.parentId === parsed.data.childId) {
    return { ok: false, error: "بيانات الربط غير صالحة." };
  }

  const nowIso = new Date().toISOString();
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("parent_child_links").upsert(
    {
      parent_id: parsed.data.parentId,
      child_id: parsed.data.childId,
      status: parsed.data.status,
      approved_by:
        parsed.data.status === "approved" ? auth.ctx.realUser.userId : null,
      approved_at: parsed.data.status === "approved" ? nowIso : null,
      revoked_by:
        parsed.data.status === "revoked" ? auth.ctx.realUser.userId : null,
      revoked_at: parsed.data.status === "revoked" ? nowIso : null,
      notes: parsed.data.notes || null,
    },
    { onConflict: "parent_id,child_id" }
  );

  if (error) return { ok: false, error: "تعذر تحديث حالة ربط ولي الأمر." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: `parent_link_${parsed.data.status}`,
    entityType: "parent_child_links",
    entityId: parsed.data.childId,
    afterData: parsed.data,
  });

  revalidatePath("/parent");
  revalidatePath(`/admin/users/${parsed.data.childId}`);
  return {
    ok: true,
    data: undefined,
    message:
      parsed.data.status === "approved"
        ? "تم اعتماد ربط ولي الأمر."
        : "تم إلغاء ربط ولي الأمر.",
  };
}
