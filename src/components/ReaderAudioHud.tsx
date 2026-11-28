import {
  ArrowRight,
  Baby,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GraduationCap,
  LayoutGrid,
  Minimize2,
  Moon,
  Pause,
  Play,
  Repeat,
  Settings,
  SkipBack,
  SkipForward,
  Sun,
  Users,
  X,
} from "lucide-react";

/**
 * شريط التحكم العائم في وضع القراءة الغامر (علوي + سفلي)
 * يستغل المساحات العلوية والسفلية الفارغة بفاعلية لعرض السورة ورقم الصفحة
 * والتنقل بين الصفحات والآيات واختيار المعلم / معاً / الطفل مباشرة.
 */
interface Props {
  visible: boolean;
  isPlaying: boolean;
  needsTap: boolean;
  surahLabel: string;
  ayahLabel: string;
  pageLabel: string;
  totalPages: number;
  canGoPrevPage: boolean;
  canGoNextPage: boolean;
  isDarkMode: boolean;
  playMode: "teacher" | "both" | "kids";
  activeSpeaker: "teacher" | "kids";
  repeatLabel: string;
  speed: number;
  range: { from: number; to: number } | null;
  shadingHidden: boolean;
  onBack: () => void;
  onOpenSurahs: () => void;
  onOpenGrid: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onToggleTheme: () => void;
  onSwitchMode: (mode: "teacher" | "both" | "kids") => void;
  onPrevAyah: () => void;
  onNextAyah: () => void;
  onTogglePlay: () => void;
  onCycleRepeat: () => void;
  onCycleSpeed: () => void;
  onToggleShading: () => void;
  onClearRange: () => void;
  onSettings: () => void;
  onExit: () => void;
}

const btnCls =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground/90 transition-all hover:bg-foreground/10 active:scale-90";

export default function ReaderAudioHud({
  visible,
  isPlaying,
  needsTap,
  surahLabel,
  ayahLabel,
  pageLabel,
  totalPages,
  canGoPrevPage,
  canGoNextPage,
  isDarkMode,
  playMode,
  activeSpeaker,
  repeatLabel,
  speed,
  range,
  onBack,
  onOpenSurahs,
  onOpenGrid,
  onPrevPage,
  onNextPage,
  onToggleTheme,
  onSwitchMode,
  onPrevAyah,
  onNextAyah,
  onTogglePlay,
  onCycleRepeat,
  onCycleSpeed,
  shadingHidden,
  onToggleShading,
  onClearRange,
  onSettings,
  onExit,
}: Props) {
  if (!visible) return null;

  return (
    <>
      {/* ── الشريط العلوي: يستغل المساحة العلوية للتنقل السريع والمعلومات ── */}
      <div
        dir="rtl"
        className="pointer-events-none absolute inset-x-0 top-[calc(0.45rem+env(safe-area-inset-top,0px))] z-[60] flex justify-center px-2.5"
      >
        <div className="pointer-events-auto flex w-full max-w-2xl items-center justify-between gap-1.5 rounded-2xl border border-amber-500/30 bg-[#faf4e4]/90 px-2 py-1.5 shadow-lg backdrop-blur-xl dark:border-amber-500/20 dark:bg-stone-900/90">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              title="رجوع إلى التلاوات"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/80 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700 text-stone-700 dark:text-stone-200 active:scale-95"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenSurahs}
              className="flex h-8 min-w-0 items-center gap-1 rounded-xl bg-white/80 dark:bg-stone-800/80 border border-amber-500/30 px-2.5 text-stone-900 dark:text-stone-100 active:scale-95"
              title="اختيار السورة أو العلامات"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-amiri text-xs sm:text-sm font-black truncate">{surahLabel}</span>
              <ChevronDown className="h-3 w-3 text-stone-400 shrink-0" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-full bg-white/85 dark:bg-stone-800/85 border border-stone-200/80 dark:border-stone-700 px-1 py-0.5 shrink-0">
            <button
              type="button"
              onClick={onPrevPage}
              disabled={!canGoPrevPage}
              aria-label="الصفحة السابقة"
              className="flex h-7 w-7 items-center justify-center rounded-full text-stone-700 dark:text-stone-200 disabled:opacity-25 active:scale-95"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenGrid}
              title="فهرس الصفحات"
              className="flex h-7 items-center gap-1 px-1.5 text-[11px] font-extrabold text-stone-800 dark:text-stone-100 tabular-nums"
            >
              <LayoutGrid className="h-3 w-3 text-amber-500" />
              <span>{pageLabel}</span>
            </button>
            <button
              type="button"
              onClick={onNextPage}
              disabled={!canGoNextPage}
              aria-label="الصفحة التالية"
              className="flex h-7 w-7 items-center justify-center rounded-full text-stone-700 dark:text-stone-200 disabled:opacity-25 active:scale-95"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDarkMode ? "الوضع النهاري" : "الوضع الليلي"}
            title={isDarkMode ? "الوضع النهاري" : "الوضع الليلي"}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border active:scale-95 ${
              isDarkMode
                ? "bg-amber-400 text-stone-950 border-amber-500"
                : "bg-white/85 text-indigo-700 border-stone-200/80"
            }`}
          >
            {isDarkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* ── الشريط السفلي: يستغل المساحة السفلية بمعلومات الآية ومبدّل القارئ ── */}
      <div
        dir="rtl"
        className="pointer-events-none absolute inset-x-0 bottom-[calc(0.45rem+env(safe-area-inset-bottom,0px))] z-[60] flex justify-center px-2.5"
      >
        <div className="pointer-events-auto w-full max-w-xl rounded-3xl border border-amber-500/30 bg-[#faf4e4]/92 px-3 py-2 shadow-2xl backdrop-blur-xl dark:border-amber-500/20 dark:bg-stone-900/92 space-y-1.5">
          {/* الصف العلوي: حالة السورة والآية + أزرار المعلم / معاً / الطفل */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-amiri text-xs sm:text-sm font-black text-stone-900 dark:text-stone-100 truncate">
                {needsTap ? "اضغط للتشغيل" : `${surahLabel}${ayahLabel ? ` • ${ayahLabel}` : ""}`}
              </span>
              {range && (
                <button
                  type="button"
                  onClick={onClearRange}
                  aria-label="إلغاء المدى المحدد"
                  title={`المدى: من الآية ${range.from} إلى ${range.to} — اضغط للإلغاء`}
                  className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 text-[10px] font-extrabold text-amber-800 dark:text-amber-300"
                >
                  <span className="tabular-nums">
                    {range.from}–{range.to}
                  </span>
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex items-center rounded-xl bg-stone-200/70 dark:bg-stone-800 p-0.5 text-[11px] font-black shrink-0">
              <button
                type="button"
                onClick={() => onSwitchMode("teacher")}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 transition-all ${
                  playMode === "teacher"
                    ? "bg-amber-500 text-stone-950 shadow-xs"
                    : "text-stone-600 dark:text-stone-300"
                }`}
              >
                <GraduationCap className="h-3 w-3" />
                <span>المعلم</span>
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode("both")}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 transition-all ${
                  playMode === "both"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-stone-600 dark:text-stone-300"
                }`}
              >
                <Users className="h-3 w-3" />
                <span>معاً</span>
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode("kids")}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 transition-all ${
                  playMode === "kids"
                    ? "bg-sky-500 text-white shadow-xs"
                    : "text-stone-600 dark:text-stone-300"
                }`}
              >
                <Baby className="h-3 w-3" />
                <span>الطفل</span>
              </button>
            </div>
          </div>

          {/* الصف الرئيسي: التشغيل والآيات + الأدوات */}
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrevAyah}
                aria-label="الآية السابقة"
                title="الآية السابقة"
                className={btnCls}
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                title={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-md transition-all active:scale-95 ${
                  activeSpeaker === "kids"
                    ? "bg-sky-500 text-white"
                    : playMode === "both"
                      ? "bg-emerald-600 text-white"
                      : "bg-amber-400 text-stone-950"
                } ${needsTap ? "animate-pulse ring-2 ring-amber-300/70" : ""}`}
              >
                {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              </button>
              <button
                type="button"
                onClick={onNextAyah}
                aria-label="الآية التالية"
                title="الآية التالية"
                className={btnCls}
              >
                <SkipBack className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label="تكرار الآية"
                title={repeatLabel}
                className={btnCls}
              >
                <span className="relative flex items-center justify-center">
                  <Repeat className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span className="absolute -bottom-1.5 text-[9px] font-extrabold tabular-nums">
                    {repeatLabel.startsWith("∞") || repeatLabel.includes("نهائي") ? "∞" : repeatLabel.replace(/[^\d]/g, "") || "0"}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={onCycleSpeed}
                aria-label="سرعة التلاوة"
                title={`سرعة التلاوة: ${speed}×`}
                className={`${btnCls} text-[11px] font-extrabold tabular-nums`}
              >
                {speed}×
              </button>

              <button
                type="button"
                onClick={onToggleShading}
                aria-label={shadingHidden ? "إظهار التظليل" : "إخفاء التظليل"}
                aria-pressed={shadingHidden}
                title={shadingHidden ? "إظهار التظليل" : "إخفاء التظليل"}
                className={`${btnCls} ${shadingHidden ? "bg-rose-500/15 text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}
              >
                {shadingHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>

              <button type="button" onClick={onSettings} aria-label="الإعدادات" title="الإعدادات" className={btnCls}>
                <Settings className="h-4 w-4" />
              </button>

              <button type="button" onClick={onExit} aria-label="إظهار الشريط الكامل" title="إظهار الشريط الكامل" className={btnCls}>
                <Minimize2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
