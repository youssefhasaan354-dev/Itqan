import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { getAuthorizedLessonMediaUrl } from "@/lib/media/signed-url";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const querySchema = z.object({
  lessonId: z.string().uuid(),
  mediaId: z.string().uuid(),
  purpose: z.enum(["video", "audio", "resource", "quiz_audio"]).optional(),
  quizId: z.string().uuid().optional(),
});

export async function GET(request: NextRequest) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const siteConfig = await getSiteConfig();
  if (
    !isVisibilityEnabled(siteConfig, "page_student_dashboard") ||
    !isVisibilityEnabled(siteConfig, "page_courses")
  ) {
    return NextResponse.json(
      { error: "الوحدة غير متاحة حالياً." },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    lessonId: searchParams.get("lessonId"),
    mediaId: searchParams.get("mediaId"),
    purpose: searchParams.get("purpose") ?? undefined,
    quizId: searchParams.get("quizId") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "معرّفات الدرس أو الوسيط غير صالحة." },
      { status: 400 }
    );
  }

  const res = await getAuthorizedLessonMediaUrl(parsed.data);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 403 });
  }

  return NextResponse.json(
    { url: res.url, expiresInSeconds: res.expiresInSeconds },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
