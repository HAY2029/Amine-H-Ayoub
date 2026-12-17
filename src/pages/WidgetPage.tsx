import { useCallback, useEffect, useMemo, useState } from "react";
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
  X,
} from "lucide-react";
import {
  getWidgetData,
  getWidgetType,
  setWidgetType,
  WIDGET_NAV_KEY,
  WIDGET_TYPES,
  WIDGET_TYPE_KEY,
  type WidgetData,
  type WidgetType,
} from "@/utils/widget";
import { isTauri } from "@/utils/tauriUtils";
import { isPhoneOrTablet } from "@/utils/notifications";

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

const THEMES: Record<
  WidgetType,
  { bg: string; glow: string; chip: string; accent: string; ring: string }
> = {
  verse: {
    bg: "from-[#06604a] via-[#053b33] to-[#081321]",
    glow: "rgba(253, 230, 138, 0.28)",
    chip: "bg-amber-300/15 text-amber-200 border-amber-300/30",
    accent: "text-amber-200",
    ring: "#fcd34d",
  },
  dhikr: {
    bg: "from-[#4c1d95] via-[#2e1065] to-[#0b1020]",
    glow: "rgba(244, 114, 182, 0.25)",
    chip: "bg-pink-300/15 text-pink-100 border-pink-300/30",
    accent: "text-pink-100",
    ring: "#f9a8d4",
  },
  stats: {
    bg: "from-[#0d3b66] via-[#0b2244] to-[#070f1f]",
    glow: "rgba(125, 211, 252, 0.25)",
    chip: "bg-sky-300/15 text-sky-100 border-sky-300/30",
    accent: "text-sky-200",
    ring: "#7dd3fc",
  },
  plan: {
    bg: "from-[#115e59] via-[#0c3b38] to-[#081321]",
    glow: "rgba(110, 231, 183, 0.25)",
    chip: "bg-emerald-300/15 text-emerald-100 border-emerald-300/30",
    accent: "text-emerald-200",
    ring: "#6ee7b7",
  },
};

/** ودجت مصحف أيوب أمين — 4 ودجت: آية اليوم، ذكر اليوم، نجومي ووردي، ورد اليوم. */
export default function WidgetPage() {
  const [data, setData] = useState<WidgetData>(() => getWidgetData());
  const [widgetType, setWidgetTypeState] = useState<WidgetType>(() => getWidgetType());
  const [inWidgetWindow, setInWidgetWindow] = useState(false);
  const [pinned, setPinned] = useState(true);

  // على الهاتف لا يُعرض الودجت داخل التطبيق — التوجيه إلى الصفحة الرئيسية
  useEffect(() => {
    if (!isPhoneOrTablet()) return;
    const timer = window.setTimeout(() => {
      if (window.location.hash.startsWith("#/widget")) window.location.hash = "#/";
    }, 400);
    return () => window.clearTimeout(timer);
  }, []);

  const refresh = useCallback(() => {
    setData(getWidgetData());
    setWidgetTypeState(getWidgetType());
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
      "mushaf:widgetType",
    ];
    events.forEach((ev) => window.addEventListener(ev, refresh));
    return () => {
      window.clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, refresh));
    };
  }, [refresh]);

  const theme = THEMES[widgetType];
  const meta = useMemo(() => WIDGET_TYPES.find((t) => t.id === widgetType) ?? WIDGET_TYPES[0], [widgetType]);

  const chooseType = (type: WidgetType) => {
    setWidgetTypeState(type);
    setWidgetType(type);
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

  const card = (
    <div
      dir="rtl"
      className={`relative flex w-full flex-col overflow-hidden bg-gradient-to-b ${theme.bg} text-white shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85)] transition-colors duration-500 ${
        inWidgetWindow ? "h-screen rounded-none" : "max-w-sm rounded-[2rem] border-2 border-amber-300/55"
      }`}
    >
      {/* توهّج علوي + زخرفة نجمية خفيفة */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-20 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full blur-3xl transition-colors duration-500"
        style={{ background: theme.glow }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "radial-gradient(circle, #fde68a 1.1px, transparent 1.2px), radial-gradient(circle, #fde68a 0.9px, transparent 1px)",
          backgroundSize: "22px 22px, 22px 22px",
          backgroundPosition: "0 0, 11px 11px",
        }}
      />
      {!inWidgetWindow && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-[6px] rounded-[1.7rem] border border-amber-200/20"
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
          <span className="flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-300/10 px-2.5 py-1 text-[10px] font-extrabold text-amber-200">
            <LayoutGrid className="h-3 w-3" />
            ودجت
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
      <div className="relative mx-3 mt-2 mb-1 flex min-h-0 flex-1 flex-col rounded-2xl border border-white/10 bg-black/20 px-4 py-3.5">
        {widgetType === "verse" && (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className={`mb-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${theme.chip}`}>
              <Sparkles className="h-3 w-3" /> آية اليوم
            </span>
            <p
              className="text-[20px] leading-[1.95] font-bold text-amber-50 drop-shadow"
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
          </div>
        )}

        {widgetType === "dhikr" && (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className={`mb-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${theme.chip}`}>
              <Heart className="h-3 w-3" /> ذكر اليوم
            </span>
            <p
              className="text-[21px] leading-[1.9] font-bold text-pink-50 drop-shadow"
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
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${theme.chip}`}>
              <Star className="h-3 w-3" /> {data.childName ? `إنجاز ${data.childName}` : "إنجازي اليوم"}
            </span>
            <div className="relative flex h-[120px] w-[120px] items-center justify-center">
              <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
                <circle cx="40" cy="40" r={ringRadius} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" />
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke={theme.ring}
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
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${theme.chip}`}>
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
                {data.plan.tasks.map((t) => (
                  <div
                    key={t.id}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${
                      t.done
                        ? "border-emerald-300/30 bg-emerald-400/15"
                        : "border-white/10 bg-white/5"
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
      {widgetType !== "plan" && (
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
      <div className="relative grid grid-cols-3 gap-2 p-3 pb-2">
        {NAV_ITEMS.map(({ label, route, Icon }) => (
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

      {!inWidgetWindow && (
        <p className="relative px-4 pb-3 pt-0.5 text-center text-[10px] leading-relaxed text-white/60">
          {meta.description}. على الحاسوب فعّل «الشاشة العائمة» من الإعدادات ← الودجت، وعلى الهاتف أضف الودجت من الشاشة الرئيسية.
        </p>
      )}
    </div>
  );

  if (inWidgetWindow) {
    return (
      <div dir="rtl" className={`h-screen w-screen overflow-hidden ${widgetType === "dhikr" ? "bg-[#2e1065]" : widgetType === "stats" ? "bg-[#070f1f]" : "bg-[#052e2b]"}`}>
        {card}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background p-4" dir="rtl">
      {card}
    </div>
  );
}
