import React, { useState, useEffect } from "react";
import { ErrorBoundary } from "react-error-boundary";
import {
  RefreshCw,
  Trash2,
  HeartHandshake,
  WifiOff,
  Wifi,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Timer,
  Play,
  Pause,
  ShieldCheck,
  Star,
  Leaf,
  Rainbow,
  Heart,
  Feather,
} from "lucide-react";
import { Button } from "./ui/button";
import WhatsAppIcon from "./WhatsAppIcon";
import { openWhatsAppSupport, SUPPORT_WHATSAPP_DISPLAY } from "@/services/resendService";
import { getProfile } from "@/data/kidsProfile";
import { CURRENT_VERSION } from "@/utils/updateChecker";
import { classifyAppError } from "@/utils/errorClassification";

/** عدد الثواني قبل إعادة المحاولة التلقائية — يمنح المستخدم وقتاً كافياً للاطمئنان */
const AUTO_RETRY_SECONDS = 20;

/** رسائل لطيفة تتبدّل لتسلية المستخدم أثناء الانتظار — أيقونة مرافقة لكل رسالة بدل الإيموجي */
const PATIENCE_LINES = [
  { icon: Leaf, text: "خذ نفساً عميقاً… كل شيء سيعود كما كان" },
  { icon: Star, text: "نجوم طفلك وسوره محفوظة في مكان آمن" },
  { icon: Rainbow, text: "أحياناً نحتاج ثوانٍ قليلة فقط لنعود أقوى" },
  { icon: Heart, text: "لا تغلق التطبيق، نحن نتولّى الأمر من هنا" },
  { icon: Feather, text: "شكراً لصبرك — صبرك جميل مثل تلاوتك" },
];

function ErrorFallback({ error, resetErrorBoundary }: { error: Error; resetErrorBoundary: () => void }) {
  const [isOnline, setIsOnline] = useState<boolean>(() => typeof navigator !== "undefined" ? navigator.onLine : true);
  const [showTechDetails, setShowTechDetails] = useState<boolean>(false);
  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(AUTO_RETRY_SECONDS);
  const [autoPaused, setAutoPaused] = useState<boolean>(false);
  const [lineIndex, setLineIndex] = useState<number>(0);

  const rawErrMsg = error ? (error.message || String(error)) : "";
  const errorKind = classifyAppError(error, isOnline);
  const isConnectionIssue = errorKind !== "application";

  // استماع مباشر لتغير حالة الشبكة (أونلاين / أوفلاين)
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (errorKind === "offline") {
        setIsReconnecting(true);
        setTimeout(() => resetErrorBoundary(), 1200);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [errorKind, resetErrorBoundary]);

  // استعادة تلقائية فورية إذا كان الخطأ مجرد توقف مؤقت أثناء تحميل صفحة (React Suspense Transition)
  useEffect(() => {
    if (
      rawErrMsg.toLowerCase().includes("suspended while responding") ||
      rawErrMsg.toLowerCase().includes("updates that suspend")
    ) {
      const timer = setTimeout(() => {
        resetErrorBoundary();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [rawErrMsg, resetErrorBoundary]);

  // عدّاد إعادة المحاولة التلقائية — يجعل الانتظار مريحاً بدل تكرار المحاولة يدوياً
  useEffect(() => {
    if (autoPaused || isReconnecting) return;
    if (secondsLeft <= 0) {
      setIsReconnecting(true);
      const timer = setTimeout(() => resetErrorBoundary(), 500);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => setSecondsLeft((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, autoPaused, isReconnecting, resetErrorBoundary]);

  // تبديل الرسائل اللطيفة أثناء الانتظار
  useEffect(() => {
    const timer = setInterval(() => setLineIndex((i) => (i + 1) % PATIENCE_LINES.length), 4500);
    return () => clearInterval(timer);
  }, []);

  const handleWhatsAppContact = () => {
    const activeProfile = getProfile();
    const profileName = activeProfile?.name || "مستخدم التطبيق";
    const msg =
      `السلام عليكم ورحمة الله وبركاته،\n` +
      `أحتاج مساعدة من الدعم الفني لتطبيق القرآن للأطفال:\n` +
      `• اسم المستخدم: ${profileName}\n` +
      `• إصدار التطبيق: ${CURRENT_VERSION}\n` +
      `• نوع الحالة: ${errorKind === "offline" ? "الجهاز غير متصل بالإنترنت" : errorKind === "service" ? "تعذّر الوصول إلى خدمة الشبكة" : "خطأ داخل التطبيق"}\n` +
      `• التفاصيل: ${rawErrMsg.slice(0, 200) || "توقف مؤقت"}\n` +
      `أرجو المساعدة والمتابعة، بارك الله فيكم.`;

    void openWhatsAppSupport(msg);
  };

  const handleManualRetry = () => {
    setIsReconnecting(true);
    setTimeout(() => {
      resetErrorBoundary();
    }, 600);
  };

  const handleHardReset = () => {
    try {
      sessionStorage.clear();
      // مسح الكاشات المؤقتة فقط دون مسح نجوم الطفل ومحفوظاته
      Object.keys(localStorage).forEach((key) => {
        if (key.includes("cache") || key.includes("temp") || key.includes("v-runtime")) {
          localStorage.removeItem(key);
        }
      });
    } catch {
      /* ignore */
    }
    window.location.href = "/";
  };

  const progressPercent = Math.min(
    100,
    Math.max(0, ((AUTO_RETRY_SECONDS - secondsLeft) / AUTO_RETRY_SECONDS) * 100),
  );
  const PatienceIcon = PATIENCE_LINES[lineIndex].icon;

  return (
    <div
      className="relative min-h-screen flex items-center justify-center overflow-hidden bg-gradient-to-br from-rose-50 via-amber-50 to-sky-50 p-4 font-sans text-right select-none"
      dir="rtl"
    >
      {/* فقاعات لونية ناعمة في الخلفية */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 -right-16 w-72 h-72 rounded-full bg-rose-300/40 blur-3xl animate-pulse" />
        <div className="absolute top-1/4 -left-20 w-64 h-64 rounded-full bg-sky-300/40 blur-3xl animate-pulse [animation-delay:1.2s]" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 rounded-full bg-amber-300/40 blur-3xl animate-pulse [animation-delay:2.4s]" />
        <div className="absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-violet-300/35 blur-3xl animate-pulse [animation-delay:0.6s]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-emerald-200/30 blur-3xl" />
      </div>

      {/* إطار متدرّج ملوّن حول البطاقة */}
      <div className="relative w-full max-w-md rounded-[34px] bg-gradient-to-br from-rose-300 via-amber-200 to-sky-300 p-[2.5px] shadow-[0_20px_60px_-20px_rgba(244,114,182,0.45)]">
        <div className="rounded-[32px] bg-white/95 backdrop-blur-xl p-6 sm:p-7 flex flex-col items-center text-center gap-5 animate-in zoom-in-95 duration-300">

          {/* أيقونة الحالة الملوّنة */}
          <div className="relative">
            <div
              className={`w-20 h-20 rounded-3xl flex items-center justify-center text-white shadow-lg ring-8 ${
                isConnectionIssue
                  ? "bg-gradient-to-br from-amber-400 via-orange-400 to-rose-400 ring-amber-200/50"
                  : "bg-gradient-to-br from-sky-400 via-violet-400 to-rose-400 ring-violet-200/50"
              }`}
            >
              {isConnectionIssue ? (
                <WifiOff className="w-9 h-9 animate-pulse" />
              ) : (
                <HeartHandshake className="w-9 h-9" />
              )}
            </div>
            <span className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-white shadow-md flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-amber-500 animate-pulse" />
            </span>
            <span className="absolute -bottom-2 -left-2 w-8 h-8 rounded-full bg-white shadow-md flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            </span>
          </div>

          {/* العنوان والرسالة */}
          <div className="space-y-2.5">
            <h2 className="text-xl sm:text-2xl font-black bg-gradient-to-r from-rose-500 via-violet-500 to-sky-500 bg-clip-text text-transparent leading-relaxed">
              {errorKind === "offline"
                ? "لا إنترنت الآن… لكن لا تقلق"
                : errorKind === "service"
                  ? "استراحة قصيرة من الخدمة"
                  : "حدث خلل بسيط، ونتكفّل به"}
            </h2>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed max-w-xs mx-auto font-semibold">
              {errorKind === "offline"
                ? "جهازك غير متصل بالشبكة حالياً. سنعيد المحاولة تلقائياً، وتعود الأمور لطبيعتها فور عودة الاتصال."
                : errorKind === "service"
                  ? "الخدمة تأخذ نفساً قصيراً فقط. بيانات طفلك ونجومه محفوظة بأمان، وسنحاول مجدداً بعد لحظات."
                  : "شيء صغير لم يسِر كما يجب، وبياناتك كلها بأمان. لا حاجة لإغلاق التطبيق — نحن نعيد المحاولة تلقائياً."}
            </p>
          </div>

          {/* شرائح طمأنة ملوّنة */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-100/80 border border-emerald-200 px-2.5 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" /> بياناتك محفوظة
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-sky-700 bg-sky-100/80 border border-sky-200 px-2.5 py-1 rounded-full">
              <Star className="w-3.5 h-3.5" /> نجومك بأمان
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-violet-700 bg-violet-100/80 border border-violet-200 px-2.5 py-1 rounded-full">
              <Heart className="w-3.5 h-3.5" /> لا تفقد الأمل
            </span>
          </div>

          {/* حالة الشبكة */}
          <div className="w-full bg-slate-50/90 border border-slate-200/80 rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-500 flex items-center gap-1.5 font-bold">
              {isOnline ? <Wifi className="w-4 h-4 text-emerald-500" /> : <WifiOff className="w-4 h-4 text-amber-500" />}
              <span>حالة الشبكة:</span>
            </span>
            <span className={`font-black flex items-center gap-1.5 ${isOnline ? "text-emerald-600" : "text-amber-600"}`}>
              <span className={`w-2 h-2 rounded-full ${isOnline ? "bg-emerald-500" : "bg-amber-500 animate-ping"}`} />
              <span>{isOnline ? "متصل بالإنترنت" : "غير متصل حالياً"}</span>
            </span>
          </div>

          {/* عدّاد إعادة المحاولة التلقائية */}
          <div className="w-full rounded-2xl bg-gradient-to-l from-sky-50 via-violet-50 to-rose-50 border border-violet-200/70 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-black text-violet-700">
                <Timer className="w-4 h-4" />
                {isReconnecting
                  ? "نعيد المحاولة الآن…"
                  : secondsLeft > 0
                    ? `إعادة المحاولة تلقائياً بعد ${secondsLeft} ثانية`
                    : "جارٍ إعادة المحاولة…"}
              </span>
              {!isReconnecting && (
                <button
                  type="button"
                  onClick={() => setAutoPaused((v) => !v)}
                  className="shrink-0 inline-flex items-center gap-1 text-[10px] font-black text-slate-500 hover:text-slate-700 bg-white/80 border border-slate-200 px-2 py-1 rounded-full transition-colors cursor-pointer"
                >
                  {autoPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                  {autoPaused ? "متابعة" : "إيقاف مؤقت"}
                </button>
              )}
            </div>

            <div className="h-2.5 w-full rounded-full bg-white/80 overflow-hidden border border-violet-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-400 via-amber-400 to-emerald-400 transition-all duration-1000 ease-linear"
                style={{ width: `${isReconnecting ? 100 : progressPercent}%` }}
              />
            </div>

            <p className="text-[10px] font-bold text-slate-500 text-center flex items-center justify-center gap-1">
              <PatienceIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              {PATIENCE_LINES[lineIndex].text}
            </p>
          </div>

          {/* الأزرار والإجراءات المباشرة */}
          <div className="flex flex-col w-full gap-2.5">
            {/* زر إعادة المحاولة الفوري */}
            <Button
              onClick={handleManualRetry}
              disabled={isReconnecting}
              className="w-full h-13 text-sm bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-white font-black rounded-2xl flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-rose-500/25 active:scale-[0.98] transition-all disabled:opacity-70"
            >
              <RefreshCw className={`w-4 h-4 ${isReconnecting ? "animate-spin" : ""}`} />
              <span>{isReconnecting ? "جاري إعادة المحاولة والتحديث..." : "إعادة المحاولة الآن"}</span>
            </Button>

            {/* زر واتساب للدعم الفني المباشر */}
            <button
              type="button"
              onClick={handleWhatsAppContact}
              className="w-full h-12 text-xs sm:text-sm bg-[#25D366] hover:bg-[#20bd5a] active:scale-[0.98] transition-all rounded-2xl text-white font-extrabold shadow-md shadow-[#25D366]/25 flex items-center justify-center gap-2 cursor-pointer"
            >
              <WhatsAppIcon className="w-5 h-5 text-white shrink-0" />
              <span>تواصل مع الدعم الفني ({SUPPORT_WHATSAPP_DISPLAY})</span>
            </button>

            {/* زر إصلاح سريع والعودة للرئيسية */}
            <Button
              onClick={handleHardReset}
              variant="ghost"
              className="w-full h-10 text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-400" />
              <span>إصلاح سريع وتنظيف الذاكرة المؤقتة</span>
            </Button>
          </div>

          {/* تفاصيل تقنية قابلة للطي للمطور / ولي الأمر */}
          {rawErrMsg && (
            <div className="w-full border-t border-slate-200/80 pt-3">
              <button
                onClick={() => setShowTechDetails((v) => !v)}
                className="text-[11px] text-slate-400 hover:text-violet-600 flex items-center justify-center gap-1 mx-auto font-bold transition-colors cursor-pointer"
              >
                <span>{showTechDetails ? "إخفاء التفاصيل الفنية" : "عرض التفاصيل الفنية"}</span>
                {showTechDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {showTechDetails && (
                <div className="mt-2.5 p-3 rounded-xl bg-slate-100/90 border border-slate-200 text-[10px] text-slate-600 font-mono text-left dir-ltr max-h-24 overflow-y-auto break-all">
                  {rawErrMsg}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-400 font-bold flex items-center justify-center gap-1">
            <Heart className="w-3.5 h-3.5 text-rose-400" />
            تطبيق القرآن للأطفال • معك خطوة بخطوة
          </p>
        </div>
      </div>
    </div>
  );
}

export function SupportErrorBoundary({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary
      FallbackComponent={ErrorFallback}
      onReset={() => {
        window.location.reload();
      }}
    >
      {children}
    </ErrorBoundary>
  );
}
