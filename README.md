# إتقان (Itqan) — منصة تعليم القرآن الكريم وعلومه

منصة تعليمية عربية (RTL-first) مبنية بـ Next.js App Router وTailwind CSS v4 وSupabase، مع التزام صارم بسلامة النص القرآني العثماني.

## المتطلبات الأساسية

- Node.js >= 22
- `pnpm` (v10+)
- مشروع Supabase للتطوير (أو Docker مع Supabase CLI لتشغيل اختبارات RLS محلياً)

## الإعداد الأولي (Setup)

1. انسخ ملف المتغيرات البيئية:
   ```bash
   cp .env.example .env.local
   ```
2. أضف مفاتيح مشروع Supabase للتطوير داخل `.env.local` فقط (لا ترفع هذا الملف إلى Git أبداً):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. ثبّت الحزم:
   ```bash
   pnpm install
   ```

## تطبيق ترحيلات قاعدة البيانات (Supabase Migrations)

لتطبيق المخطط الكامل وسياسات الحماية (RLS) على مشروع Supabase جديد:

```bash
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push
```

أو للتطوير المحلي عبر Docker:

```bash
npx supabase start
npx supabase db reset
```

## استيراد القرآن الكريم والتحقق منه

> لا يُكتب أي نص قرآني يدوياً في الكود. يُجلب النص من Quran.com API v4 ويُطابق مع AlQuran Cloud عند الاستيراد، ثم يُحفظ في قاعدة البيانات مع ملف البصمة `data/quran-manifest.json`.

1. استيراد البيانات وبناء ملف التحقق ومراجعة التقرير البشري:
   ```bash
   pnpm import-quran
   ```
2. التحقق الصارم من سلامة قاعدة البيانات والملف المرجعي (114 سورة / 6236 آية / 604 صفحة / 30 جزء):
   ```bash
   pnpm verify-quran
   ```
3. للتحقق دون اتصال في بيئات CI:
   ```bash
   pnpm verify-quran -- --offline
   ```

## أوامر التطوير والفحص

```bash
pnpm dev           # تشغيل خادم التطوير
pnpm typecheck     # فحص TypeScript الصارم
pnpm lint          # فحص ESLint
pnpm test          # اختبارات الوحدة (Vitest)
pnpm test:rls      # اختبارات عزل الصلاحيات RLS
pnpm build         # بناء نسخة الإنتاج
```

## النشر على Vercel + Supabase

1. أنشئ مشروع Supabase منفصل للإنتاج وطبق عليه الترحيلات عبر `npx supabase db push`.
2. شغّل `pnpm import-quran` و`pnpm verify-quran` موجهَين لقاعدة الإنتاج وراجع تقرير العينة يدوياً.
3. أضف متغيرات البيئة في إعدادات مشروع Vercel (مع تفعيل مزود SMTP مخصص وبوابة Paymob عند الإطلاق).
