# PROGRESS — ترقية v1.2.4

- BASE: `56aadfafc8473bc5b641620dd9999252203508cf`
- Branch: `release/v1.2.4`

## تدقيق v1.2.2 / v1.2.3 (الخطوة 1)

- [x] 1. توافق WebView القديم: `chrome61` / `es2017` عند `VITE_ANDROID_COMPAT=1` في `vite.config.ts`.
- [x] 2. حماية الإقلاع: polyfills ومعالجات `window.onerror` / `unhandledrejection` في `index.html` و`src/main.tsx` + `SupportErrorBoundary`.
- [x] 3. إزالة بوابة الترحيب الحاجبة: الدخول مباشر، و`OnboardingFlow.tsx` سليم.
- [x] 4. وضع الأداء التكيّفي: `mushaf:perfMode:v1` في `src/utils/gameFeel.ts`.
- [x] 5. عزل حالة تحميل السور: `downloadingMap[surahNumber]` في `src/data/downloadState.ts`.
- [x] 6. workflow خاص بـ Redmi A2: `.github/workflows/redmi-a2-v121.yml` موجود.

## إصلاحات v1.2.4 (الخطوة 2)

- [x] ملفات v1.2.4 الجديدة موجودة: `tauriUtils.ts`، `offlineAudioCache.ts`، `offlineDownload.ts`، `downloadEngine.ts`، `src-tauri/src/lib.rs`، `capabilities/default.json`، `capabilities/desktop.json`، `TrayWidgetView.tsx`، `sharedAudioContext.ts`.
- [x] إزالة `<QuickLaunchBar />` من `src/pages/Index.tsx` (بقيت قائمة السور مباشرة تحت مسار التشغيل).
- [x] الخادم وتسجيل الدخول:
  - `supabaseEnv.ts`: قراءة وتنظيف متغيرات البيئة (دعم `VITE_SUPABASE_ANON_KEY` أيضاً) + `supabaseConfigError()` برسائل عربية واضحة.
  - `supabase.ts`: مهلة 4 ثوانٍ مربوطة بإشارة الطلب الأصلية + وضع محلي آمن عند الفشل + تحذير عربي عند غياب الإعدادات.
  - `CloudAuthCard.tsx`: `try/catch/finally` يضمن إعادة الزر وتعرض رسالة عربية عند أي فشل.
  - `resendService.ts`: مهلة 2.5 ثانية ومعالجة أخطاء (موجودة مسبقاً).
  - `capabilities/default.json`: صلاحيات HTTP لـ Supabase والـ APIs (`*.supabase.co`، `*.hf.space`، `formsubmit.co`، `api.groq.com`، `api.alquran.cloud`، `api.github.com`، PostHog، Vercel). `csp: null` في `tauri.conf.json` يسمح بالاتصال.
- [x] رفع الإصدار إلى `1.2.4`: `package.json`، `package-lock.json`، `tauri.conf.json`، `Cargo.toml`، `Cargo.lock`، `appVersion.ts`، `.github/workflows/redmi-a2-v121.yml`.

## التحقق (الخطوة 3)

- [x] `npx tsc --noEmit`: نجح (0).
- [x] `npm run build`: نجح.
- [x] `VITE_ANDROID_COMPAT=1 npm run build`: نجح.
- [x] `npx vitest run`: 102 نجح، 2 فشل معروفان في `src/data/ayahCoordinates.test.ts` (بيانات تظليل محمية — لم تُمس).
- [x] فحص الملفات المحمية مقابل `56aadfaf`: فارغ (لا تغيير في `*boxes-dump.json` / `*ayahParts.ts` / `*ayahTimings.ts`).

## ملاحظات

- `cargo` غير موجود في PATH الافتراضي؛ متاح في `$HOME/.cargo/bin`.
- لم يُبنَ ملف Tauri/APK في هذه الجلسة (بناء الـ APK يتم في GitHub Actions).
