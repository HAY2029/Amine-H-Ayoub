/**
 * شريط الدخول السريع أعلى صفحة التلاوة:
 * بطاقة واحدة مضغوطة (RTL) تعمل على 360x800 و1280x720 بلا تمرير أفقي:
 * - أكمل من حيث توقفت (آخر سورة/صفحة محفوظة في التخزين المحلي)
 * - السلسلة اليومية من نظام التقدم الموجود
 * - 4 اختصارات: المصحف، التلاوة، الألعاب، المحمّلات أوفلاين (مع عدد الملفات المحمّلة)
 * في الوضع الخفيف: خلفيات صلبة بلا blur أو حركات ثقيلة.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, Download, Flame, Gamepad2, Headphones, PlayCircle } from "lucide-react";
import { getWidgetData } from "@/utils/widget";
import { getOfflineManifest, OFFLINE_MANIFEST_STORAGE_KEY, type OfflineManifest } from "@/data/offlineAudioCache";
import { getLiteMode } from "@/utils/gameFeel";
import { isTauri } from "@/utils/tauriUtils";

interface LastPosition {
  kind: "surah" | "page" | "ayah" | "none";
  surah?: number;
  page?: number;
  label: string;
}

function readNumber(key: string): number {
  try {
    const n = parseInt(localStorage.getItem(key) || "", 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function readLastPosition(): LastPosition {
  const lastSurah = readNumber("audio:lastSurah") || readNumber("mushaf:lastSurah");
  const lastPage = readNumber("mushaf:lastPage");
  const lastAyah = readNumber("mushaf:lastAyah");
  if (lastSurah >= 1 && lastSurah <= 114) {
    return { kind: "surah", surah: lastSurah, page: lastPage || undefined, label: `سورة ${lastSurah}` };
  }
  if (lastPage > 0) {
    return { kind: "page", page: lastPage, label: `الصفحة ${lastPage}` };
  }
  if (lastAyah > 0) {
    return { kind: "ayah", label: `الآية ${lastAyah}` };
  }
  return { kind: "none", label: "ابدأ من الفاتحة" };
}

function readManifestCountSync(): number {
  try {
    const raw = localStorage.getItem(OFFLINE_MANIFEST_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as OfflineManifest;
    return parsed && parsed.entries ? Object.keys(parsed.entries).length : 0;
  } catch {
    return 0;
  }
}

export default function QuickLaunchBar() {
  const navigate = useNavigate();
  const [lite] = useState(() => getLiteMode());
  const [last, setLast] = useState<LastPosition>(() => readLastPosition());
  const [streak, setStreak] = useState<number>(() => {
    try {
      return getWidgetData().streak || 0;
    } catch {
      return 0;
    }
  });
  const [offlineCount, setOfflineCount] = useState<number>(() => readManifestCountSync());

  useEffect(() => {
    const refresh = () => {
      setLast(readLastPosition());
      try {
        setStreak(getWidgetData().streak || 0);
      } catch {
        /* ignore */
      }
      setOfflineCount(readManifestCountSync());
    };
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    let alive = true;
    // Tauri: الفهرس الحقيقي على القرص عبر getOfflineManifest
    if (isTauri()) {
      void getOfflineManifest()
        .then((manifest) => {
          if (alive && manifest?.entries) setOfflineCount(Object.keys(manifest.entries).length);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // تحديث بعد اكتمال أي تحميل صوتي
  useEffect(() => {
    const onProgress = () => {
      setOfflineCount(readManifestCountSync());
    };
    window.addEventListener("mushaf:offlineDownload", onProgress);
    return () => window.removeEventListener("mushaf:offlineDownload", onProgress);
  }, []);

  const continueToLast = () => {
    if (last.kind === "surah" && last.surah) {
      navigate(`/audio?surah=${last.surah}`);
      return;
    }
    if (last.kind === "page") {
      navigate("/mushaf");
      return;
    }
    if (last.kind === "ayah") {
      navigate("/mushaf");
      return;
    }
    navigate("/audio?surah=1");
  };

  const cardClass = lite
    ? "rounded-2xl border border-amber-400/45 bg-white dark:bg-stone-900 px-2.5 py-2 shadow-sm"
    : "rounded-2xl border border-amber-400/40 bg-white/85 dark:bg-stone-900/85 backdrop-blur-md px-2.5 py-2 shadow-[0_6px_18px_rgba(212,175,55,0.12)]";

  const smallBtn =
    "flex flex-col items-center justify-center gap-0.5 rounded-xl border border-amber-300/50 dark:border-stone-700 bg-amber-50/80 dark:bg-stone-800/90 min-h-[48px] px-1 py-1 text-[10px] font-black text-amber-950 dark:text-amber-100 " +
    (lite ? "" : "transition-transform active:scale-95");

  return (
    <section
      dir="rtl"
      aria-label="الدخول السريع"
      className={`${cardClass} w-full max-w-full overflow-hidden`}
      style={{ fontFamily: "'Cairo', sans-serif" }}
    >
      <div className="flex items-stretch gap-2">
        {/* أكمل من حيث توقفت */}
        <button
          type="button"
          onClick={continueToLast}
          className={`flex-1 min-w-0 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-right border ${
            lite
              ? "bg-amber-500 border-amber-600"
              : "bg-gradient-to-l from-amber-500 to-amber-400 border-amber-500/80 shadow-sm hover:from-amber-500 hover:to-amber-300"
          } text-amber-950`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <PlayCircle className="w-5 h-5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-[11px] sm:text-xs font-black truncate">أكمل من حيث توقفت</span>
              <span className="block text-[10px] font-bold opacity-80 truncate">{last.label}</span>
            </span>
          </span>
        </button>

        {/* السلسلة اليومية */}
        <div
          className="shrink-0 flex flex-col items-center justify-center rounded-xl border border-orange-300/60 dark:border-stone-700 bg-orange-50/80 dark:bg-stone-800/90 px-2.5 py-1 min-w-[70px]"
          title="السلسلة اليومية"
        >
          <span className="flex items-center gap-1 text-[15px] font-black text-orange-600 dark:text-orange-300 leading-none">
            <Flame className="w-4 h-4" />
            {streak}
          </span>
          <span className="text-[9px] font-bold text-stone-600 dark:text-stone-300 mt-0.5">يوم متتابع</span>
        </div>
      </div>

      {/* الاختصارات الأربعة */}
      <div className="mt-1.5 grid grid-cols-4 gap-1.5">
        <button type="button" onClick={() => navigate("/mushaf")} className={smallBtn}>
          <BookOpen className="w-4 h-4 text-amber-600" />
          <span>المصحف</span>
        </button>
        <button type="button" onClick={() => navigate("/audio")} className={smallBtn}>
          <Headphones className="w-4 h-4 text-amber-600" />
          <span>التلاوة</span>
        </button>
        <button type="button" onClick={() => navigate("/games")} className={smallBtn}>
          <Gamepad2 className="w-4 h-4 text-amber-600" />
          <span>الألعاب</span>
        </button>
        <button type="button" onClick={() => navigate("/download")} className={smallBtn}>
          <span className="relative flex items-center justify-center">
            <Download className="w-4 h-4 text-emerald-600" />
            {offlineCount > 0 && (
              <span className="absolute -top-1.5 -left-2.5 min-w-[15px] h-[15px] px-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-black flex items-center justify-center">
                {offlineCount}
              </span>
            )}
          </span>
          <span className="truncate">أوفلاين</span>
        </button>
      </div>
    </section>
  );
}
