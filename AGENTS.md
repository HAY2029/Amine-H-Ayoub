# قواعد العمل على هذا المشروع (مهمة لكل وكيل/مساعد آلي)

هذا الملف يحدد ملفات **ممنوع** تعديلها. الغرض: حماية التظليل (مواقع الآيات على
الصفحات) وروابط الصوت بالتظليل (توقيت بداية/نهاية كل آية). أي تعديل يمسحها
يعني فقدان عمل يدوي طويل.

## 1) ملفات التظليل — ممنوع لمسها

- `boxes-dump.json`
- `ملف_التظليل/` وكل ما داخله، خصوصاً `ملف_التظليل/shading_data.json`
- `ملف_التظليل/shading_data.json.bak`
- `src/data/shading/` وكل ملفاته (`boxes-dump.json`, `timings-dump.json`, `surah-info-dump.json`, …)
- `src/data/ayahCoordinates.ts`
- أي ملف نسخة احتياطية يبدأ بـ `backups/shading-`

تعني هذه الملفات: إحداثيات مربعات التظليل، وألوانها، وأسماء الآيات داخلها.

## 2) ملفات ربط الصوت بالتظليل — ممنوع لمسها

- `src/data/ayahTimings.ts`
- `src/data/surahLink.ts`
- `src/data/surahAutoLink.ts`
- `src/data/surahInfo.ts`
- `src/data/ayahParts.ts` (أجزاء الآية داخل التظليل)
- `src/data/shading/timings-dump.json`

تعني هذه الملفات: توقيت كل آية داخل الصوت، وأزمنة أجزاء الآية، وروابط ملفات
الصوت لكل سورة.

## 3) البيانات المخزّنة — ممنوع مسحها أو إعادة تعيينها

مفاتيح `localStorage`:

- `mushaf:ayahCoordinates:v5`, `mushaf:ayahCoordinates:version`
- `mushaf:ayahTimings:v1`, `mushaf:surahLink:v1`, `mushaf:surahSegments:v1`
- `mushaf:shadingSettings:v2`, `mushaf:shadingCustomColor:v1`,
  `mushaf:shadingTheme:v1`, `mushaf:shadingOpacity:v1`, `mushaf:hideShading`
- `mushaf:shadingSnapshot:last`

مفاتيح جدول `store` على السيرفر (Supabase) التي تحمل نفس الأسماء أعلاه.

ممنوع:

- مسح أو تصفير هذه المفاتيح.
- تشغيل سكربت «إعادة بناء» أو «تصفير نسخة» على بيانات الإحداثيات أو التوقيتات.
- كتابة بيانات فارغة أو جزئية فوقها (`saveAllAyahBoxesToServer`, `saveSurahTimings`, …).
- تغيير `COORDINATES_DATA_VERSION` أو رفع نسخة جديدة من ملف بيانات أقل من
  25 صفحة / 829 مربعاً.

## 4) ملفات تحتاج إذن المستخدم أولاً

هذه ملفات أدوات تقرأ وتكتب البيانات المحمية. لا تعدّلها بدون طلبه:

- `src/pages/AudioShadingSyncPage.tsx`
- `src/pages/SurahShadingPage.tsx`
- `src/services/shadingSyncService.ts`
- `src/data/customPages.ts` (أجزاء التظليل)
- `vite.config.ts` (plugin `save-boxes-plugin`)
- `src/data/shadingGithubBackup.ts`

## 5) قبل أي حفظ أو ترحيل

1. خذ نسخة احتياطية أولاً (نسخ الملف، لا حذفه).
2. اقرأ الملف وعدّ الصفحات والمربعات قبل التغيير وبعده.
3. تحقّق أن العدد لم ينقص. إن نقص، أوقف وأبلغ المستخدم.

## 6) القاعدة المختصرة

لا تلمس التظليل ولا توقيتاته. العمل المسموح يكون في العرض والواجهة فقط، وليس
في البيانات. إن كان العمل يتطلب تعديل البيانات، اسأل المستخدم أولاً وانتظر
موافقته.
