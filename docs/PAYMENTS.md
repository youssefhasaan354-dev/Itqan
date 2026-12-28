# دليل المدفوعات وتجهيز Paymob (PAYMENTS.md)

تاريخ التحديث: 2026-12-27

تعمل الأكاديمية حالياً بوضع **«الدفع خارج الموقع»** عبر دفتر الرسوم والمدفوعات اليدوية (`/admin/fees`)، بينما يبقى علم الدفع الإلكتروني `online_payments_enabled` **مغلقاً افتراضياً (`false`)** إلى أن يتم تفعيل حساب Paymob الرسمي. لم تتم إضافة Stripe بناءً على قرار المالك.

---

## 1. النظام الحالي (المدفوعات اليدوية خارج الموقع)

- **الوحدة:** `/admin/fees` (تُدار عبر `student_fee_invoices` و`manual_fee_payments`).
- **طرق الدفع المسجلة يدوياً:** نقدي (`cash`)، محفظة إلكترونية (`wallet`)، أو تحويل بنكي (`transfer`).
- **العملات والمبالغ:** تُخزَّن حصراً كأعداد صحيحة بأصغر وحدة نقدية (قروش `EGP` — دون أي كسور عائمة `float`).
- **المزايا:** رسوم شهرية أو لدورات، خصومات، تتبع المستحق والمتأخر، إيصال قابل للطباعة (`receipt_number`)، تصدير CSV آمن ضد حقن المعادلات، وعرض الرصيد للطالب ولولي الأمر المرتبط.

---

## 2. ما تحتاجه من Paymob (مصر) قبل التفعيل

1. إنشاء حساب تاجر لدى Paymob Egypt وتفعيل وضع الاختبار (**Sandbox / Test Mode**) أولاً.
2. الحصول على القيم الأربع التالية من لوحة Paymob:
   - `API Key` (من Settings ← Account Info)
   - `Integration ID` (لمحفظة أو بطاقة اختبارية، من Developers ← Payment Integrations)
   - `iFrame ID` (من Developers ← iFrames)
   - `HMAC Secret` (من Settings ← Account Info)
3. تسجيل عنوان **Transaction Processed Callback (Webhook)** في لوحة Paymob:
   - `https://<your-domain>/api/webhooks/payments/paymob`
4. التأكد من عدم تخزين أي بيانات بطاقات على خوادم المنصة — تتم عملية الدفع بالكامل داخل صفحة Paymob المستضافة (`iframe`).

---

## 3. متغيرات البيئة المطلوبة (توضع في Vercel فقط — لا تُلتزم في Git أبداً)

| المتغير                 | الوصف                                            |
| ----------------------- | ------------------------------------------------ |
| `PAYMOB_API_KEY`        | مفتاح المصادقة من Paymob                         |
| `PAYMOB_INTEGRATION_ID` | معرّف وسيلة الدفع (Integration ID)                |
| `PAYMOB_IFRAME_ID`      | معرّف نموذج الدفع المستضاف (iFrame ID)            |
| `PAYMOB_HMAC_SECRET`    | المفتاح السري للتحقق من توقيع SHA-512 HMAC       |
| `PAYMOB_BASE_URL`       | اختياري (الافتراضي: `https://accept.paymob.com`) |

---

## 4. كيف تختبر قبل تفعيل `online_payments_enabled`

1. نفّذ اختبارات الوحدة لمحول Paymob (`computePaymobHmacSha512`، قبول التوقيع الصحيح، رفض التوقيع المعدّل، التكرار Idempotency): `pnpm test`.
2. تأكد أن مزوّد المحاكاة `mock` **ممنوع برمجياً في الإنتاج** (`src/lib/payments/mock-guard.ts` + `check-prod-safety.ts`).
3. على بيئة **Staging / Preview** فقط:
   - فعّل `online_payments_enabled = true` مؤقتاً من `/admin/settings`.
   - أضف مفاتيح Sandbox الخاصة بـ Paymob.
   - أجرِ عملية دفع اختبارية ناجحة → تأكد من وصول Webhook → التحقق من HMAC → تحوّل الطلب إلى `paid` → منح التسجيل مرة واحدة فقط.
   - أعد إرسال نفس الـ Webhook → تأكد أن النظام يتجاهله كـ `duplicate: true` بفضل `webhook_events`.
   - أرسل Webhook بتوقيع مزوّر → تأكد من رفضه برمز `401`.
   - جرّب عملية استرداد اختبارية (`refund`) وتأكد من تحديث الحالة إلى `refunded` / `partially_refunded`.
4. لا تفعّل المفاتيح الحية في الإنتاج إلا بعد نجاح جميع الاختبارات أعلاه وموافقة المالك.
