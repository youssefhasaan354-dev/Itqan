# قائمة التحقق قبل الإطلاق الفعلي (`GO-LIVE-CHECKLIST.md`)

تُراجع هذه القائمة وتُستوفى خطوةً بخطوة عند الانتقال من الوضع الاختباري (`MockPaymentProvider` + الدفع اليدوي) إلى بيئة الإنتاج الحقيقية.

---

## 1) قاعدة البيانات وبيئة الإنتاج (`Supabase`)

- [ ] إنشاء مشروع Supabase منفصل تماماً للإنتاج (عدم مشاركة مشروع `itqan-dev`).
- [ ] تعيين `site_settings.project_environment = 'production'` في قاعدة الإنتاج.
- [ ] أخذ نسخة احتياطية (Snapshot) قبل تطبيق الترحيلات: `0001` حتى `0019+`.
- [ ] التحقق من وجود خطط النسخ الاحتياطي اليومية الآلية (`Point-in-Time Recovery`) مفعّلة في لوحة Supabase.
- [ ] تطبيق الترحيلات على قاعدة الإنتاج الفارغة (`supabase db push --remote`) ثم استيراد القرآن الكريم والتلاوات: `pnpm import-quran` (يملأ `surahs` و`ayahs` و`reciters` و`ayah_audio` ويشغّل المزامنة المتعددة للروايات `sync_legacy_reciters_to_multi_riwaya` تلقائياً لملء `recitation_sets` و`recitation_files` و`recitation_timings`؛ ويمكن إعادة تشغيل `pnpm sync-recitations` بأمان في أي وقت). بعدها تشغيل `pnpm verify-quran` و`pnpm verify-editions`، ومراجعة عينة التقرير بشرياً (الفاتحة، آية الكرسي، الصفحة 604، آيات السجدة).
- [ ] إعادة تحميل خط `uthmanic-hafs.woff2` مباشرة من بوابة مجمع الملك فهد الرسمية (`https://fonts.qurancomplex.gov.sa`) والتحقق من ملف الترخيص (`licenses/`) كما هو موثّق في `DECISIONS.md`.
- [ ] تهيئة أول مشرف عام عبر `pnpm bootstrap:admin` (لا توجد طريقة تسجيل عامة لهذا الدور) وإضافة حساب المسؤول المالي (`finance`).

## 2) مفاتيح البوابات الحقيقية (`Paymob` / `Stripe`) وروابط `Webhook`

### Paymob (البوابة الأساسية لمصر — EGP)

- [ ] توفير المتغيرات التالية في بيئة Vercel (الإنتاج فقط، وعدم حفظها في Git):
  - `PAYMOB_API_KEY`
  - `PAYMOB_INTEGRATION_ID`
  - `PAYMOB_IFRAME_ID`
  - `PAYMOB_HMAC_SECRET`
- [ ] استبدال `PaymobStubProvider` (`src/lib/payments/providers/external-stubs.ts`) بالتنفيذ الفعلي لبوابة Paymob مع توقيع HMAC-SHA512 في `verifyWebhook`.
- [ ] ضبط رابط Webhook في لوحة Paymob:
  - `https://<YOUR_DOMAIN>/api/webhooks/payments/paymob`
- [ ] تفعيل وسيلة `paymob` من `/admin/commerce` -> **طرق الدفع**، وتعطيل `mock_gateway` فوراً في الإنتاج.
- [ ] **اختبارات Sandbox الإلزامية لـ Paymob:**
  - [ ] عملية دفع بطاقة ناجحة -> تتحول `orders.status` إلى `paid` ويُمنح التسجيل تلقائياً.
  - [ ] عملية دفع مرفوضة -> `failed` دون منح وصول للدورة.
  - [ ] إرسال نفس حدث `webhook` مرتين -> التحقق من تجاهل المكرر عبر `webhook_events` (`duplicate: true`).
  - [ ] اختبار توقيع HMAC مزوّر -> رفض بـ `401`.
  - [ ] اختبار استرداد (`refund` كامل وجزئي) من لوحة Paymob وتحديث حالة الطلب + سحب التسجيل عند الاسترداد الكامل.

### Stripe (اختياري — معطّل افتراضياً)

- [ ] عند التفعيل: ضبط `STRIPE_SECRET_KEY`، `STRIPE_WEBHOOK_SECRET`، `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
- [ ] ضبط رابط Webhook: `https://<YOUR_DOMAIN>/api/webhooks/payments/stripe`.
- [ ] تفعيل `stripe` من `/admin/commerce` -> **طرق الدفع**، وتنفيذ اختبارات البطاقة الناجحة/المرفوضة/المكررة/الاسترداد في Stripe Test Mode.

### طرق الدفع اليدوية (`vodafone_cash`, `instapay`, `bank_transfer`, `fawry_cash`)

- [ ] تحديث أرقام المحافظ، عنوان InstaPay، رقم الـ IBAN، وكود فوري في `/admin/commerce` -> **طرق الدفع**.
- [ ] التحقق من أن حاوية `payment-receipts` خاصة (`public = false`) وأن المعاينة لا تتم إلا عبر Signed URLs لمالك الإيصال أو حاملي صلاحية `commerce.read`.

## 3) البريد الإلكتروني المخصص (`SMTP`) والنطاق و`Cron`

- [ ] ضبط متغيرات SMTP المخصص (Resend / Postmark / SES) في Vercel:
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- [ ] ربط سجلات DNS للنطاق (`SPF`, `DKIM`, `DMARC`) وتحديث `NEXT_PUBLIC_APP_URL` إلى `https://<YOUR_DOMAIN>`.
- [ ] ضبط `MOCK_WEBHOOK_SECRET` **غير معرّف** في الإنتاج (لإغلاق `MockPaymentProvider` نهائياً في الإنتاج).
- [ ] ضبط `CRON_SECRET` لعمل وظيفة تنظيف الوسائط المعلقة `/api/cron/cleanup-media` ومهمة تنشيط القاعدة `/api/health?cron=1`.
- [ ] ضبط متغير `KEEP_ALIVE_URL` وأسرار `CRON_SECRET` و`BACKUP_DATABASE_URL` و`BACKUP_ENCRYPTION_PASSPHRASE` في مستودع GitHub لعمل المراقبة اليومية والنسخ الاحتياطي الأسبوعي المشفَّر (`AES-256-GCM` باحتفاظ ٧ أيام). ملاحظة: ملفات `Supabase Storage` لا تدخل ضمن `pg_dump` وتُنسخ احتياطياً بشكل مستقل.
- [ ] ضبط رقم الواتساب وقالب رسالة الاشتراك من `/admin/settings` ومراجعة **سجل الظهور والوحدات (Visibility Registry)** لإبقاء المدفوعات الإلكترونية والحلقات المباشرة معطّلة وقت الإطلاق.
- [ ] ضبط `UPSTASH_REDIS_REST_URL` و`UPSTASH_REDIS_REST_TOKEN` لتحديد المعدل الموزَّع في الإنتاج (مع استمرار Postgres RPC كبديل مغلق عند التعذر).

## 4) الأمان والتحقق النهائي قبل فتح المنصة للجمهور

- [ ] تفعيل وضع الحماية على النطاق (HTTPS إجباري + Vercel Firewall / Rate Limiting).
- [ ] التحقق من `ALLOW_TEST_USERS` غير مضبوط في بيئة الإنتاج.
- [ ] التأكد من فصل بيئة المعاينة (`VERCEL_ENV=preview` -> `itqan-dev` فقط مع `noindex`) عن بيئة الإنتاج (`VERCEL_ENV=production` -> قاعدة الإنتاج المعزولة مع `site_settings.project_environment = 'production'`).
- [ ] مراجعة الإحصائيات العامة على الصفحة الرئيسية بعد الاستيراد للتأكد من تطابقها الحقيقي مع قاعدة البيانات، واستيفاء مراجعة [`docs/owner-guide.ar.md`](./docs/owner-guide.ar.md) مع فريق الإدارة.
- [ ] التحقق من نجاح `/api/health`، `/courses`، `/mushaf` (أو `/quran-sources`)، `/orders`، `/admin/commerce` واجتياز التنقل بلوحة المفاتيح ومعالم قارئ الشاشة.
- [ ] فحص سجل التدقيق `/admin/audit-log` للتأكد من تسجيل جميع عمليات الموافقة والاسترداد والتسجيل اليدوي.

## 5) مصادر الصوت والتلاوات والنص القرآني وشروط الاستخدام

- **النص القرآني وتخطيط الصفحات:** `Quran.com API v4 (mushaf=2)` مع التحقق التلقائي أمام `AlQuran Cloud (quran-uthmani)`؛ يُرجى مراجعة شروط استخدام واجهتي `Quran.com` و`AlQuran Cloud` قبل الإطلاق التجاري وإبقاء الإسناد الموثق في التذييل وصفحة `/quran-sources`.
- **مصادر التلاوات الخارجية (`verses.quran.com`, `mirrors.quranicaudio.com`, `everyayah.com`, `audio.qurancdn.com`):**
  - [ ] مراجعة شروط الاستخدام والترخيص لكل مصدر صوتي وتوثيق الإسناد العام لكل قارئ في قاعدة البيانات وملء حقل `rights_source_text` قبل نشر أي مجموعة تلاوة.
  - [ ] **اختيار مزوّد تخزين الصوت والتكلفة والحد الأقصى لحجم الملف (`AUDIO_STORAGE_PROVIDER`):** الافتراضي `supabase` (حاوية `recitation-audio` خاصة بروابط موقّتة). **تنبيه خطة Supabase المجانية:** الحد الأقصى للملف المفرد في خطة Free هو **50 ميجابايت** (`SUPABASE_STORAGE_MAX_FILE_SIZE_MB=50` افتراضياً؛ يُمكن رفعه حتى 200 ميجابايت بعد الترقية إلى Pro). للسور الطويلة كاملةً أو التوسع بمكتبات تلاوة كبيرة دون رسوم egress، بدّل `AUDIO_STORAGE_PROVIDER` إلى `r2` (Cloudflare R2) أو `bunny` (Bunny Storage) مع ضبط `R2_PUBLIC_BASE_URL` / `BUNNY_AUDIO_CDN_HOSTNAME` و`ALLOWED_AUDIO_HOSTS` و`AUDIO_STORAGE_MAX_FILE_SIZE_MB`.
  - [ ] **التحقق البشري لكل طبعة مصحف (`mushaf_editions`):** لا يُنشر أي نص مستورد تلقائياً؛ يجب توثيق `layout_source` (اسم الطبعة الورقية وسنتها)، وفحص تقرير العينة وتعبئة `verified_by`/`verified_at` وتشغيل `pnpm verify-editions` قبل التبديل إلى `published`.
  - [ ] اعتماد التحميل الكسول (`preload="none"`) فقط عند ضغط المستخدم مع تحديد معدل طلبات `/api/mushaf/audio` لتجنب الضغط على الخوادم الخارجية.
  - [ ] في حال التوسع العالي أو الحاجة لاستقلالية البث، تجهيز مرآة أو تخزين سحابي مرخّص على CDN خاص وتحديث القائمة البيضاء في `src/lib/quran/audio-security.ts`.
  - [ ] إبقاء مراجعة خط `uthmanic-hafs.woff2` وتحميله مباشرة من بوابة مجمع الملك فهد الرسمية (`https://fonts.qurancomplex.gov.sa`) إلزامياً قبل الإطلاق.

---

## 6) قائمة الاختبار اليدوي الحي لتقدم الدروس (Real-Time Lesson Progress Manual Checklist)

يُنفَّذ هذا الفحص يدوياً بحساب طالب تجريبي في بيئة الاختبار قبل كل إطلاق رئيسي للتأكد من توافق الحفظ الفعلي مع حارس الزمن:

- [ ] **الدرس القصير (Short Lesson — مدة ٢٥–٤٠ ثانية):** فتح الدرس، الانتظار حتى تمر نبضات التقدم وتجاوز ٨٠٪ من المدة الفعلية، ثم الضغط على «تسجيل إتمام الدرس» -> يُسجَّل `completed = true` وتُمنح النقاط/الشهادة؛ ومحاولة إرسال `completed: true` فوراً عند الثانية ٠ عبر طلب مباشر تُرفض وتُسجَّل في `/admin/audit-log`.
- [ ] **الاستئناف (Resume):** مشاهدة ٦٠ ثانية من درس مدته ١٠ دقائق، إغلاق الصفحة والعودة بعد مدة حقيقية، التحقق من استئناف التشغيل عند الدقيقة ١:٠٠ واستمرار زيادة `watched_seconds` دون رفض.
- [ ] **الإرجاع للخلف (Rewind):** أثناء المشاهدة عند الدقيقة ٢:٠٠، إرجاع شريط التشغيل إلى الدقيقة ٠:٣٠ ومتابعة المشاهدة ١٥ ثانية -> يحافظ السجل على أعلى موضع موثق دون خطأ قفزة.
- [ ] **السرعة المضاعفة (`2x Speed`):** اختيار سرعة `2x` في مشغّل الدرس ومشاهدة ١٥ ثانية حقيقية -> يقبل الخادم زيادة حتى `~30s + هامش 15s` دون رفض، بينما أي ادعاء بسرعة أعلى أو حقن `playbackRate = 10` يظل محصوراً بحد `2x`.
- [ ] **تخطي الزمن/القفز المفاجئ (Skipping / Time Jump):** القفز مباشرة من الثانية ٢٠ إلى الثانية ٥٠٠ خلال أقل من ٥ ثوانٍ حقيقية -> يرفض الخادم القفزة (`suspicious_progress_jump`) ولا يعتمد إتمام الدرس، ويظهر التنبيه في `/admin/audit-log`.

---

## 7) تراخيص الخطوط، حقوق الصوتيات دون إنترنت، وإجراء إيقاف PWA الطارئ (Kill Switch)

- [ ] **ترخيص الخطوط لكل طبعة (`mushaf_editions`):** عند رفع أي خط `.woff2` جديد في `/admin/mushaf`، يجب التحقق من أن الترخيص يسمح بالاستضافة والتضمين (Webfont + Offline Cache)، وملء `font_license_text` بوضوح، وإتمام المعاينة الحية لعينة النص (`sample_verified_note`) قبل اعتماد الطبعة أو نشرها.
- [ ] **حقوق الصوتيات للتحميل دون إنترنت (`recitation_sets.offline_allowed`):** تظل جميع مجموعات التلاوة معطّلة للتحميل المحلي (`offline_allowed = false`) افتراضياً. لا يجوز تفعيل `offline_allowed = true` إلا بعد تحقق المالك صراحةً من أن ترخيص القارئ/الجهة المنتجة يسمح بحفظ الملفات الصوتية محلياً على أجهزة المستخدمين.
- [ ] **محدودية أنظمة iOS Safari:** تثبيت التطبيق على آيفون/آيباد يتم يدوياً عبر زر «المشاركة -> إضافة إلى الشاشة الرئيسية» (لا تدعم Apple واجهة `beforeinstallprompt`)، وقد يحذف نظام iOS بيانات IndexedDB/Cache تلقائياً إذا لم يُفتح التطبيق لفترات ممتدة أو عند امتلاء مساحة الجهاز.
- [ ] **إجراء إيقاف PWA الطارئ (Emergency Kill Switch Procedure):**
  1. افتح `/admin/settings` وفعّل خيار **مفتاح الإيقاف الطارئ (PWA Kill Switch)** (أو ألغِ تفعيل PWA) ثم احفظ الإعدادات.
  2. يقوم الخادم فوراً بإعادة `pwaKillSwitch: true` في `/api/pwa/config` و`RootLayout`.
  3. في الزيارة التالية لأي مستخدم (أو عند تنشيط عامل الخدمة)، ينفّذ `public/sw.js` و`PwaProvider` أمراً فورياً بـ `self.registration.unregister()` ومسح جميع حاويات `caches`.
  4. للعودة لاحقاً بعد معالجة أي مشكلة كاش، عطّل `pwaKillSwitch` من `/admin/settings` وقم بترقية `cache_version` للطبعة المعنية من `/admin/mushaf`.

---

## 8) حماية القاصرين والتسجيل الصوتي للتلاوات (`recitation_recording_legal_approved`)

- [ ] تبقى وحدة التسجيل الصوتي للتلاوات (`module_recitation_submissions` و`recitation_recording_legal_approved`) **معطّلة افتراضياً** في الإنتاج حتى يُتم المالك مراجعة النصوص القانونية لموافقة ولي الأمر (`v1.0-ar-2026-12`) وسياسة الخصوصية.
- [ ] التحقق من مدة الاحتفاظ القابلة للتعديل في `/admin/settings`: **٩٠ يوماً** بعد المراجعة و**١٨٠ يوماً** للتسجيل غير المراجَع، وعمل Cron التنظيف `/api/cron/cleanup-media` مع الحفاظ على التقدير والملاحظات المكتوبة بعد حذف الملفات الصوتية.
- [ ] تذكير: لا تُقدِّم المنصة أي تقييم آلي للتجويد بالذكاء الاصطناعي؛ جميع التلاوات تُراجَع بشرياً من المعلم فقط.

---

## 9) الشهادات (PDF)، مراجعات الدورات، التراخيص غير المؤكدة وملفات QUL

- [ ] **توليد شهادات PDF بالعربية (`/api/certificates/[code]/pdf`):** يستخدم النظام `puppeteer-core` + `@sparticuz/chromium` (`serverExternalPackages` في `next.config.ts`) لتحويل قالب HTML عربي RTL مع خطوط `IBM Plex Sans Arabic` و`Reem Kufi` ورمز QR للتحقق دون تقطيع حروف؛ تحقق من الذاكرة المخصصة للـ Serverless Function (موصى بـ 1024MB على Vercel عند تفعيل تحميل PDF) ووجود زر الطباعة كبديل دائم.
- [ ] **وحدة تقييمات الدورات (`module_course_reviews`):** معطّلة افتراضياً عند الإطلاق؛ تُفعَّل من `/admin/settings` فقط عندما يتوفر طلاب مسجلون وتُراجع تقييماتهم عبر `/admin/reviews`.
- [ ] **النسخ الاحتياطي والاستعادة:** تأكد من ضبط `BACKUP_DATABASE_URL` و`BACKUP_ENCRYPTION_PASSPHRASE` في GitHub Secrets، وأجرِ تجربة استعادة دورية على قاعدة غير إنتاجية (`pnpm backup:test-restore` على التطوير، أو استعادة `pg_dump` عبر `psql` على مشروع Postgres مستقل).
- [ ] **تنزيلات QUL التي تتطلب تسجيل دخول يدوي (`qul.tarteel.ai`):** إذا رغبت لاحقاً باستبدال خط الصفحة الموحد بخطوط الصفحات التفصيلية (`1421H / 1441H / 1405H / Tajweed QUL`)، نزّل الأرشيفات يدوياً إلى `data/downloads/qul/` بعد مراجعة ترخيص كل مورد في [`docs/DATA-SOURCES.md`](./docs/DATA-SOURCES.md) ثم نفّذ `pnpm qul:import` (التفاصيل في التقرير الختامي).
- [ ] **إعادة كتابة تاريخ Git (للمالك فقط بعد مراجعة التراخيص):** في حال الرغبة بإزالة ملفات البصمات المشتقة تاريخياً من `git` قبل إتاحة المستودع العام للجميع، نفّذ يدوياً بعد التنسيق (`git filter-repo` لا يُنفَّذ آلياً).

## 10) بوابة نشر الكتب غير المرخّصة في الإنتاج ونسخ الاستخدام دون إنترنت (Offline Revocation)

- [ ] **مفتاح `publish_uncleared_books_in_production`:** يبقى **معطّلاً (`false`)** افتراضياً في الإنتاج، بحيث لا يظهر للجمهور سوى الكتب التي تحمل `rights_status = 'cleared'`. لا يُفعَّل إلا بعبارة التأكيد الصريحة من `/admin/mushaf` مع تسجيل في `audit_log`.
- [ ] **تحذير عدم إمكانية سحب النسخ المحفوظة دون إنترنت (Offline Non-Revocability):** أي كتاب أو رواية يقوم المستخدم بحفظها على جهازه داخل `CacheStorage` (`athar-pwa-study-v1`) لا يمكن سحبها أو مسحها عن بُعد بعد تحميلها. تعطيل الكتاب في `/admin/mushaf` يمنع تحميله مستقبلاً ويزيله من الواجهة المتصلة، لكنه لا يمحو النسخ المخزَّنة سابقاً على أجهزة المستخدمين إلا عند مسح الكاش أو تفعيل `PWA Kill Switch`.
- [ ] **ملاحظات الوقفات التدبرية (`notes.json.gz`):** تبقى غير منشورة (`rights_status = 'unknown'`, `is_published = false`) لأن ملف المصدر لا يمنح ترخيص إعادة نشر من مؤلفيها الـ `806`.
- [ ] **مراجعة الروايات السبع الإضافية:** راجع أوراق العينات الـ 30 في `docs/riwayat-review/*.md` مقابل مصاحف مجمع الملك فهد الرسمية لكل رواية، واعتمد `verified_by` و`verified_at` قبل تفعيلها للجمهور.
