import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Heart,
  LayoutGrid,
  Minus,
  Pin,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  getWidgetData,
  getWidgetType,
  setWidgetType,
  getWidgetStyle,
  setWidgetStyle,
  getWidgetSize,
  setWidgetSize,
  WIDGET_NAV_KEY,
  WIDGET_TYPES,
  WIDGET_STYLES,
  WIDGET_SIZES,
  playDailyVerseAudio,
  type VerseAudioHandle,
  type WidgetData,
  type WidgetType,
  type WidgetStyleId,
  type WidgetSizeId,
} from "@/utils/widget";
import { isTauri } from "@/utils/tauriUtils";

const NAV_ITEMS: { label: string; route: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { label: "التلاوات", route: "/audio", Icon: BookOpen },
  { label: "المصحف", route: "/mushaf", Icon: Sparkles },
  { label: "الألعاب", route: "/games", Icon: Star },
];

const TYPE_ICONS: Record<WidgetType, React.ComponentType<{ className?: string }>> = {
  verse: Sparkles,
  stats: Star,
  plan: BookOpen,
  dhikr: Heart,
};

/** ودجت مصحف أيوب أمين — 4 محتويات و6 أشكال و6 أحجام للهاتف. */
export default function WidgetPage() {
  const [data, setData] = useState<WidgetData>(() => getWidgetData());
  const [widgetType, setWidgetTypeState] = useState<WidgetType>(() => getWidgetType());
  const [widgetStyle, setWidgetStyleState] = useState<WidgetStyleId>(() => getWidgetStyle());
  const [widgetSize, setWidgetSizeState] = useState<WidgetSizeId>(() => getWidgetSize());
  const [inWidgetWindow, setInWidgetWindow] = useState(false);
  const [pinned, setPinned] = useState(true);
  const [playingVerse, setPlayingVerse] = useState(false);
  const verseAudioRef = useRef<VerseAudioHandle | null>(null);

  const refresh = useCallback(() => {
    setData(getWidgetData());
    setWidgetTypeState(getWidgetType());
    setWidgetStyleState(getWidgetStyle());
    setWidgetSizeState(getWidgetSize());
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        if (alive) setInWidgetWindow(getCurrentWindow().label === "widget");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 30000);
    const events = [
      "focus",
      "storage",
      "mushaf:coins",
      "mushaf:activeprofile",
      "mushaf:reading_progress",
      "mushaf:plan",
      "mushaf:mastery",
      "mushaf:widgetType",
      "mushaf:widgetStyle",
      "mushaf:widgetSize",
    ];
    events.forEach((ev) => window.addEventListener(ev, refresh));
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, refresh));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const stopVerseAudio = useCallback(() => {
    verseAudioRef.current?.stop();
    verseAudioRef.current = null;
    setPlayingVerse(false);
  }, []);

  // إيقاف صوت الآية عند مغادرة الصفحة أو تغيير الودجت
  useEffect(() => stopVerseAudio, [stopVerseAudio, widgetType]);

  const toggleVerseAudio = async () => {
    if (playingVerse) {
      stopVerseAudio();
      return;
    }
    setPlayingVerse(true);
    const handle = await playDailyVerseAudio(data.verse);
    if (!handle) {
      setPlayingVerse(false);
      return;
    }
    verseAudioRef.current = handle;
  };

  const style = useMemo(
    () => WIDGET_STYLES.find((s) => s.id === widgetStyle) ?? WIDGET_STYLES[0],
    [widgetStyle],
  );
  const size = useMemo(
    () => WIDGET_SIZES.find((s) => s.id === widgetSize) ?? WIDGET_SIZES[0],
    [widgetSize],
  );
  const meta = useMemo(() => WIDGET_TYPES.find((t) => t.id === widgetType) ?? WIDGET_TYPES[0], [widgetType]);

  const chooseType = (type: WidgetType) => {
    setWidgetTypeState(type);
    setWidgetType(type);
  };

  const chooseStyle = (id: WidgetStyleId) => {
    setWidgetStyleState(id);
    setWidgetStyle(id);
  };

  const chooseSize = (id: WidgetSizeId) => {
    setWidgetSizeState(id);
    setWidgetSize(id);
  };

  const go = async (route: string) => {
    if (inWidgetWindow) {
      try {
        localStorage.setItem(WIDGET_NAV_KEY, route);
      } catch {
        /* ignore */
      }
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("focus_main_window");
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().close();
        return;
      } catch {
        /* ignore */
      }
    }
    window.location.hash = `#${route}`;
  };

  const winAction = async (action: "minimize" | "close" | "pin") => {
    if (!inWidgetWindow) return;
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const w = getCurrentWindow();
      if (action === "minimize") await w.minimize();
      else if (action === "close") await w.close();
      else {
        const next = !pinned;
        await w.setAlwaysOnTop(next);
        setPinned(next);
      }
    } catch {
      /* ignore */
    }
  };

  const ringRadius = 30;
  const ringCirc = 2 * Math.PI * ringRadius;

  const compact = !inWidgetWindow && size.rows <= 2;
  const previewMaxWidth = size.cols >= 5 ? 430 : size.cols === 4 ? 350 : 290;

  const card = (
    <div
      dir="rtl"
      className={`relative flex w-full flex-col overflow-hidden bg-gradient-to-b ${style.bg} text-white shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85)] transition-all duration-500 ${
        inWidgetWindow ? "h-screen rounded-none" : `${style.frame} mx-auto`
      }`}
      style={
        inWidgetWindow
          ? undefined
          : { aspectRatio: `${size.cols} / ${size.rows}`, maxWidth: previewMaxWidth }
      }
    >
      {/* توهّج علوي + زخرفة خفيفة بحسب الشكل */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-20 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full blur-3xl transition-colors duration-500"
        style={{ background: style.glow }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08]"
        style={{
          backgroundImage: style.pattern,
          backgroundSize: style.id === "night" ? "26px 26px, 26px 26px" : "22px 22px, 22px 22px",
          backgroundPosition: "0 0, 11px 11px",
        }}
      />
      {!inWidgetWindow && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-[6px] rounded-[inherit] border border-white/15"
        />
      )}

      {/* الشريط العلوي — اسحب منه لتحريك النافذة */}
      <div
        data-tauri-drag-region
        className={`relative flex items-center justify-between gap-2 px-4 pt-4 pb-2 ${
          inWidgetWindow ? "cursor-move select-none" : ""
        }`}
      >
        <div data-tauri-drag-region className="flex min-w-0 items-center gap-2.5">
          <span
            data-tauri-drag-region
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-600 p-[1.5px] shadow-lg"
          >
            <img
              src="/pwa-192x192.png"
              alt=""
              data-tauri-drag-region
              className="h-full w-full rounded-[0.9rem] object-cover"
            />
          </span>
          <div data-tauri-drag-region className="min-w-0">
            <p data-tauri-drag-region className="truncate text-[13px] font-black tracking-tight text-amber-100">
              مصحف أيوب أمين
            </p>
            <p data-tauri-drag-region className="truncate text-[10px] font-semibold text-white/65">
              {data.dateLabel}
            </p>
          </div>
        </div>
        {inWidgetWindow ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void winAction("pin")}
              title={pinned ? "إلغاء التثبيت فوق النوافذ" : "تثبيت فوق النوافذ"}
              aria-label="تثبيت"
              className={`flex h-7 w-7 items-center justify-center rounded-xl border border-white/15 transition active:scale-90 ${
                pinned ? "bg-amber-400/35 text-amber-100" : "bg-white/10 text-white/75"
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void winAction("minimize")}
              title="تصغير"
              aria-label="تصغير"
              className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white/80 transition active:scale-90 hover:bg-white/20"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void winAction("close")}
              title="إغلاق الشاشة العائمة"
              aria-label="إغلاق"
              className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/15 bg-red-500/30 text-red-100 transition active:scale-90 hover:bg-red-500/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <span className="flex items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[10px] font-extrabold text-white">
            <LayoutGrid className="h-3 w-3" />
            {size.label}
          </span>
        )}
      </div>

      {/* شريط نوع الودجت */}
      <div className="relative mx-3 mt-1 flex items-center justify-center gap-1 rounded-2xl border border-white/10 bg-black/25 p-1">
        {WIDGET_TYPES.map((t) => {
          const Icon = TYPE_ICONS[t.id];
          const active = t.id === widgetType;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => chooseType(t.id)}
              title={t.description}
              aria-label={t.label}
              className={`flex flex-1 items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-extrabold transition-all active:scale-95 ${
                active
                  ? "bg-gradient-to-b from-amber-300 to-amber-500 text-emerald-950 shadow-md"
                  : "text-white/65 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* محتوى الودجت */}
      <div className="relative mx-3 mt-2 mb-1 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-2xl border border-white/10 bg-black/20 px-4 py-3.5 custom-scrollbar">
        {widgetType === "verse" && (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className={`mb-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${style.chip}`}>
              <Sparkles className="h-3 w-3" /> آية اليوم
            </span>
            <p
              className={`${compact ? "text-[16px]" : "text-[20px]"} leading-[1.95] font-bold text-amber-50 drop-shadow`}
              style={{ fontFamily: "'Amiri', 'Scheherazade New', 'Traditional Arabic', serif" }}
              dir="rtl"
            >
              {data.verse.text}
            </p>
            <span aria-hidden className="my-2.5 flex items-center gap-1.5 text-amber-300/60">
              <span className="h-px w-10 bg-amber-300/40" />
              <span className="h-1.5 w-1.5 rotate-45 bg-amber-300/70" />
              <span className="h-px w-10 bg-amber-300/40" />
            </span>
            <p className="text-[11px] font-extrabold text-emerald-200/95">
              سورة {data.verse.surahName} • الآية {data.verse.ayah}
            </p>
            <div className="mt-3 flex w-full items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void toggleVerseAudio()}
                title="اسمع آية اليوم بصوت القارئ"
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-extrabold transition active:scale-95 ${playingVerse ? "border-emerald-300/60 bg-emerald-400/25 text-emerald-50" : "border-white/20 bg-white/10 text-white hover:bg-white/20"}`}
              >
                {playingVerse ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-amber-200" />}
                {playingVerse ? "إيقاف الآية" : "اسمع الآية"}
              </button>
              <button
                type="button"
                onClick={() => void go("/mushaf")}
                title="افتح المصحف على الآية"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-gradient-to-b from-amber-300 to-amber-500 px-3 py-2 text-[11px] font-extrabold text-emerald-950 shadow-md transition active:scale-95"
              >
                <BookOpen className="h-4 w-4" /> افتح المصحف
              </button>
            </div>
          </div>
        )}

        {widgetType === "dhikr" && (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className={`mb-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${style.chip}`}>
              <Heart className="h-3 w-3" /> ذكر اليوم
            </span>
            <p
              className={`${compact ? "text-[17px]" : "text-[21px]"} leading-[1.9] font-bold text-pink-50 drop-shadow`}
              style={{ fontFamily: "'Amiri', 'Scheherazade New', 'Traditional Arabic', serif" }}
              dir="rtl"
            >
              {data.dhikr.text}
            </p>
            <span aria-hidden className="my-2.5 flex items-center gap-1.5 text-pink-300/60">
              <span className="h-px w-10 bg-pink-300/40" />
              <span className="h-1.5 w-1.5 rotate-45 bg-pink-300/70" />
              <span className="h-px w-10 bg-pink-300/40" />
            </span>
            <p className="text-[11px] font-extrabold text-pink-100/90">{data.dhikr.hint}</p>
          </div>
        )}

        {widgetType === "stats" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${style.chip}`}>
              <Star className="h-3 w-3" /> {data.childName ? `إنجاز ${data.childName}` : "إنجازي اليوم"}
            </span>
            <div className={`relative ${compact ? "h-[86px] w-[86px]" : "h-[120px] w-[120px]"} flex items-center justify-center`}>
              <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
                <circle cx="40" cy="40" r={ringRadius} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" />
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke={style.ring}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringCirc - (Math.min(100, data.progressPct) / 100) * ringCirc}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-black text-white">{data.progressPct}%</span>
                <span className="text-[10px] font-bold text-white/70">
                  {data.minutes}/{data.goal} دقيقة
                </span>
              </div>
            </div>
            <div className="grid w-full grid-cols-3 gap-2">
              <div className="rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-center">
                <Star className="mx-auto mb-0.5 h-4 w-4 text-amber-300" />
                <div className="text-sm font-black">{data.stars.toLocaleString("en-US")}</div>
                <div className="text-[9px] font-bold text-white/65">نجمة</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-center">
                <Flame className="mx-auto mb-0.5 h-4 w-4 text-orange-400" />
                <div className="text-sm font-black">{data.streak}</div>
                <div className="text-[9px] font-bold text-white/65">يوم متتالي</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-center">
                <Clock className="mx-auto mb-0.5 h-4 w-4 text-sky-300" />
                <div className="text-sm font-black">
                  {data.minutes}/{data.goal}
                </div>
                <div className="text-[9px] font-bold text-white/65">دقيقة اليوم</div>
              </div>
            </div>
          </div>
        )}

        {widgetType === "plan" && (
          <div className="flex flex-1 flex-col justify-center gap-2.5">
            <div className="flex items-center justify-between">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${style.chip}`}>
                <BookOpen className="h-3 w-3" /> ورد اليوم
                {data.plan.surahName ? ` • ${data.plan.surahName}` : ""}
              </span>
              {data.plan.total > 0 && (
                <span className="text-[10px] font-extrabold text-white/70">
                  {data.plan.done}/{data.plan.total}
                </span>
              )}
            </div>
            {data.plan.tasks.length === 0 ? (
              <p className="py-4 text-center text-[12px] font-bold text-white/70">افتح التطبيق لتوليد خطة اليوم</p>
            ) : (
              <div className="space-y-1.5">
                {data.plan.tasks.slice(0, compact ? 2 : 3).map((t) => (
                  <div
                    key={t.id}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${
                      t.done ? "border-emerald-300/30 bg-emerald-400/15" : "border-white/10 bg-white/5"
                    }`}
                  >
                    {t.done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-white/50" />
                    )}
                    <span className={`min-w-0 flex-1 truncate text-[11px] font-extrabold ${t.done ? "text-emerald-100 line-through decoration-emerald-300/60" : "text-white/90"}`}>
                      {t.title}
                    </span>
                    <span className="shrink-0 text-[9px] font-bold text-white/60">{t.minutes} د</span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-amber-300 to-emerald-400 transition-all duration-500"
                  style={{
                    width: `${
                      data.plan.total > 0 ? Math.max(4, Math.round((data.plan.done / data.plan.total) * 100)) : 4
                    }%`,
                  }}
                />
              </div>
            </div>
            {data.plan.complete && (
              <p className="text-center text-[11px] font-extrabold text-emerald-200">أحسنت! أتممت ورد اليوم</p>
            )}
          </div>
        )}
      </div>

      {/* شريط ورد اليوم المصغّر */}
      {!compact && widgetType !== "plan" && (
        <div className="relative px-4 pt-2">
          <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-white/75">
            <span>{data.childName ? `ورد ${data.childName} اليومي` : "وردك اليومي"}</span>
            <span>{data.progressPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-l from-amber-300 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(4, data.progressPct)}%` }}
            />
          </div>
        </div>
      )}

      {/* أزرار الوصول السريع */}
      {!compact && (
        <div className={`relative grid gap-2 p-3 pb-2 ${widgetType === "verse" ? "grid-cols-2" : "grid-cols-3"}`}>
          {NAV_ITEMS.filter((item) => !(widgetType === "verse" && item.route === "/mushaf")).map(({ label, route, Icon }) => (
            <button
              key={route}
              type="button"
              onClick={() => void go(route)}
              className="flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2 py-2 text-[11px] font-extrabold text-white/95 transition active:scale-95 hover:bg-white/20"
            >
              <Icon className="h-4 w-4 text-amber-200" />
              {label}
            </button>
          ))}
        </div>
      )}

      {!inWidgetWindow && !compact && (
        <p className="relative px-4 pb-3 pt-0.5 text-center text-[10px] leading-relaxed text-white/60">
          {meta.description}.
        </p>
      )}
    </div>
  );

  if (inWidgetWindow) {
    return (
      <div dir="rtl" className="h-screen w-screen overflow-hidden bg-[#081321]">
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-background px-3 py-5 sm:px-4" dir="rtl">
      <div className="mx-auto w-full max-w-xl space-y-4">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-black text-amber-700 dark:text-amber-300">
            <LayoutGrid className="h-3.5 w-3.5" />
            ودجت مصحف أيوب أمين
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground">اختر شكل الودجت وحجمه</h1>
          <p className="text-[11px] font-bold text-muted-foreground">
            6 أشكال جميلة و6 أحجام: 3×3، 4×3، 3×4، 4×4، 4×2، 5×3
          </p>
        </div>

        {/* اختيار الشكل — 6 أشكال */}
        <div className="rounded-3xl border border-amber-500/25 bg-gradient-to-b from-card to-secondary/30 p-3 shadow-sm space-y-2.5">
          <p className="flex items-center gap-1.5 text-xs font-black text-foreground">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" /> الشكل
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {WIDGET_STYLES.map((s) => {
              const active = s.id === widgetStyle;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => chooseStyle(s.id)}
                  className={`group relative overflow-hidden rounded-2xl border-2 p-2 text-right transition-all active:scale-95 ${
                    active
                      ? "border-amber-500 bg-amber-500/10 shadow-[0_8px_22px_-14px_rgba(245,158,11,0.9)]"
                      : "border-border/70 bg-card hover:border-amber-400/60"
                  }`}
                >
                  <span
                    className={`relative flex h-14 w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${s.bg} ring-1 ring-white/15`}
                  >
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-0 opacity-20"
                      style={{ backgroundImage: s.pattern, backgroundSize: "16px 16px" }}
                    />
                    <span className={`relative flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 ${s.accent}`}>
                      {s.id === "rose" || s.id === "royal" ? <Heart className="h-3.5 w-3.5" /> : s.id === "ocean" ? <Star className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                    </span>
                  </span>
                  <span className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                    <span className="min-w-0 text-[11px] font-extrabold text-foreground truncate">{s.label}</span>
                    {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* اختيار الحجم — 6 أحجام */}
        <div className="rounded-3xl border border-border/70 bg-card p-3 shadow-sm space-y-2">
          <p className="text-xs font-black text-foreground">الحجم (بعدد الخلايا في الشاشة الرئيسية)</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {WIDGET_SIZES.map((s) => {
              const active = s.id === widgetSize;
              const scale = 24 / Math.max(s.cols, s.rows);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => chooseSize(s.id)}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 px-2 py-2.5 transition-all active:scale-95 ${
                    active
                      ? "border-amber-500 bg-amber-500/10 shadow-[0_8px_22px_-14px_rgba(245,158,11,0.9)]"
                      : "border-border/70 bg-secondary/30 hover:border-amber-400/50"
                  }`}
                >
                  <span className={`flex h-7 items-center justify-center ${active ? "text-amber-500" : "text-muted-foreground"}`}>
                    <span
                      className={`rounded-md ring-1 ${active ? "bg-amber-500/50 ring-amber-600/60" : "bg-muted-foreground/30 ring-border"}`}
                      style={{ width: s.cols * scale, height: s.rows * scale }}
                    />
                  </span>
                  <span className={`text-[11px] font-extrabold ${active ? "text-amber-700 dark:text-amber-300" : "text-foreground"}`}>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* المعاينة */}
        <div className="relative overflow-hidden rounded-3xl border border-amber-500/25 bg-gradient-to-b from-secondary/50 via-card to-secondary/20 p-4 sm:p-5">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage: "radial-gradient(circle, rgba(245,158,11,0.28) 1px, transparent 1.2px)",
              backgroundSize: "18px 18px",
            }}
          />
          <div className="relative">{card}</div>
        </div>

        <p className="text-center text-[11px] font-bold leading-relaxed text-muted-foreground">
          {meta.description}. على الهاتف أضف الودجت من الشاشة الرئيسية، ثم اختر شكله وحجمه هنا.
        </p>
      </div>
    </div>
  );
}
