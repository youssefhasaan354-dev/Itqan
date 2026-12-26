"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { getAuthSessionContext } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import type {
  BookmarkColor,
  KhatmaPlanSummary,
} from "@/lib/quran/mushaf-helpers";

const bookmarkColorSchema = z.enum([
  "gold",
  "emerald",
  "ruby",
  "sapphire",
  "amber",
]);

const toggleAyahBookmarkSchema = z.object({
  surahNumber: z.number().int().min(1).max(114),
  ayahNumber: z.number().int().min(1).max(286),
  mushafPage: z.number().int().min(1).max(604),
  labelAr: z.string().trim().min(1).max(120),
  color: bookmarkColorSchema.optional(),
});

const syncLastReadSchema = z.object({
  mushafPage: z.number().int().min(1).max(604),
  surahNumber: z.number().int().min(1).max(114).optional(),
  ayahNumber: z.number().int().min(1).max(286).optional(),
});

const ayahNoteSchema = z.object({
  id: z.string().uuid().optional(),
  ayahId: z.number().int().min(1).max(6236),
  bodyText: z
    .string()
    .trim()
    .min(1, "اكتب نص الملاحظة أولاً.")
    .max(2000, "تجاوزت الملاحظة الحد الأقصى."),
});

export async function toggleAyahBookmarkAction(rawInput: unknown): Promise<
  ActionResult<{
    bookmarked: boolean;
    bookmark?: {
      id: string;
      surahNumber: number;
      ayahNumber: number;
      mushafPage: number;
      labelAr: string;
      color: BookmarkColor;
    };
  }>
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لحفظ العلامات." };

  const parsed = toggleAyahBookmarkSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات العلامة المرجعية غير صالحة." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const userId = ctx.realUser.userId;
  const input = parsed.data;

  const { data: existing } = await supabase
    .from("bookmarks")
    .select("id")
    .eq("user_id", userId)
    .eq("target_type", "ayah")
    .eq("surah_number", input.surahNumber)
    .eq("ayah_number", input.ayahNumber)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("bookmarks")
      .delete()
      .eq("id", existing.id)
      .eq("user_id", userId);
    if (error) return { ok: false, error: "تعذر إزالة العلامة المرجعية." };
    revalidatePath("/mushaf");
    return {
      ok: true,
      data: { bookmarked: false },
      message: "تمت إزالة العلامة عن الآية.",
    };
  }

  const { data: created, error } = await supabase
    .from("bookmarks")
    .insert({
      user_id: userId,
      target_type: "ayah",
      surah_number: input.surahNumber,
      ayah_number: input.ayahNumber,
      mushaf_page: input.mushafPage,
      label_ar: input.labelAr,
      color: input.color ?? "gold",
    })
    .select("id, surah_number, ayah_number, mushaf_page, label_ar, color")
    .single();

  if (error || !created) {
    return { ok: false, error: "تعذر حفظ العلامة المرجعية." };
  }

  revalidatePath("/mushaf");
  return {
    ok: true,
    data: {
      bookmarked: true,
      bookmark: {
        id: created.id,
        surahNumber: created.surah_number!,
        ayahNumber: created.ayah_number!,
        mushafPage: created.mushaf_page ?? input.mushafPage,
        labelAr: created.label_ar ?? input.labelAr,
        color: (created.color as BookmarkColor) ?? "gold",
      },
    },
    message: "تم حفظ الآية في علاماتك المرجعية.",
  };
}

export async function syncMushafLastReadAction(
  rawInput: unknown
): Promise<ActionResult<{ mushafPage: number }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "غير مسجّل" };

  const parsed = syncLastReadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "رقم الصفحة غير صالح." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const userId = ctx.realUser.userId;
  const input = parsed.data;

  // Keep a single latest mushaf_page bookmark row per user
  await supabase
    .from("bookmarks")
    .delete()
    .eq("user_id", userId)
    .eq("target_type", "mushaf_page");

  const { error } = await supabase.from("bookmarks").insert({
    user_id: userId,
    target_type: "mushaf_page",
    mushaf_page: input.mushafPage,
    surah_number: input.surahNumber ?? null,
    ayah_number: input.ayahNumber ?? null,
    label_ar: `آخر قراءة: صفحة ${input.mushafPage}`,
  });

  if (error) return { ok: false, error: "تعذر مزامنة آخر قراءة." };
  return {
    ok: true,
    data: { mushafPage: input.mushafPage },
    message: "تمت مزامنة موضع القراءة.",
  };
}

export async function upsertAyahNoteAction(rawInput: unknown): Promise<
  ActionResult<{
    id: string;
    ayahId: number;
    bodyText: string;
    updatedAt: string;
  }>
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لكتابة الملاحظات." };

  const rl = await consumeRateLimit({
    bucketKey: `mushaf-note:${ctx.realUser.userId}`,
    limit: 60,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لحفظ الملاحظات حالياً." };
  }

  const parsed = ayahNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "نص الملاحظة غير صالح.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const userId = ctx.realUser.userId;
  const input = parsed.data;

  if (input.id) {
    const { data: updated, error } = await supabase
      .from("notes")
      .update({ body_text: input.bodyText })
      .eq("id", input.id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .select("id, ayah_id, body_text, updated_at")
      .maybeSingle();

    if (error || !updated) {
      return { ok: false, error: "تعذر تحديث الملاحظة." };
    }
    return {
      ok: true,
      data: {
        id: updated.id,
        ayahId: updated.ayah_id ?? input.ayahId,
        bodyText: updated.body_text,
        updatedAt: updated.updated_at,
      },
      message: "تم تحديث الملاحظة.",
    };
  }

  const { data: created, error } = await supabase
    .from("notes")
    .insert({
      user_id: userId,
      ayah_id: input.ayahId,
      body_text: input.bodyText,
    })
    .select("id, ayah_id, body_text, updated_at")
    .single();

  if (error || !created) {
    return { ok: false, error: "تعذر حفظ الملاحظة." };
  }

  return {
    ok: true,
    data: {
      id: created.id,
      ayahId: created.ayah_id ?? input.ayahId,
      bodyText: created.body_text,
      updatedAt: created.updated_at,
    },
    message: "تم حفظ الملاحظة على الآية.",
  };
}

export async function deleteAyahNoteAction(
  noteId: string
): Promise<ActionResult<null>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const valid = z.string().uuid().safeParse(noteId);
  if (!valid.success) return { ok: false, error: "معرّف الملاحظة غير صالح." };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { error } = await supabase
    .from("notes")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", valid.data)
    .eq("user_id", ctx.realUser.userId);

  if (error) return { ok: false, error: "تعذر حذف الملاحظة." };
  return { ok: true, data: null, message: "تم حذف الملاحظة." };
}

export async function updatePreferredReciterAction(
  reciterId: string
): Promise<ActionResult<null>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: true, data: null, message: "" };

  const valid = z.string().uuid().safeParse(reciterId);
  if (!valid.success) return { ok: false, error: "معرّف القارئ غير صالح." };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  await supabase
    .from("profiles")
    .update({ preferred_reciter_id: valid.data })
    .eq("id", ctx.realUser.userId);

  return { ok: true, data: null, message: "" };
}

const updateBookmarkColorSchema = z.object({
  bookmarkId: z.string().uuid(),
  color: bookmarkColorSchema,
});

export async function updateBookmarkColorAction(
  rawInput: unknown
): Promise<ActionResult<{ bookmarkId: string; color: BookmarkColor }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = updateBookmarkColorSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات لون العلامة غير صالحة." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { data, error } = await supabase
    .from("bookmarks")
    .update({ color: parsed.data.color })
    .eq("id", parsed.data.bookmarkId)
    .eq("user_id", ctx.realUser.userId)
    .eq("target_type", "ayah")
    .select("id, color")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: "تعذر تحديث لون العلامة." };
  }

  revalidatePath("/mushaf");
  return {
    ok: true,
    data: { bookmarkId: data.id, color: data.color as BookmarkColor },
    message: "تم تحديث لون العلامة المرجعية.",
  };
}

const createKhatmaSchema = z.object({
  titleAr: z
    .string()
    .trim()
    .min(2, "أدخل اسماً للختمة (حرفين على الأقل).")
    .max(80, "اسم الختمة طويل جداً."),
  targetDays: z.number().int().min(1).max(3650),
  startPage: z.number().int().min(1).max(604).default(1),
});

export async function createKhatmaPlanAction(
  rawInput: unknown
): Promise<ActionResult<KhatmaPlanSummary>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لإنشاء خطة ختمة." };

  const rl = await consumeRateLimit({
    bucketKey: `mushaf-khatma:${ctx.realUser.userId}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لإنشاء خطط الختمة." };
  }

  const parsed = createKhatmaSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات خطة الختمة غير صالحة.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { data, error } = await supabase
    .from("khatma_plans")
    .insert({
      user_id: ctx.realUser.userId,
      title_ar: parsed.data.titleAr,
      target_days: parsed.data.targetDays,
      start_page: parsed.data.startPage,
      current_page: parsed.data.startPage,
      status: "active",
    })
    .select(
      "id, title_ar, target_days, start_page, current_page, status, started_at, completed_at"
    )
    .single();

  if (error || !data) {
    return { ok: false, error: "تعذر إنشاء خطة الختمة." };
  }

  revalidatePath("/mushaf");
  return {
    ok: true,
    data: {
      id: data.id,
      titleAr: data.title_ar,
      targetDays: data.target_days,
      startPage: data.start_page,
      currentPage: data.current_page,
      status: data.status,
      startedAt: data.started_at,
      completedAt: data.completed_at,
    },
    message: "تم إنشاء خطة الختمة بنجاح.",
  };
}

const updateKhatmaProgressSchema = z.object({
  planId: z.string().uuid(),
  currentPage: z.number().int().min(1).max(604),
  status: z.enum(["active", "paused", "completed"]).optional(),
});

export async function updateKhatmaProgressAction(
  rawInput: unknown
): Promise<ActionResult<KhatmaPlanSummary>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = updateKhatmaProgressSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات تحديث الختمة غير صالحة." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const nextStatus =
    parsed.data.status ??
    (parsed.data.currentPage >= 604 ? "completed" : "active");

  const { data, error } = await supabase
    .from("khatma_plans")
    .update({
      current_page: parsed.data.currentPage,
      status: nextStatus,
      completed_at:
        nextStatus === "completed" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.planId)
    .eq("user_id", ctx.realUser.userId)
    .select(
      "id, title_ar, target_days, start_page, current_page, status, started_at, completed_at"
    )
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: "تعذر تحديث تقدم الختمة." };
  }

  revalidatePath("/mushaf");
  return {
    ok: true,
    data: {
      id: data.id,
      titleAr: data.title_ar,
      targetDays: data.target_days,
      startPage: data.start_page,
      currentPage: data.current_page,
      status: data.status,
      startedAt: data.started_at,
      completedAt: data.completed_at,
    },
    message:
      nextStatus === "completed"
        ? "تقبل الله ختمتك! تم إتمام الختمة بنجاح."
        : "تم تحديث تقدم الختمة.",
  };
}

export async function deleteKhatmaPlanAction(
  planId: string
): Promise<ActionResult<null>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const valid = z.string().uuid().safeParse(planId);
  if (!valid.success) return { ok: false, error: "معرّف الختمة غير صالح." };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { error } = await supabase
    .from("khatma_plans")
    .delete()
    .eq("id", valid.data)
    .eq("user_id", ctx.realUser.userId);

  if (error) return { ok: false, error: "تعذر حذف خطة الختمة." };
  revalidatePath("/mushaf");
  return { ok: true, data: null, message: "تم حذف خطة الختمة." };
}
