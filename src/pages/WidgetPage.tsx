import { useCallback, useEffect, useState } from "react";
import { BookOpen, Clock, Flame, LayoutGrid, Minus, Pin, Sparkles, Star, X } from "lucide-react";
import { getWidgetData, WIDGET_NAV_KEY, type WidgetData } from "@/utils/widget";
import { isTauri } from "@/utils/tauriUtils";

const NAV_ITEMS: { label: string; route: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { label: "التلاوات", route: "/audio", Icon: BookOpen },
  { label: "المصحف", route: "/mushaf", Icon: Sparkles },
  { label: "الألعاب", route: "/games", Icon: Star },
];

/** ودجت «آية اليوم» — يُعرض كنافذة عائمة على الحاسوب وصفحة معاينة في المتصفح. */
export default function WidgetPage() {
  const [data, setData] = useState<WidgetData>(() => getWidgetData());
  const [inWidgetWindow, setInWidgetWindow] = useState(false);
  const [pinned, setPinned] = useState(true);

  const refresh = useCallback(() => setData(getWidgetData()), []);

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
    const events = ["focus", "storage", "mushaf:coins", "mushaf:activeprofile", "mushaf:reading_progress", "mushaf:plan"];
    events.forEach((ev) => window.addEventListener(ev, refresh));
    return () => {
      window.clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, refresh));
    };
  }, [refresh]);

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

  const card = (
    <div
      className={`relative flex w-full flex-col overflow-hidden border-2 border-amber-400/50 bg-gradient-to-b from-[#065f46] via-[#053b33] to-[#0b1220] text-white shadow-[0_20px_60px_-20px_rgba(0,0,0,0.7)] ${
        inWidgetWindow ? "h-screen rounded-none" : "max-w-sm rounded-[1.8rem]"
      }`}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08]"
        style={{ backgroundImage: "radial-gradient(circle, #fde68a 1.2px, transparent 1.3px)", backgroundSize: "20px 20px" }}
      />

      {/* الشريط العلوي — اسحب منه لتحريك النافذة */}
      <div
        data-tauri-drag-region
        className={`relative flex items-center justify-between gap-2 px-4 pt-3.5 pb-2 ${inWidgetWindow ? "cursor-move select-none" : ""}`}
      >
        <div data-tauri-drag-region className="flex items-center gap-2 min-w-0">
          <img src="/pwa-192x192.png" alt="" data-tauri-drag-region className="h-8 w-8 rounded-xl border border-amber-300/50 object-cover" />
          <div data-tauri-drag-region className="min-w-0">
            <p data-tauri-drag-region className="truncate text-xs font-black text-amber-200">مصحف أيوب أمين</p>
            <p data-tauri-drag-region className="truncate text-[10px] text-emerald-100/80">{data.dateLabel}</p>
          </div>
        </div>
        {inWidgetWindow ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void winAction("pin")}
              title={pinned ? "إلغاء التثبيت فوق النوافذ" : "تثبيت فوق النوافذ"}
              aria-label="تثبيت"
              className={`flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 transition ${pinned ? "bg-amber-400/30 text-amber-200" : "bg-white/10 text-white/70"}`}
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void winAction("minimize")}
              title="تصغير"
              aria-label="تصغير"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/80"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void winAction("close")}
              title="إغلاق الودجت"
              aria-label="إغلاق"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-red-500/30 text-red-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <span className="rounded-full border border-amber-300/40 bg-amber-300/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">
            <LayoutGrid className="ml-1 inline h-3 w-3" />
            ودجت
          </span>
        )}
      </div>

      {/* آية اليوم */}
      <div className="relative mx-3 mt-1 flex-1 rounded-2xl border border-amber-300/25 bg-black/20 px-4 py-4 flex flex-col items-center justify-center text-center min-h-0">
        <span className="mb-2 inline-flex items-center gap-1 rounded-full bg-amber-300/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
          <Sparkles className="h-3 w-3" /> آية اليوم
        </span>
        <p
          className="text-[19px] leading-[1.9] font-bold text-amber-50 drop-shadow"
          style={{ fontFamily: "'Amiri', 'Scheherazade New', 'Traditional Arabic', serif" }}
          dir="rtl"
        >
          {data.verse.text}
        </p>
        <p className="mt-2 text-[11px] font-bold text-emerald-200/90">
          سورة {data.verse.surahName} • الآية {data.verse.ayah}
        </p>
      </div>

      {/* الإحصائيات */}
      <div className="relative grid grid-cols-3 gap-2 px-3 pt-3">
        <div className="rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-center">
          <Star className="mx-auto mb-0.5 h-4 w-4 text-amber-300" />
          <div className="text-sm font-black">{data.stars.toLocaleString("en-US")}</div>
          <div className="text-[9px] font-bold text-emerald-100/70">نجمة</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-center">
          <Flame className="mx-auto mb-0.5 h-4 w-4 text-orange-400" />
          <div className="text-sm font-black">{data.streak}</div>
          <div className="text-[9px] font-bold text-emerald-100/70">يوم متتالي</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-center">
          <Clock className="mx-auto mb-0.5 h-4 w-4 text-emerald-300" />
          <div className="text-sm font-black">
            {data.minutes}/{data.goal}
          </div>
          <div className="text-[9px] font-bold text-emerald-100/70">دقيقة اليوم</div>
        </div>
      </div>

      {/* شريط تقدّم الورد اليومي */}
      <div className="relative px-4 pt-3">
        <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-emerald-100/80">
          <span>{data.childName ? `ورد ${data.childName} اليومي` : "وردك اليومي"}</span>
          <span>{data.progressPct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-l from-amber-300 to-emerald-400 transition-all duration-500"
            style={{ width: `${Math.max(4, data.progressPct)}%` }}
          />
        </div>
      </div>

      {/* أزرار الوصول السريع */}
      <div className="relative grid grid-cols-3 gap-2 p-3">
        {NAV_ITEMS.map(({ label, route, Icon }) => (
          <button
            key={route}
            type="button"
            onClick={() => void go(route)}
            className="flex flex-col items-center gap-1 rounded-xl border border-amber-300/25 bg-white/10 px-2 py-2 text-[11px] font-extrabold text-amber-50 transition active:scale-95 hover:bg-white/20"
          >
            <Icon className="h-4 w-4 text-amber-300" />
            {label}
          </button>
        ))}
      </div>

      {!inWidgetWindow && (
        <p className="relative px-4 pb-3 text-center text-[10px] leading-relaxed text-emerald-100/70">
          هذه معاينة الودجت. على الحاسوب افتحه من الإعدادات ← «الودجت» ليظهر كنافذة عائمة، وعلى الهاتف أضفه من الشاشة الرئيسية.
        </p>
      )}
    </div>
  );

  if (inWidgetWindow) return <div className="h-screen w-screen overflow-hidden bg-[#053b33]">{card}</div>;

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background p-4" dir="rtl">
      {card}
    </div>
  );
}
