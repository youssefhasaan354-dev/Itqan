# أثر القرآن (Athar Al-Quran) — أكاديمية تعليم القرآن الكريم

منصة تعليمية عربية (RTL-first) مبنية بـ Next.js App Router وTailwind CSS v4 وSupabase، مع التزام صارم بسلامة النص القرآني العثماني.

## المتطلبات الأساسية

- Node.js >= 22
- `pnpm` (v10+)
- `Supabase CLI v3.6.0` (متطابق مع `.github/workflows/ci.yml` و`package.json` `config.supabaseCliVersion`؛ للتطبيق البعيد والتشغيل المحلي مع Docker)

## دليل التشغيل الأول (First Run Guide)

1. **تفعيل خطاف فحص الأسرار قبل الحفظ (Pre-commit Secret Guard):**
   ```bash
   git config core.hooksPath .githooks
   ```
2. **نسخ ملف البيئة (`.env.local`) — لا يُرفع إلى Git أبداً:**
   ```bash
   cp .env.example .env.local
   ```
   أضف مفاتيح مشروع Supabase للتطوير داخل `.env.local` (يدعم كلًا من صيغة `sb_publishable_` / `sb_secret_` الجديدة وصيغة JWT التقليدية):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. **تثبيت الحزم:**
   ```bash
   pnpm install
   ```
4. **ربط مشروع Supabase وتطبيق الترحيلات (`0001`..`0042`):**

   ```bash
   npx supabase link --project-ref <PROJECT_REF>
   npx supabase db push --remote
   ```

   _(أو للتطوير المحلي عبر Docker: `npx supabase start` ثم `npx supabase db reset`)_

   <details>
   <summary>القائمة الكاملة للترحيلات (`0001` ← `0042`)</summary>

   - `0001_extensions_and_enums.sql` … `0012_audit_log_decouple_fk.sql` (الأساس، RBAC، الجداول القرآنية، التجارة، التصلب الأمني `0010`، فصل مفتاح التدقيق `0012`)
   - `0013_content_status_archived.sql` … `0017_commerce_comm_analytics_and_meeting_url.sql` (حالات المحتوى، الوسائط، الاختبارات، المدونة/CMS، الحلقات، التحليلات)
   - `0018_phase3a_enum_extensions.sql` … `0024_content_safety_review_flags.sql` (آلة حالات الدفع، محرك التعلم والشهادات، الهوية «أثر القرآن»، أمان المحتوى)
   - `0025_multi_riwaya_enums_and_permissions.sql` … `0032_prompt29_mushaf_pwa_and_edition_controls.sql` (الروايات والقراء المتعددين، وضع الإطلاق، يوتيوب وواتساب، PWA)
   - `0033_phase1_account_deletion_and_private_avatars.sql` … `0037_phase3_teacher_area_attendance.sql` (تصدير وحذف الحساب، الصور الخاصة، الحجوزات، الحفظ وحماية القاصرين، بوابة المعلم)
   - `0038_stage2_mushaf_khatma_and_bookmarks.sql` (الإشارات الملونة وخطط الختمة)
   - `0039_stage3_study_tools_and_search.sql` (التفاسير التراثية المعتمدة، الإعراب، الصرف، الغريب، أسباب النزول، القراءات، البحث بالجذر)
   - `0040_stage5_email_prefs_and_logs.sql` و`0041_stage5_fix_email_logs_policy.sql` (تفضيلات التذكير البريدي وسجل الإرسال)
   - `0042_stage6_reviews_and_monitoring.sql` (تقييمات الدورات المراجَعة `course_reviews` ورصد الأخطاء التقنية `error_events`)

   </details>

5. **تهيئة أول مشرف عام (Super Admin) — لمرة واحدة فقط:**
   > لا يتم إنشاء حساب المشرف العام أبداً عبر التسجيل العام. يرفض السكربت العمل إذا وُجد مشرف عام نشط مسبقاً.
   ```bash
   pnpm bootstrap:admin -- --email admin@yourdomain.com --password "StrongPassword123!" --name "المشرف العام"
   ```
6. **استيراد القرآن الكريم والتحقق منه:**
   > لا يُكتب أي نص قرآني يدوياً في الكود. يُجلب النص من Quran.com API v4 ويُطابق مع AlQuran Cloud عند الاستيراد، ثم يُحفظ في قاعدة البيانات مع ملف البصمة `data/quran-manifest.json`.
   ```bash
   pnpm import-quran    # استيراد + مطابقة المصدرين + طباعة تقرير المراجعة البشرية
   pnpm verify-quran    # فحص القاعدة الحية والملف المرجعي (114 / 6236 / 604 / 30)
   ```
   وللتحقق دون اتصال في بيئات CI:
   ```bash
   pnpm verify-quran -- --offline
   ```
7. **تشغيل فحوصات الجودة والأمان:**
   ```bash
   pnpm check:secrets   # التأكد من خلو الملفات المتتبعة من أي مفاتيح أو أسرار
   pnpm typecheck       # فحص TypeScript الصارم
   pnpm lint            # فحص ESLint
   pnpm test            # اختبارات الوحدة (Vitest)
   # يتطلب تشغيل اختبارات RLS تفعيل ALLOW_TEST_USERS=true في بيئة غير إنتاجية فقط:
   ALLOW_TEST_USERS=true pnpm test:rls
   pnpm build           # بناء نسخة الإنتاج
   ```
8. **تشغيل التطبيق محلياً:**
   ```bash
   pnpm dev
   ```

## تراخيص الخطوط

تُحفظ تراخيص الخطوط المستضافة محلياً في مجلد [`licenses/`](./licenses):

- `public/fonts/uthmanic-hafs.woff2`: خط مجمع الملك فهد لطباعة المصحف الشريف (`KFGQPC Uthmanic Script HAFS v1.8`)، غير معدل، موزع وفق شروط ترخيص المجمع.
- خطوط الواجهة العربية (`IBM Plex Sans Arabic` و`Reem Kufi`): مرخصة بموجب `SIL OFL 1.1`.

## النشر على Vercel + Supabase

### بيئة المعاينة الخاصة على Vercel (`preview` branch)

لمراجعة التصميم على الأجهزة الحقيقية أمام قاعدة بيانات التطوير (`itqan-dev`) دون لمس بيئة الإنتاج:

1. ادفع تغييراتك إلى فرع معاينة مخصص (مثل `preview`):
   ```bash
   git checkout -b preview
   git push -u origin preview
   ```
2. في لوحة **Vercel Project → Settings → Environment Variables**، أضف أسماء المتغيرات التالية لنطاق **Preview فقط** (لا تضعها في Production قبل يوم الإطلاق):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - _(اختيارياً عند الحاجة)_ `ALLOWED_AUDIO_HOSTS`، `CRON_SECRET`
   - لا تعيّن `NEXT_PUBLIC_APP_URL` على مستوى Preview العام؛ يشتق التطبيق عنوان المعاينة تلقائياً من `VERCEL_URL` / `VERCEL_BRANCH_URL` لضبط روابط التحويل (`auth`) وصور `OG` وخريطة الموقع `sitemap`.
3. في لوحة **Supabase Dev (`itqan-dev`) → Authentication → URL Configuration → Redirect URLs**، أضف نمط النطاق العام لمعاينات Vercel:
   - `https://*.vercel.app/**` (أو نمط المشروع المحدد `https://*-<team>.vercel.app/**` حسب اسم حسابك على Vercel).
4. **ملاحظات أمان المعاينة:**
   - تستخدم المعاينة **بيانات الاختبار** الموجودة في `itqan-dev` فقط؛ لا توجه `VERCEL_ENV=preview` إلى قاعدة الإنتاج (`site_settings.project_environment = 'production'`) ولا توجه `VERCEL_ENV=production` إلى قاعدة التطوير، وإلا يرفض حارس البناء والتشغيل (`check-prod-safety`) العملية فوراً.
   - تُضاف ترويسات `X-Robots-Tag: noindex, nofollow, noarchive` و`robots` (`noindex`) و`Disallow: /` تلقائياً على جميع نشرات المعاينة لمنع فهرستها في محركات البحث.

### بيئة الإنتاج عند الإطلاق

1. أنشئ مشروع Supabase منفصل للإنتاج وطبق عليه الترحيلات عبر `npx supabase db push --remote`.
2. شغّل `pnpm import-quran` و`pnpm verify-quran` موجهَين لقاعدة الإنتاج وراجع تقرير العينة يدوياً.
3. أضف متغيرات البيئة في إعدادات مشروع Vercel لنطاق **Production** (مع تفعيل مزود SMTP مخصص وقيمة `site_settings.project_environment = 'production'`).

## دليل التشغيل والنشر للإنتاج (Production Deployment Runbook)

1. **البيئة التجريبية أولاً (Staging / `itqan-dev` First):**
   - اختبر كل ترحيل قاعدة بيانات أولاً على مشروع التطوير/التجربة (`itqan-dev`) وشغّل `ALLOW_TEST_USERS=true pnpm test:rls` و`pnpm test:e2e`.
   - يُمنع منعاً باتاً تشغيل `test:rls` أو `seed-demo` أو `check-test-users` ضد قاعدة الإنتاج (محمية بحارس `project_environment = 'production'`).
2. **النسخ الاحتياطي قبل أي دفع ترحيلات (Backup Before Push):**
   - أنشئ نسخة احتياطية يدوية (Snapshot) من لوحة Supabase أو عبر `supabase db dump` قبل تطبيق أي ترحيل جديد على الإنتاج.
   - تأكد من تعيين `site_settings.project_environment = 'production'` على قاعدة الإنتاج.
3. **ترتيب الترحيلات المعتمد (`0001` → `0042`):**
   - طبّق الترحيلات بالترتيب التسلسلي (`pnpm exec supabase db push --remote`).
   - ملاحظة PostgreSQL: الترحيلات التي تضيف قيماً جديدة لـ `ENUM` (مثل `0013` و`0018` و`0025`) يجب أن تُنفَّذ في معاملة منفصلة عن الترحيلات التي تستخدمها (`0014` و`0019` و`0026`).
   - لاستيراد مصادر الدراسة الموثقة بعد الترحيلات، نفّذ `pnpm sources:fetch` ثم `pnpm study:import` و`pnpm sync-recitations`.
   - لاختبار التشفير ودورة استعادة صف من القاعدة على بيئة التطوير فقط: `pnpm backup:test-restore`.
4. **بوابات التحقق بعد النشر (Post-Deploy Verification):**
   - تحقق من `/api/health` وصفحة `/quran-sources` و`/courses`.
   - نفّذ `pnpm verify-quran` وتأكد من عدم وجود أي مفاتيح مسرّبة (`pnpm check:secrets`).
5. **خطة التراجع (Rollback Notes):**
   - **واجهة Next.js (Vercel):** استخدم Instant Rollback في Vercel للعودة فوراً إلى آخر نشر مستقر عند ظهور خطأ برمجي.
   - **قاعدة البيانات:** لا تحذف أو تعدّل ترحيلاً مطبَّقاً؛ أنشئ ترحيلاً تصحيحياً جديداً، أو استعد النسخة الاحتياطية المأخوذة قبل الترقية عند تغييرات المخطط الحرجة.
   - **إيقاف الطوارئ:** فعّل وضع الصيانة من `/admin/settings` إذا لزم عزل الزوار أثناء الاستعادة.

## إبقاء القاعدة نشطة والنسخ الاحتياطي (Supabase Keep-Alive & Logical Backups)

- **إيقاف الخطة المجانية في Supabase (Free-Tier Pausing):** تقوم مشاريع Supabase المجانية بإيقاف القاعدة مؤقتاً بعد ~7 أيام من عدم النشاط. لتقليل احتمالية الإيقاف على خطة Hobby:
  - تم ضبط مهمة Vercel Cron يومية (`/api/health?cron=1` محمية بـ `CRON_SECRET`) بالإضافة إلى مسار عمل GitHub Actions يومي (`.github/workflows/keep-alive.yml`).
  - **تنبيه مستودعات GitHub العامة:** قد يعطّل GitHub مهام الجدولة التلقائية (`schedule`) في المستودعات العامة بعد **60 يوماً** من انعدام النشاط البرمجي في المستودع؛ يُرجى مراجعة تبويب Actions وإعادة تفعيل الجدولة أو عمل Commit دوري.
  - **الاستعادة من الإيقاف (Resume):** عند توقف مشروع Supabase مجاني، افتح لوحة Supabase واضغط **Restore / Resume project** وانتظر دقائق حتى يعود الاتصال، أو انتقل إلى خطة **Supabase Pro** لإلغاء الإيقاف التلقائي نهائياً وضمان استمرارية الإنتاج دون انقطاع.
- **النسخ الاحتياطي المنطقي المشفَّر والاستعادة (Encrypted Backup & Restore):**
  - **تنبيه مهم:** النسخة الناتجة عن `pg_dump` / `supabase db dump` تشمل **قاعدة البيانات فقط** ولا تشمل ملفات حاويات التخزين (`Supabase Storage`: الصوتيات، الإيصالات، الصور)؛ يلزم مزامنة حاويات التخزين بشكل مستقل عند الاعتماد عليها.
  - تشغيل نسخة احتياطية فورية مشفَّرة (`AES-256-GCM` بصيغة `.sql.gz.enc`):
    ```bash
    BACKUP_DATABASE_URL="postgresql://..." BACKUP_ENCRYPTION_PASSPHRASE="<passphrase-min-16-chars>" pnpm backup:db -- --require-encryption
    ```
  - يعمل أيضاً أسبوعياً عبر `.github/workflows/backup-db.yml` ويحفظ النسخة المشفَّرة كـ Artifact خاص لمدة **7 أيام فقط** في GitHub Actions (يتطلب تعيين سري `BACKUP_DATABASE_URL` و`BACKUP_ENCRYPTION_PASSPHRASE` في أسرار المستودع).
  - **فك التشفير والاستعادة على مشروع Postgres جديد:**
    ```bash
    BACKUP_ENCRYPTION_PASSPHRASE="<passphrase>" pnpm backup:db -- --decrypt .backups/athar-db-*.sql.gz.enc
    gzip -d .backups/athar-db-*.sql.gz
    psql "$TARGET_DATABASE_URL" -f .backups/athar-db-*.sql
    ```
