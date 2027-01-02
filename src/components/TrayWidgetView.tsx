/**
 * ويدجت شريط النظام (سطح المكتب) — نافذة 320x270 بلا إطار.
 * يعرض آية اليوم من بيانات التطبيق، والسورة الحالية، وأزرار تشغيل/التالي
 * المتزامنة مع النافذة الرئيسية عبر أحداث Tauri (player:state-changed / tray:*).
 * لا يوجد عنصر <audio> هنا إطلاقاً.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Gamepad2, Headphones, Maximize2, Pause, Play, SkipForward, Sparkles } from "lucide-react";
import { getWidgetData, getDailyVerse } from "@/utils/widget";
import { getSurahByNumber } from "@/data/quranData";
import { isTauri } from "@/utils/tauriUtils";

interface PlayerStatePayload {
  playing?: boolean;
  surah?: number;
  surahName?: string;
}

interface CurrentTrack {
  surah: number;
  surahName: string;
  playing: boolean;
}

function readInitialTrack(): CurrentTrack {
  let surah = 0;
  try {
    const raw = localStorage.getItem("mushaf:lastSurah") || localStorage.getItem("audio:lastSurah") || "";
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 1 && n <= 114) surah = n;
  } catch {
    /* ignore */
  }
  if (!surah) surah = getDailyVerse().surah;
  const name = getSurahByNumber(surah)?.name || `سورة ${surah}`;
  return { surah, surahName: name, playing: false };
}

async function focusMainWindow(path?: string): Promise<void> {
  try {
    if (path && typeof localStorage !== "undefined") {
      localStorage.setItem("mushaf:widgetNav", path);
    }
  } catch {
    /* ignore */
  }
  if (!isTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("focus_main_window");
  } catch {
    /* ignore */
  }
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().hide();
  } catch {
    /* ignore */
  }
}

async function emitTrayEvent(name: string, payload?: unknown): Promise<void> {
  if (!isTauri()) return;
  try {
    const { emit } = await import("@tauri-apps/api/event");
    await emit(name, payload);
  } catch {
    /* ignore */
  }
}

export default function TrayWidgetView() {
  const [data, setData] = useState(() => getWidgetData());
  const [track, setTrack] = useState<CurrentTrack>(() => readInitialTrack());

  const refresh = useCallback(() => {
    setData(getWidgetData());
    setTrack((prev) => ({
      ...prev,
      surahName: getSurahByNumber(prev.surah)?.name || prev.surahName,
    }));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void import("@tauri-apps/api/event")
      .then(({ listen }) =>
        listen<PlayerStatePayload>("player:state-changed", (event) => {
          const payload = event.payload || {};
          setTrack((prev) => {
            const nextSurah =
              typeof payload.surah === "number" && payload.surah >= 1 && payload.surah <= 114
                ? payload.surah
                : prev.surah;
            return {
              surah: nextSurah,
              surahName:
                payload.surahName ||
                (nextSurah === prev.surah
                  ? prev.surahName
                  : getSurahByNumber(nextSurah)?.name || `سورة ${nextSurah}`),
              playing: typeof payload.playing === "boolean" ? payload.playing : prev.playing,
            };
          });
        }),
      )
      .then((un) => {
        if (cancelled) {
          try { un(); } catch { /* ignore */ }
        } else {
          unlisten = un;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      try { unlisten?.(); } catch { /* ignore */ }
    };
  }, []);

  const verse = useMemo(() => data.verse || getDailyVerse(), [data.verse]);

  const togglePlayback = () => {
    setTrack((prev) => ({ ...prev, playing: !prev.playing }));
    void emitTrayEvent("tray:toggle-playback");
  };

  const nextTrack = () => {
    void emitTrayEvent("tray:next-track");
  };

  return (
    <div
      dir="rtl"
      className="w-screen h-screen overflow-hidden bg-stone-950 text-stone-100 flex flex-col select-none"
      style={{ fontFamily: "'Cairo', sans-serif" }}
    >
      {/* شريط السحب */}
      <div
        data-tauri-drag-region
        className="shrink-0 flex items-center justify-between px-3 py-1.5 bg-gradient-to-l from-amber-700/40 via-stone-900 to-stone-900 border-b border-amber-500/25 cursor-move"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-black text-amber-300">
          <Sparkles className="w-3.5 h-3.5" />
          مصحف أيوب أمين
        </span>
        <span className="text-[10px] font-bold text-stone-400 truncate max-w-[150px]">
          {data.childName ? `${data.childName} · ` : ""}
          {data.dateLabel}
        </span>
      </div>

      {/* آية اليوم */}
      <div className="flex-1 min-h-0 px-3 py-2 flex flex-col justify-center gap-1.5 text-center">
        <p className="text-[13px] leading-relaxed font-bold text-amber-100 line-clamp-3">
          ﴿ {verse.text} ﴾
        </p>
        <p className="text-[10px] font-bold text-amber-400/90">
          سورة {verse.surahName} — الآية {verse.ayah}
        </p>
        <div className="mx-auto mt-0.5 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-stone-800/90 border border-amber-500/25">
          <Headphones className="w-3 h-3 text-amber-400" />
          <span className="text-[10px] font-black text-stone-200 truncate max-w-[170px]">
            {track.surahName} — {track.playing ? "قيد التلاوة" : "متوقف"}
          </span>
        </div>
      </div>

      {/* أزرار التشغيل */}
      <div className="shrink-0 flex items-center justify-center gap-3 px-3 pb-2">
        <button
          type="button"
          onClick={nextTrack}
          title="السورة التالية"
          aria-label="السورة التالية"
          className="w-11 h-11 rounded-full bg-stone-800 hover:bg-stone-700 border border-stone-600/60 flex items-center justify-center text-stone-100 active:scale-95 transition-transform"
        >
          <SkipForward className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={togglePlayback}
          title={track.playing ? "إيقاف مؤقت" : "تشغيل التلاوة"}
          aria-label={track.playing ? "إيقاف مؤقت" : "تشغيل التلاوة"}
          className="w-14 h-14 rounded-full bg-gradient-to-b from-amber-400 to-amber-600 hover:from-amber-300 hover:to-amber-500 text-stone-950 flex items-center justify-center shadow-lg active:scale-95 transition-transform"
        >
          {track.playing ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current" />}
        </button>
        <button
          type="button"
          onClick={() => void focusMainWindow()}
          title="فتح التطبيق"
          aria-label="فتح التطبيق"
          className="w-11 h-11 rounded-full bg-stone-800 hover:bg-stone-700 border border-stone-600/60 flex items-center justify-center text-stone-100 active:scale-95 transition-transform"
        >
          <Maximize2 className="w-5 h-5" />
        </button>
      </div>

      {/* اختصارات سريعة */}
      <div className="shrink-0 grid grid-cols-3 gap-1.5 px-3 pb-3">
        <button
          type="button"
          onClick={() => void focusMainWindow("/mushaf")}
          className="h-8 rounded-lg bg-stone-800 hover:bg-amber-900/50 border border-amber-500/20 flex items-center justify-center gap-1 text-[10px] font-black text-amber-100 active:scale-95 transition-transform"
        >
          <BookOpen className="w-3.5 h-3.5" /> المصحف
        </button>
        <button
          type="button"
          onClick={() => void focusMainWindow("/audio")}
          className="h-8 rounded-lg bg-stone-800 hover:bg-amber-900/50 border border-amber-500/20 flex items-center justify-center gap-1 text-[10px] font-black text-amber-100 active:scale-95 transition-transform"
        >
          <Headphones className="w-3.5 h-3.5" /> التلاوة
        </button>
        <button
          type="button"
          onClick={() => void focusMainWindow("/games")}
          className="h-8 rounded-lg bg-stone-800 hover:bg-amber-900/50 border border-amber-500/20 flex items-center justify-center gap-1 text-[10px] font-black text-amber-100 active:scale-95 transition-transform"
        >
          <Gamepad2 className="w-3.5 h-3.5" /> الألعاب
        </button>
      </div>
    </div>
  );
}
