import { useState } from "react";
import { X, Smartphone, Monitor, Apple, Download, CheckCircle2, Sparkles, ExternalLink } from "lucide-react";
import { openExternalUrl } from "../utils/tauriUtils";
import ModalLayer from "./ui/ModalLayer";

interface DownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RELEASE_BASE = "https://github.com/HAY2023/Amine-H-Ayoub/releases/download/v1.1.124";
const RELEASE_VERSION = "1.1.124";

export const DOWNLOAD_PACKAGES = [
  {
    id: "android",
    name: "تطبيق أندرويد للهواتف (APK)",
    platform: "Android Phone & Tablet",
    desc: "ملف تثبيت APK مباشر لجميع هواتف أندرويد (سامسونج، شاومي، هواوي...)",
    version: RELEASE_VERSION,
    size: "45 MB",
    icon: <Smartphone className="w-7 h-7 text-emerald-400" />,
    color: "from-emerald-600/30 to-emerald-950/40 border-emerald-500/40 hover:border-emerald-400",
    btnColor: "bg-emerald-600 hover:bg-emerald-500 text-white",
    url: `${RELEASE_BASE}/Quran_${RELEASE_VERSION}_Android_Mobile.apk`,
    isDirect: true,
  },
  {
    id: "android-aab",
    name: "حزمة أندرويد للمتجر (AAB)",
    platform: "Google Play - Android Mobile",
    desc: "حزمة Google Play الرسمية لهواتف أندرويد",
    version: RELEASE_VERSION,
    size: "AAB",
    icon: <Smartphone className="w-7 h-7 text-emerald-400" />,
    color: "from-teal-600/30 to-teal-950/40 border-teal-500/40 hover:border-teal-400",
    btnColor: "bg-teal-600 hover:bg-teal-500 text-white",
    url: `${RELEASE_BASE}/Quran_${RELEASE_VERSION}_Android_Mobile.aab`,
    isDirect: true,
  },
  {
    id: "windows",
    name: "برنامج ويندوز للكمبيوتر (EXE)",
    platform: "Windows 10 / 11",
    desc: "برنامج سطح المكتب المستقل — خفيف وسريع ويعمل دون اتصال بالإنترنت",
    version: RELEASE_VERSION,
    size: "75 MB",
    icon: <Monitor className="w-7 h-7 text-blue-400" />,
    color: "from-blue-600/30 to-blue-950/40 border-blue-500/40 hover:border-blue-400",
    btnColor: "bg-blue-600 hover:bg-blue-500 text-white",
    url: `${RELEASE_BASE}/Quran-Amine-H-Ayoub_${RELEASE_VERSION}_Setup.exe`,
    isDirect: true,
  },
  {
    id: "windows-msi",
    name: "برنامج ويندوز للمتجر (MSI)",
    platform: "Microsoft Store - Windows 10 / 11",
    desc: "حزمة MSI لتثبيت التطبيق على أجهزة ويندوز",
    version: RELEASE_VERSION,
    size: "MSI",
    icon: <Monitor className="w-7 h-7 text-cyan-400" />,
    color: "from-cyan-600/30 to-cyan-950/40 border-cyan-500/40 hover:border-cyan-400",
    btnColor: "bg-cyan-600 hover:bg-cyan-500 text-white",
    url: `${RELEASE_BASE}/Quran-Amine-H-Ayoub_${RELEASE_VERSION}_Microsoft_Store.msi`,
    isDirect: true,
  },
  {
    id: "ios",
    name: "تثبيت على آيفون وآيباد (PWA)",
    platform: "iOS / Safari",
    desc: "افتح الرابط في Safari ثم اختر «مشاركة ← إضافة إلى الشاشة الرئيسية» للتشغيل كتطبيق",
    version: RELEASE_VERSION,
    size: "فوري",
    icon: <Apple className="w-7 h-7 text-amber-300" />,
    color: "from-amber-600/20 to-amber-950/40 border-amber-500/40 hover:border-amber-400",
    btnColor: "bg-amber-600 hover:bg-amber-500 text-white",
    url: "https://amine-h-ayoub.vercel.app/",
    isDirect: false,
  }
];

export default function DownloadModal({ isOpen, onClose }: DownloadModalProps) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDownload = async (pkg: typeof DOWNLOAD_PACKAGES[0]) => {
    if (pkg.isDirect) {
      setDownloadingId(pkg.id);
      setTimeout(() => setDownloadingId(null), 3000);
      await openExternalUrl(pkg.url);
    } else {
      await openExternalUrl(pkg.url);
    }
  };

  return (
    <ModalLayer>
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain p-4 sm:items-center bg-black/80 backdrop-blur-md animate-fade-in" dir="rtl">
      <div className="relative my-auto w-full max-w-2xl bg-card border-2 border-gold/40 rounded-3xl p-6 md:p-8 pb-safe shadow-[0_0_50px_rgba(212,175,55,0.25)] overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col">
        {/* Background glow */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-gold/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-accent/15 rounded-full blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500/20 to-emerald-500/20 border border-gold/40 flex items-center justify-center text-gold shadow-md">
              <Download className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl md:text-2xl font-bold text-gold">تحميل تطبيق تلاوات القرآن</h2>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-gold/20 text-gold border border-gold/30 font-mono font-bold">
                  v1.1.124
                </span>
              </div>
              <p className="text-xs md:text-sm text-muted-foreground mt-0.5">
                القارئ الشيخ حاج أيوب أمين — المصحف المرتل برواية ورش
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors"
            title="إغلاق"
            aria-label="إغلاق"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Packages List */}
        <div className="flex-1 overflow-y-auto py-4 space-y-3.5 pr-1">
          {DOWNLOAD_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              className={`p-4 rounded-2xl bg-gradient-to-r ${pkg.color} border transition-all duration-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4`}
            >
              <div className="flex items-center gap-3.5 flex-1 min-w-0">
                <div className="p-3 rounded-2xl bg-background/60 border border-white/10 shrink-0">
                  {pkg.icon}
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-foreground text-sm md:text-base leading-tight">
                      {pkg.name}
                    </h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-background/70 text-muted-foreground border border-border/40 font-mono">
                      {pkg.size}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                    {pkg.desc}
                  </p>
                </div>
              </div>

              <div className="w-full sm:w-auto shrink-0">
                <button
                  onClick={() => handleDownload(pkg)}
                  className={`w-full sm:w-auto px-5 py-2.5 rounded-xl font-bold text-xs md:text-sm flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-95 ${pkg.btnColor}`}
                >
                  {downloadingId === pkg.id ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-white" />
                      <span>جاري بدء التحميل...</span>
                    </>
                  ) : (
                    <>
                      {pkg.isDirect ? <Download className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
                      <span>{pkg.isDirect ? "تحميل الآن" : "فتح الموقع"}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Footer info */}
        <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground flex-wrap gap-2">
          <span className="flex items-center gap-1.5 text-gold font-medium">
            <Sparkles className="w-4 h-4" />
            جميع النسخ مجانية 100% وتعمل دون إنترنت
          </span>
          <span className="font-mono">الإصدار: 1.1.124</span>
        </div>
      </div>
    </div>
    </ModalLayer>
  );
}
