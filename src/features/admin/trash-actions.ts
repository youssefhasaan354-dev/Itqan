"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/features/admin/rbac-actions";
import {
  TRASH_ENTITY_META,
  type TrashEntityType,
} from "@/features/admin/trash-meta";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const restoreSchema = z.object({
  entityType: z.enum([
    "tracks",
    "courses",
    "modules",
    "lessons",
    "quizzes",
    "pricing_plans",
    "posts",
    "faqs",
    "testimonials",
    "course_reviews",
    "coupons",
    "payment_methods",
    "live_sessions",
    "contact_messages",
    "announcements",
    "reciters",
  ]),
  id: z.string().uuid(),
});

export async function restoreTrashItemAction(rawInput: {
  entityType: TrashEntityType;
  id: string;
}): Promise<ActionResult> {
  const parsed = restoreSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات الاستعادة غير صالحة." };
  }

  const meta = TRASH_ENTITY_META[parsed.data.entityType];
  const auth = await assertActionPermission(meta.perm);
  if (!auth.ok) return { ok: false, error: auth.error };

  const admin = createSupabaseAdminClient();
  const table = parsed.data.entityType;
  const { data: beforeRow } = await admin
    .from(table)
    .select("id, deleted_at")
    .eq("id", parsed.data.id)
    .not("deleted_at", "is", null)
    .maybeSingle();

  if (!beforeRow) {
    return { ok: false, error: "العنصر غير موجود في سلة المحذوفات." };
  }

  const { error } = await admin
    .from(table)
    .update({ deleted_at: null })
    .eq("id", parsed.data.id);

  if (error) {
    return { ok: false, error: "تعذر استعادة العنصر حالياً." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: table,
    entityId: parsed.data.id,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidatePath("/admin/trash");
  for (const p of meta.revalidate) {
    revalidatePath(p);
  }

  return {
    ok: true,
    data: undefined,
    message: `تمت استعادة (${meta.labelAr}) بنجاح.`,
  };
}
