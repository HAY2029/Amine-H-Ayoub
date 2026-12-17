import { Apple, Smartphone, Monitor, Download } from "lucide-react";
import { openExternalUrl } from "../utils/tauriUtils";

export default function LegendaryDownloadHub() {
  const RELEASE_BASE = "https://github.com/HAY2023/Amine-H-Ayoub/releases/download/v1.1.124";

  const platforms = [
    { name: "أندرويد (APK)", icon: <Smartphone className="w-6 h-6" />, desc: "تثبيت مباشر للهواتف والأجهزة اللوحية", url: `${RELEASE_BASE}/Quran_1.1.124_Android_Mobile.apk`, color: "from-emerald-500 to-emerald-700" },
    { name: "أندرويد (AAB)", icon: <Smartphone className="w-6 h-6" />, desc: "حزمة Google Play الرسمية", url: `${RELEASE_BASE}/Quran_1.1.124_Android_Mobile.aab`, color: "from-teal-500 to-teal-700" },
    { name: "ويندوز (EXE)", icon: <Monitor className="w-6 h-6" />, desc: "برنامج سطح المكتب للكمبيوتر", url: `${RELEASE_BASE}/Quran-Amine-H-Ayoub_1.1.124_Setup.exe`, color: "from-blue-500 to-blue-700" },
    { name: "ويندوز (MSI)", icon: <Monitor className="w-6 h-6" />, desc: "حزمة Microsoft Store", url: `${RELEASE_BASE}/Quran-Amine-H-Ayoub_1.1.124_Microsoft_Store.msi`, color: "from-cyan-500 to-cyan-700" },
    { name: "آيفون وآيباد (iOS)", icon: <Apple className="w-6 h-6" />, desc: "تطبيق ويب سريع (PWA)", url: "https://amine-h-ayoub.vercel.app/", color: "from-amber-500 to-amber-700" },
  ];

  return (
    <div className="relative min-h-[80vh] flex flex-col items-center justify-center p-4 overflow-hidden bg-background" dir="rtl">
      <div className="absolute inset-0 bg-gradient-to-b from-background via-background/90 to-background z-0" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-gold/10 blur-[100px] rounded-full pointer-events-none z-0" />

      <div className="relative z-10 flex flex-col items-center gap-8 max-w-3xl mx-auto w-full py-8">
        {/* شعار المصحف والعنوان */}
        <div className="text-center space-y-3 animate-fade-in">
          <div className="mx-auto w-24 h-24 sm:w-28 sm:h-28 rounded-3xl overflow-hidden border-2 border-amber-400/50 shadow-2xl bg-gradient-to-br from-emerald-800 to-stone-900 flex items-center justify-center p-1">
            <img
              src="/pwa-512x512.png"
              onError={(e) => { (e.currentTarget as HTMLImageElement).src = "/my-photo.png"; }}
              alt="المصحف المرتل برواية ورش"
              className="w-full h-full object-cover rounded-2xl"
            />
          </div>
          <h1 className="text-3xl md:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-amber-500 via-amber-300 to-emerald-500">
            المصحف المرتل برواية ورش
          </h1>
          <p className="text-lg md:text-xl text-muted-foreground font-bold">
            القارئ الشيخ حاج أيوب أمين — متاح مجاناً دون إنترنت
          </p>
          <div className="inline-flex items-center gap-2.5 px-5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-xs sm:text-sm font-bold shadow-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            الإصدار 1.1.124 جاهز للتحميل المباشر
          </div>
        </div>

        {/* شبكة منصات التحميل المتجاوبة */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 w-full">
          {platforms.map((platform) => (
            <a
              key={platform.name}
              href={platform.url}
              onClick={(event) => { event.preventDefault(); void openExternalUrl(platform.url); }}
              className={`group flex items-center gap-3.5 p-4 rounded-2xl bg-gradient-to-br ${platform.color} text-white shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all border border-white/15 active:scale-95`}
            >
              <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                {platform.icon}
              </div>
              <div className="min-w-0 flex-1 text-right">
                <p className="font-extrabold text-sm leading-tight truncate">{platform.name}</p>
                <p className="text-[11px] text-white/85 mt-0.5 line-clamp-1">{platform.desc}</p>
              </div>
              <Download className="w-4 h-4 text-white/80 shrink-0" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
