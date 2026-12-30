"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isSupportedLocale, LOCALE_COOKIE_NAME } from "./config";

export async function setLocaleAction(nextLocale: string): Promise<{
  ok: boolean;
  locale?: string;
}> {
  if (!isSupportedLocale(nextLocale)) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE_NAME, nextLocale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/", "layout");
  return { ok: true, locale: nextLocale };
}
