export type PlatformEmailTemplateKey =
  | "welcome"
  | "payment_approved"
  | "payment_rejected"
  | "new_assignment"
  | "recitation_reviewed"
  | "session_reminder"
  | "daily_review_reminder";

export interface RenderedArabicEmail {
  subjectAr: string;
  html: string;
  text: string;
  isEssential: boolean;
}

function escapeEmailHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildArabicEmailShell(params: {
  platformNameAr: string;
  headingAr: string;
  bodyParagraphs: string[];
  ctaLabelAr?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string | null;
  isEssential: boolean;
}): { html: string; text: string } {
  const safeName = escapeEmailHtml(params.platformNameAr);
  const safeHeading = escapeEmailHtml(params.headingAr);
  const paragraphsHtml = params.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.85;color:#15346b;">${escapeEmailHtml(p)}</p>`
    )
    .join("\n");

  const ctaHtml =
    params.ctaLabelAr && params.ctaUrl
      ? `<div style="margin:24px 0 10px;text-align:center;">
          <a href="${escapeEmailHtml(params.ctaUrl)}" style="display:inline-block;background:#002057;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 28px;border-radius:999px;border:1px solid #CA8E2B;">
            ${escapeEmailHtml(params.ctaLabelAr)}
          </a>
        </div>`
      : "";

  const footerNoteHtml =
    !params.isEssential && params.unsubscribeUrl
      ? `<p style="margin:16px 0 0;font-size:12px;color:#42597a;">
          يمكنك <a href="${escapeEmailHtml(params.unsubscribeUrl)}" style="color:#8A5C12;text-decoration:underline;">إلغاء الاشتراك في رسائل التذكير</a> في أي وقت بنقرة واحدة، أو من صفحة ملفك الشخصي.
        </p>`
      : `<p style="margin:16px 0 0;font-size:12px;color:#42597a;">هذه رسالة خدمة أساسية من ${safeName}.</p>`;

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:24px;background:#f4f7fb;font-family:Tahoma,Arial,sans-serif;direction:rtl;text-align:right;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid rgba(202,142,43,0.45);border-radius:20px;overflow:hidden;">
    <tr>
      <td style="padding:20px 28px;background:#002057;color:#ffffff;border-bottom:3px solid #CA8E2B;">
        <div style="font-size:18px;font-weight:700;">${safeName}</div>
        <div style="font-size:12px;color:#e6bf73;margin-top:4px;">أكاديمية تعليم القرآن الكريم</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 16px;font-size:20px;color:#002057;">${safeHeading}</h1>
        ${paragraphsHtml}
        ${ctaHtml}
        <hr style="border:none;border-top:1px solid rgba(0,32,87,0.12);margin:24px 0 12px;" />
        ${footerNoteHtml}
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    params.platformNameAr,
    params.headingAr,
    "",
    ...params.bodyParagraphs,
    ...(params.ctaLabelAr && params.ctaUrl
      ? ["", `${params.ctaLabelAr}: ${params.ctaUrl}`]
      : []),
    ...(params.unsubscribeUrl && !params.isEssential
      ? ["", `لإلغاء رسائل التذكير: ${params.unsubscribeUrl}`]
      : []),
  ];

  return { html, text: textLines.join("\n") };
}

export function renderPlatformEmailTemplate(
  key: PlatformEmailTemplateKey,
  vars: {
    platformNameAr: string;
    appUrl: string;
    studentNameAr?: string;
    courseTitleAr?: string;
    reasonAr?: string;
    assignmentSummaryAr?: string;
    gradeLabelAr?: string;
    nextReviewDate?: string;
    sessionTitleAr?: string;
    sessionStartsAtLabel?: string;
    dueCount?: number;
    unsubscribeUrl?: string | null;
  }
): RenderedArabicEmail {
  const baseUrl = vars.appUrl.replace(/\/+$/, "");
  const nameGreeting = vars.studentNameAr
    ? `مرحباً ${vars.studentNameAr}،`
    : "السلام عليكم ورحمة الله وبركاته،";

  switch (key) {
    case "welcome": {
      const subjectAr = `أهلاً بك في ${vars.platformNameAr}`;
      const built = buildArabicEmailShell({
        platformNameAr: vars.platformNameAr,
        headingAr: subjectAr,
        bodyParagraphs: [
          nameGreeting,
          `يسعدنا انضمامك إلى منصة ${vars.platformNameAr}. نسأل الله أن يجعل هذه الخطوة بدايةً مباركة مع كتاب الله تلاوةً وتدبراً وحفظاً.`,
          "يمكنك الدخول إلى لوحة الطالب أو تصفح المصحف الشريف والدورات في أي وقت.",
        ],
        ctaLabelAr: "الدخول إلى المنصة",
        ctaUrl: `${baseUrl}/dashboard`,
        isEssential: true,
      });
      return { subjectAr, ...built, isEssential: true };
    }

    case "payment_approved": {
      const subjectAr = `تم تفعيل اشتراكك في ${vars.courseTitleAr ?? "الدورة"}`;
      const built = buildArabicEmailShell({
        platformNameAr: vars.platformNameAr,
        headingAr: "تم اعتماد التحويل وتفعيل الدورة بنجاح",
        bodyParagraphs: [
          nameGreeting,
          `تمت مراجعة إيصال السداد واعتماد اشتراكك في دورة «${vars.courseTitleAr ?? "الدورة التعليمية"}».`,
          "الدورة متاحة لك الآن في لوحة الطالب.",
        ],
        ctaLabelAr: "بدء التعلم الآن",
        ctaUrl: `${baseUrl}/dashboard`,
        isEssential: true,
      });
      return { subjectAr, ...built, isEssential: true };
    }

    case "payment_rejected": {
      const subjectAr = `تحديث حول طلب الاشتراك في ${vars.courseTitleAr ?? "الدورة"}`;
      const built = buildArabicEmailShell({
        platformNameAr: vars.platformNameAr,
        headingAr: "تعذر اعتماد إيصال التحويل",
        bodyParagraphs: [
          nameGreeting,
          `نعتذر عن عدم اعتماد طلب الاشتراك في دورة «${vars.courseTitleAr ?? "الدورة"}».`,
          vars.reasonAr
            ? `السبب الموضّح من المراجع: ${vars.reasonAr}`
            : "يُرجى التواصل مع الإدارة أو إعادة التحقق من بيانات الإيصال.",
        ],
        ctaLabelAr: "مراجعة لوحة الطالب",
        ctaUrl: `${baseUrl}/dashboard`,
        isEssential: true,
      });
      return { subjectAr, ...built, isEssential: true };
    }

    case "new_assignment": {
      const subjectAr = `ورد حفظ ومراجعة جديد — ${vars.platformNameAr}`;
      const built = buildArabicEmailShell({
        platformNameAr: vars.platformNameAr,
        headingAr: "تم إسناد ورد جديد لك",
        bodyParagraphs: [
          nameGreeting,
          `أسند لك معلمك ورداً جديداً: ${vars.assignmentSummaryAr ?? "ورد مراجعة وحفظ"}.`,
          "ندعوك للاطلاع على الورد ومتابعة التلاوة عبر صفحة الحفظ والمراجعة.",
        ],
        ctaLabelAr: "فتح صفحة الحفظ",
        ctaUrl: `${baseUrl}/hifz`,
        unsubscribeUrl: vars.unsubscribeUrl,
        isEssential: false,
      });
      return { subjectAr, ...built, isEssential: false };
    }

    case "recitation_reviewed": {
      const subjectAr = `تم تقييم تلاوتك (${vars.gradeLabelAr ?? "مراجعة"}) — ${vars.platformNameAr}`;
      const built = buildArabicEmailShell({
        platformNameAr: vars.platformNameAr,
        headingAr: "وصلت ملاحظات المعلم على تلاوتك",
        bodyParagraphs: [
          nameGreeting,
          `قام معلمك بالاستماع لتلاوتك وتقييمها بتقدير: ${vars.gradeLabelAr ?? "تمت المراجعة"}.`,
          vars.nextReviewDate
            ? `موعد المراجعة القادمة المقترح: ${vars.nextReviewDate}.`
            : "يمكنك الاطلاع على التفاصيل والملاحظات في حسابك.",
        ],
        ctaLabelAr: "عرض تقييم المعلم",
        ctaUrl: `${baseUrl}/hifz`,
        unsubscribeUrl: vars.unsubscribeUrl,
        isEssential: false,
      });
      return { subjectAr, ...built, isEssential: false };
    }

    case "session_reminder": {
      const subjectAr = `تذكير بحلقة: ${vars.sessionTitleAr ?? "حلقة قرآنية"}`;
      const built = buildArabicEmailShell({
        platformNameAr: vars.platformNameAr,
        headingAr: "موعد حلقتك القرآنية اقترب",
        bodyParagraphs: [
          nameGreeting,
          `نذكّرك بموعد حلقتك «${vars.sessionTitleAr ?? "الحلقة"}» المقررة ${vars.sessionStartsAtLabel ? `في ${vars.sessionStartsAtLabel}` : "قريباً"}.`,
          "سيظهر رابط الدخول الآمن من صفحة حلقاتك قبيل بدء الموعد.",
        ],
        ctaLabelAr: "صفحة الحلقات",
        ctaUrl: `${baseUrl}/sessions`,
        unsubscribeUrl: vars.unsubscribeUrl,
        isEssential: false,
      });
      return { subjectAr, ...built, isEssential: false };
    }

    case "daily_review_reminder": {
      const subjectAr = `تذكير بمراجعتك اليومية — ${vars.platformNameAr}`;
      const countText =
        typeof vars.dueCount === "number" && vars.dueCount > 1
          ? `لديك ${vars.dueCount} أوراد مستحقة للمراجعة اليوم.`
          : "لديك ورد مستحق للمراجعة المتباعدة اليوم.";
      const built = buildArabicEmailShell({
        platformNameAr: vars.platformNameAr,
        headingAr: "حان وقت مراجعة وردك اليومي",
        bodyParagraphs: [
          nameGreeting,
          countText,
          "القليل الدائم أثبت للحفظ وأبرك في الوقت — تفضّل بمراجعة وردك بهدوء.",
        ],
        ctaLabelAr: "بدء المراجعة",
        ctaUrl: `${baseUrl}/hifz`,
        unsubscribeUrl: vars.unsubscribeUrl,
        isEssential: false,
      });
      return { subjectAr, ...built, isEssential: false };
    }
  }
}
