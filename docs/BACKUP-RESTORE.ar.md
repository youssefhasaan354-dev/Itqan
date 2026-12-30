# دليل النسخ الاحتياطي والاستعادة (خطة Supabase المجانية)

هذا الدليل مخصص لأخذ نسخة احتياطية يدوية لبيئة التطوير `itqan-dev` (`kcyqjtbgzoiyqdgygpdb`) **خارج مجلد المستودع العام**.

> **تحذير أمني:** المستودع العام على GitHub مكشوف للجميع. لا تضع أي مجلد نسخ احتياطي داخل المستودع، ولا ترفع ملفات `.sql` أو `.json` أو `.gz` إلى Git أبداً.

## 1) أخذ نسخة احتياطية بأمر واحد

### على ويندوز (نقرة مزدوجة)

شغّل الملف:

```
scripts\backup-dev.bat
```

### من الطرفية (CLI)

```powershell
pnpm tsx scripts/backup-dev.ts --out ..\backups
```

### ماذا يُحفظ داخل المجلد المؤرّخ (`D:\web\backups\athar-dev-YYYY-MM-DD_HH-mm-ss\`)؟

- `database-full.sql.gz` (إن كان `pg_dump` أو Docker متاحاً مع `BACKUP_DATABASE_URL`).
- `tables/*.json`: نسخة كاملة من جميع جداول الأكاديمية، الإعدادات، المحتوى، المعلمين، الطلبات، الاختبارات، المستخدمين، وسجل التدقيق.
- `storage-inventory.json`: جرد كامل لجميع الملفات داخل كل `bucket` في Supabase Storage (المسار، الحجم، آخر تعديل). _(ملاحظة: `pg_dump` لا ينسخ ملفات Storage نفسها)._
- `manifest.json`: ملخص أعداد الصفوف وبصمات `SHA-256` للتحقق من سلامة النسخة.

_(ملاحظة: نصوص القرآن الكريم `surahs` / `ayahs` تُعاد توليدها والتحقق منها بالكامل عبر `pnpm import-quran` و`pnpm verify-quran`، لذلك لا تُثقِل ملفات JSON اليومية)._

## 2) خطوات الاستعادة

### أ) إن توفر ملف `database-full.sql.gz` (استعادة SQL كاملة)

1. فك الضغط:
   ```powershell
   gzip -d database-full.sql.gz
   ```
2. أنشئ مشروعاً أو قاعدة بيانات محلية فارغة، ثم نفّذ:
   ```powershell
   psql "postgresql://USER:PASS@HOST:5432/DBNAME" -f database-full.sql
   ```
3. تحقق من الأعداد عبر `pnpm verify-quran`.

### ب) إن توفر مجلد `tables/*.json` فقط

1. طبّق جميع الـ migrations بالترتيب على المشروع الجديد:
   ```powershell
   supabase db push
   ```
2. أعد استيراد القرآن:
   ```powershell
   pnpm import-quran
   pnpm sync-recitations
   ```
3. استعد صفوف الجداول من `tables/*.json` باستخدام مفتاح `service_role` عبر `upsert` مع تعطيل القيود المؤقتة أو بترتيب العلاقات (الإعدادات ← الأدوار ← المستخدمون ← المسارات/الدورات/الدروس ← المحتوى والطلبات).
4. أعد رفع الملفات المذكورة في `storage-inventory.json` عند الحاجة.

## 3) حالة اختبار الاستعادة المحلية

- لم يُختبر استعادة `psql`/`pg_dump` إلى قاعدة محلية في هذه البيئة لأن **`Docker` و`pg_dump` و`psql` غير مثبتة على هذا الجهاز**.
- تم التحقق من عمل أداة التصدير وتوليد `manifest.json` وبصمات `SHA-256` بنجاح (انظر التقرير).
