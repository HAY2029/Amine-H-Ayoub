import React from "react";
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, startTransition } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Play, Pause, Maximize2, Minimize2, X, Shuffle, Pencil, Check, Settings, SplitSquareHorizontal, SplitSquareVertical, Volume2, VolumeX, Menu, Eye, EyeOff, List, Lock, Baby, Bookmark as BookmarkIcon, Trash2, Plus, Wrench, Headphones, Download, Mic, Repeat, Palette, LayoutGrid, GripVertical, SkipForward, SkipBack, Sun, Moon, Layers, Search, Sparkles, ToggleRight, GraduationCap, Square, BookmarkCheck, RefreshCw, Users, BookOpen, SlidersHorizontal, HelpCircle, ImageOff } from "lucide-react";
import { createPortal } from "react-dom";
import { getAudioPath as audioPath, getFallbackAudioUrl, getArchiveGatewayAudioUrl, reportHuggingFaceFailure, getSurahAudioUrl, getCustomAudioUrl } from "@/data/audioUrls";
import { supabase, hasValidSupabaseKey } from "@/lib/supabase";
import { getPageAyahBoxes, PAGE_IMAGE_SIZE, AyahBox, getSavedAyahCoordinates, boxToPercentRect, AYAH_COORDINATES } from "@/data/ayahCoordinates";
import { partSequence, type PartStep } from "@/data/ayahParts";
import { getTheme, toggleTheme, setTheme } from "@/utils/theme";
import DayNightSwitch from "@/components/ui/DayNightSwitch";
import AppFooter from "@/components/AppFooter";
import AppNav from "@/components/AppNav";
import { getSavedTimings, getSurahTimings, getAyahTimeBounds, AYAH_TIMINGS, syncTimingsFromServer } from "@/data/ayahTimings";
import { getSurahServerUrl, getSavedLinks, getSurahLink, saveSurahLink, initDefaultLinks, syncLinksFromServer } from "@/data/surahLink";
import { getSurahSegments, SurahSegment, getOrderedSegments, createAlternatingSegments, saveSurahSegments } from "@/data/surahSegments";
import { getCustomPages, getAllPageImages, getPageOrder, getPageOrderSrcs, savePageOrder, normalizeImageKey, isBogusSrc, sanitizePageOrder, pageNumForKey, syncCustomPagesFromServer, syncAllPageImagesFromServer, getLocalShadingCustomColor } from "@/data/customPages";
import { getPageSurahRegions } from "@/data/surahRegions";
import { addReadingMinutes, addCoins, kidsEnabled as getKidsEnabled, getProfile, getProgress, isPureMode, setAppMode, isGamesLocked } from "@/data/kidsProfile";
import { recordTodayActivity } from "@/data/kidsBadges";
import { awardReadingStars } from "@/data/readingStars";

import { getBookmarks, addBookmark, removeBookmark, Bookmark } from "@/data/bookmarks";
import { isKidsMode, setKidsLocked, hasKidsPin, unlockParentSession } from "@/data/kidsLock";
import ParentalGateModal from "@/components/ParentalGateModal";
import { toast } from "@/hooks/use-toast";
import { CODE_QURAN_PAGES } from "@/data/staticPages";
import { surahs as ALL_SURAHS } from "@/data/surahs";
import { ensureCorpus, searchWord, normalizeArabic, type SearchHit } from "@/data/quranText";
import {
  getLocalShadingSettings,
  saveShadingToServer,
  syncShadingFromServer,
  hexToRgba,
  getAyahShadingStyle,
  PRESET_SHADING_COLORS,
  type ShadingSettings
} from "@/services/shadingSyncService";
import { isTauri, checkOfflineStatus, getOfflineAudioUrl, downloadSurah, listenToDownloadProgress } from "../utils/tauriUtils";
import { getTauriOfflineObjectUrl, isAudioCachedOffline, resolvePlayableAudioUrl, resolveMushafAudioUrl } from "@/data/offlineAudioCache";
import { downloadSurahOffline, type SurahDownloadProgress } from "@/data/offlineDownload";
import {
  clearSurahDownloadState,
  getDownloadState,
  subscribeDownloadingMap,
} from "@/data/downloadState";
import { useAudioContext, getAudioRouteEpoch, isAudioRouteEpochCurrent } from "@/contexts/audioContext";
import SplitViewPanel from "@/components/SplitViewPanel";
import SurahDownloadModal from "@/components/SurahDownloadModal";
import AyahRangePlayer from "@/components/AyahRangePlayer";
import ReaderAudioHud from "@/components/ReaderAudioHud";
import { getReaderPrefs, saveReaderPrefs, type ReaderRange } from "@/data/readerPrefs";
import { updateMediaSession, setMediaPlaybackState, isBackgroundAudioEnabled } from "@/utils/backgroundAudio";
import { downloadShadedMushafZip } from "@/utils/shadingHtmlExport";

// ألوان التظليل — الثيمات الجاهزة أدناه تحمل القيم (ذهبي/نعناعي/وردي)
const SHADING_HIDE_KEY = "mushaf:hideShading";
const SHADING_OPACITY_KEY = "mushaf:shadingOpacity:v1";
const SHADING_THEME_KEY = "mushaf:shadingTheme:v1";

// === أنماط التظليل الجاهزة (ثيمات) — تُطبَّق فوراً وتُحفظ ===
interface ShadingTheme {
  key: string; label: string;
  defaultFill: string; defaultStroke: string;
  teacher: { bg: string; glow: string; text: string };
  kids: { bg: string; glow: string; text: string };
}
const SHADING_THEMES: ShadingTheme[] = [
  {
    key: "gold", label: "ذهبي",
    defaultFill: "rgba(250,204,21,0.18)", defaultStroke: "rgba(180,130,20,0.55)",
    teacher: { bg: "rgba(250,204,21,0.45)", glow: "rgba(217,119,6,0.9)", text: "#92400e" },
    kids: { bg: "rgba(56,189,248,0.45)", glow: "rgba(2,132,199,0.9)", text: "#075985" },
  },
  {
    key: "mint", label: "نعناعي",
    defaultFill: "rgba(52,211,153,0.16)", defaultStroke: "rgba(5,150,105,0.5)",
    teacher: { bg: "rgba(52,211,153,0.45)", glow: "rgba(4,120,87,0.9)", text: "#065f46" },
    kids: { bg: "rgba(251,191,36,0.45)", glow: "rgba(180,83,9,0.9)", text: "#92400e" },
  },
  {
    key: "rose", label: "وردي",
    defaultFill: "rgba(244,114,182,0.15)", defaultStroke: "rgba(190,24,93,0.5)",
    teacher: { bg: "rgba(244,114,182,0.45)", glow: "rgba(157,23,77,0.9)", text: "#831843" },
    kids: { bg: "rgba(167,139,250,0.45)", glow: "rgba(109,40,217,0.9)", text: "#4c1d95" },
  },
];

// === القارئ يقرأ الثيم المحفوظ (localStorage) ===
function loadShadingTheme(): ShadingTheme {
  try {
    const k = localStorage.getItem(SHADING_THEME_KEY);
    return SHADING_THEMES.find(t => t.key === k) || SHADING_THEMES[0];
  } catch { return SHADING_THEMES[0]; }
}

// === Page naming from settings ===
const PAGE_NAMES_KEY = "mushaf:pageNames:v1";

function getCustomPageNames(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PAGE_NAMES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

async function saveCustomPageName(pageSrc: string, name: string) {
  const all = getCustomPageNames();
  if (name.trim()) {
    all[pageSrc] = name.trim();
  } else {
    delete all[pageSrc];
  }
  localStorage.setItem(PAGE_NAMES_KEY, JSON.stringify(all));
  try {
    if (hasValidSupabaseKey()) {
      // void — الاستعلام يعيد PostgrestFilterBuilder (وليس Promise) فننتظره يدوياً بـ then
      await Promise.resolve(supabase.from("store").upsert({ key: PAGE_NAMES_KEY, value: all }));
    }
  } catch (e) {
    console.error("Save page name error:", e);
  }
}

function getPageDisplayName(page: { name: string; src: string }): string {
  const custom = getCustomPageNames();
  return custom[page.src] || page.name;
}

/** Fisher-Yates shuffle */
function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Speaker = "teacher" | "kids";
type PlayMode = "teacher" | "kids" | "both";
const PLAY_MODE_STORAGE_KEY = "mushaf:playMode:v1";

const STORAGE_KEY = "mushaf:lastPage";
const MUSHAF_LAST_SURAH = "mushaf:lastSurah";
const MUSHAF_LAST_TIME = "mushaf:lastTime";

interface SurahAudio { name: string; number: number; src: string; ayahCount: number; ayahs?: string[]; }
interface PageInfo { name: string; src: string; surahs: SurahAudio[]; pageNumber?: number; }

/**
 * لوحة إجراءات الآية (تفتح عند الضغط على آية):
 * تصميم واحد يُعرض كبطاقة عائمة على الحاسوب، وكدرج سفلي ثابت على الهاتف
 * حتى لا تُقصّ أطرافه ولا يخرج زر الإغلاق خارج الشاشة.
 */
function AyahActionsPanel({
  title, playing, onClose, onPlay, onStop, onRange, onSetStart, onSetEnd,
}: {
  title: string;
  playing: boolean;
  onClose: () => void;
  onPlay: () => void;
  onStop: () => void;
  onRange: () => void;
  onSetStart: () => void;
  onSetEnd: () => void;
}) {
  const actionBase = "flex min-h-9 items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-bold transition-all active:scale-[0.98] cursor-pointer";
  return (
    <div
      dir="rtl"
      className="flex w-full flex-col gap-2 rounded-2xl border border-amber-500/45 bg-[#141410] p-2.5 text-right text-stone-100 shadow-2xl ring-1 ring-black/50"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400" />
          <span className="truncate font-amiri text-[13px] font-bold text-amber-300">{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          title="إغلاق"
          className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full bg-white/5 text-stone-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {playing ? (
          <button
            type="button"
            onClick={onStop}
            className={`${actionBase} border border-rose-500/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30`}
          >
            <Square className="h-4 w-4 fill-current" />
            <span>إيقاف للآية</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onPlay}
            className={`${actionBase} bg-gradient-to-l from-amber-600 to-amber-400 font-black text-stone-950 shadow-md shadow-amber-500/20 hover:brightness-110`}
          >
            <Play className="h-4 w-4 fill-current" />
            <span>تشغيل الآية</span>
          </button>
        )}
        <button
          type="button"
          onClick={onRange}
          className={`${actionBase} border border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25`}
        >
          <Layers className="h-4 w-4 text-amber-300" />
          <span>من ← إلى</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-2">
        <button
          type="button"
          onClick={onSetStart}
          className={`${actionBase} border border-sky-500/30 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25`}
        >
          <BookmarkCheck className="h-4 w-4 text-sky-300" />
          <span>تعيين كبداية</span>
        </button>
        <button
          type="button"
          onClick={onSetEnd}
          className={`${actionBase} border border-emerald-500/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25`}
        >
          <Check className="h-4 w-4 text-emerald-300" />
          <span>تعيين كنهاية</span>
        </button>
      </div>
    </div>
  );
}

// صفحات المصحف المدمجة داخل الكود محلياً لضمان جاهزية فورية (0ms) بلا أي اتصال بسيرفر
const BASE_PAGES: PageInfo[] = CODE_QURAN_PAGES;

const SPEAKER_LABELS: Record<Speaker, string> = { teacher: "المعلم", kids: "الأطفال" };

// سرعات التلاوة المتاحة في الشريط العائم (دورة بنقرة)
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

function QuranReader() {
  const navigate = useNavigate();
  const safeNavigate = (to: string) => {
    startTransition(() => {
      navigate(to);
    });
  };
  const { simultaneousMode, setSimultaneousMode } = useAudioContext();

  const [customPageList, setCustomPageList] = useState(() => getCustomPages());
  const [customImgs, setCustomImgs] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem("mushaf:cachedCustomImgs:v1");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [orderVersion, setOrderVersion] = useState(0);
  const [pageDataReady, setPageDataReady] = useState(true);
  // هل انتهى تحميل صور الصفحات؟ (قبل ذلك لا نحكم على صفحة بأنها «لا تعمل»)
  const [imgsReady, setImgsReady] = useState(false);

  // اختصار لوحة المفاتيح Z لفتح إعدادات التظليل
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'z' || e.key === 'Z' || e.key === 'ئ') {
        navigate("/settings");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate]);

  // تحديث محلي فوري ثم مزامنة الصور المرفوعة مع السيرفر
  useEffect(() => {
    const refresh = () => { 
      setCustomPageList(getCustomPages()); 
      getAllPageImages().then(imgs => {
        setCustomImgs(imgs);
        setImgsReady(true);
      }).catch(() => { setImgsReady(true); });
      setBookmarks(getBookmarks()); 
      setOrderVersion(v => v + 1);
      setPageDataReady(true);
    };
    refresh();
    syncCustomPagesFromServer()
      .then(() => syncAllPageImagesFromServer())
      .then(imgs => {
        if (imgs) setCustomImgs(prev => ({ ...prev, ...imgs }));
        setCustomPageList(getCustomPages());
        setOrderVersion(v => v + 1);
      })
      .catch(() => {});
    const onFocus = () => refresh();
    const onVis = () => refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("mushaf:sync_complete", refresh);
    return () => { 
      window.removeEventListener("focus", onFocus); 
      document.removeEventListener("visibilitychange", onVis); 
      window.removeEventListener("mushaf:sync_complete", refresh);
    };
  }, []);
  
  // مسار الصورة (مخصص مرفوع من الذاكرة/السيرفر أو محلي مباشر)
  const imgSrcFor = (src: string) => {
    const norm = normalizeImageKey(src) || "";
    const custom = customImgs[src] || (norm ? customImgs[norm] : undefined);
    if (custom && (custom.startsWith("data:") || custom.startsWith("http") || custom.startsWith("blob:"))) {
      return custom;
    }
    // صفحة مخصّصة بلا صورة متاحة: معرّفها (custom:…) ليس رابطاً، فتحميله كصورة
    // يُنتج خطأ net::ERR_UNKNOWN_URL_SCHEME في الطرفية. نُرجع فراغاً بدلاً منه.
    if (src.startsWith("custom:") || src.startsWith("/custom:")) return "";
    return src;
  };

  const imgFallbackFor = useCallback((_src: string): string | null => null, []);

  // تتبّع تحميل صور الصفحات: لا نُظهر التظليل إلا بعد ظهور الصورة (يمنع «تظليل فوق صفحة فارغة»)
  const [loadedImgs, setLoadedImgs] = useState<Set<string>>(() => new Set());
  const markLoaded = useCallback((src: string) => setLoadedImgs(prev => (prev.has(src) ? prev : new Set(prev).add(src))), []);


  // تتبّع وقت القراءة والدراسة وتسجيله في الإحصائيات والأوسمة
  useEffect(() => {
    let accumulatedSecs = 0;
    const flushMinutes = (silent = false) => {
      if (accumulatedSecs >= 5) {
        const elapsed = accumulatedSecs;
        const mins = Math.round((elapsed / 60) * 10) / 10;
        accumulatedSecs = 0;
        if (mins > 0) {
          const { justUnlocked } = addReadingMinutes(mins);
          recordTodayActivity();
          // نقاط القراءة: نفس نظام الرئيسية — تُحسب بدقة حسب الثواني الفعلية بلا فقدان أي جزء
          const stars = awardReadingStars(elapsed);
          // نقاط مجانية يومية: +5 نجوم مرة واحدة كل يوم عند قراءة/استماع 5 دقائق
          try {
            const bonusKey = `mushaf:readingFreeBonus:${new Date().toISOString().slice(0, 10)}`;
            if (!localStorage.getItem(bonusKey)) {
              localStorage.setItem(bonusKey, "1");
              addCoins(5);
              if (!silent) toast({ title: "+5 نقاط مجانية يومية للقراءة!" });
            }
          } catch { /* ignore */ }
          if (justUnlocked) {
            toast({ title: "أحسنت! اكتمل وقت الاستماع وفتحت الألعاب" });
            if (!silent && getProfile().autoOpenGames !== false) {
              navigate("/games", { replace: true });
            }
          } else if (!silent && stars > 0) {
            toast({ title: `+${stars} نقاط من القراءة` });
          }
        }
      }
    };

    // نحتسب الزمن من ساعة الصوت (currentTime) لا من عدّاد مؤقّت:
    // المتصفح يخفض تردّد setInterval في الخلفية فكانت دقائق الاستماع تضيع.
    let last1: number | null = null;
    let last2: number | null = null;
    const mediaDelta = (el: HTMLAudioElement | null, prev: number | null): { prev: number | null; delta: number } => {
      if (!el || !isFinite(el.currentTime)) return { prev, delta: 0 };
      const t = el.currentTime;
      if (prev === null) return { prev: t, delta: 0 };
      // قفزات السحب أو تبديل السورة ليست استماعاً
      const d = (el.paused || el.ended || t - prev <= 0 || t - prev > 90) ? 0 : t - prev;
      return { prev: t, delta: d };
    };
    const accountPlayback = () => {
      const d1 = mediaDelta(audioRef.current, last1);
      last1 = d1.prev;
      const d2 = mediaDelta(audioRef2?.current ?? null, last2);
      last2 = d2.prev;
      // المعلم والطفل قد يعملان معاً — نحتسب الأكبر فقط حتى لا تتضاعف الدقائق
      const delta = Math.max(d1.delta, d2.delta);
      if (delta > 0) accumulatedSecs += delta;
      // حفظ تلقائي دوري كل 20 ثانية بهدوء لضمان عدم ضياع الدقائق
      if (accumulatedSecs >= 20) flushMinutes(true);
    };

    const handleVisOrPageHide = () => {
      if (document.visibilityState === "hidden") {
        accountPlayback();
        flushMinutes(true);
      }
    };

    document.addEventListener("timeupdate", accountPlayback, true);
    window.addEventListener("pagehide", handleVisOrPageHide);
    window.addEventListener("beforeunload", handleVisOrPageHide);
    document.addEventListener("visibilitychange", handleVisOrPageHide);
    const id = setInterval(accountPlayback, 8000);

    return () => {
      clearInterval(id);
      document.removeEventListener("timeupdate", accountPlayback, true);
      window.removeEventListener("pagehide", handleVisOrPageHide);
      window.removeEventListener("beforeunload", handleVisOrPageHide);
      document.removeEventListener("visibilitychange", handleVisOrPageHide);
      accountPlayback();
      flushMinutes(true);
    };
  }, []);
  // === تطبيق ترتيب الصفحات المحفوظ من الإعدادات (دالة عادية قبل pages) ===
  const applyPageOrder = (allPages: PageInfo[]): PageInfo[] => {
    try {
      // المفتاح الموحّد الذي تكتبه صفحة الترتيب/الرفع/القارئ هو "mushaf:pageOrder:v1".
      // (كان القارئ يقرأ مفتاحاً قديماً "mushaf:customPageOrder:v1" — سبب بقاء الترتيب
      //  القديم بصفحة "0" والمكرّرات رغم إصلاح صفحة الترتيب.)
      const ORDER_KEYS = ["mushaf:pageOrder:v1", "mushaf:customPageOrder:v1"];
      let rawOrder: string | null = null;
      let usedKey = ORDER_KEYS[0];
      for (const k of ORDER_KEYS) {
        const v = localStorage.getItem(k);
        if (v) { rawOrder = v; usedKey = k; break; }
      }
      // إن وُجد المفتاح القديم فقط، نُرحّل قيمته إلى المفتاح الموحّد ونحذف القديم نهائياً
      // حتى لا يعود الترتيب القديم (بصفحة "0" والمكرّرات) بعد إصلاح المفتاح.
      if (rawOrder && usedKey === ORDER_KEYS[1]) {
        try {
          localStorage.setItem(ORDER_KEYS[0], rawOrder);
          localStorage.removeItem(ORDER_KEYS[1]);
          usedKey = ORDER_KEYS[0];
        } catch { /* ignore */ }
      }
      if (!rawOrder) return allPages;
      let order = JSON.parse(rawOrder) as unknown[];
      if (!Array.isArray(order) || order.length === 0) return allPages;
      // دعم النسخ التي حفظت فهارس (number[]) بدل srcs
      if (typeof order[0] === "number") {
        order = (order as number[]).map(k => allPages[k]?.src).filter(Boolean);
      }
      const validSrcs = new Set(allPages.map(p => p.src));
      const seenOrder = new Set<string>();
      const cleanOrder: string[] = [];
      for (const raw of order as string[]) {
        const norm = normalizeImageKey(String(raw));
        if (!norm || isBogusSrc(norm)) continue;    // "0.jpg" خاطئة دائماً
        if (!validSrcs.has(norm)) continue;          // غير موجودة
        if (seenOrder.has(norm)) continue;           // مكرّر
        seenOrder.add(norm);
        cleanOrder.push(norm);
      }
      // إن كان الترتيب كله خاطئاً/فارغاً → تجاهله واحذفه
      if (cleanOrder.length === 0) {
        try { localStorage.removeItem(usedKey); } catch { /* ignore */ }
        return allPages;
      }
      if (cleanOrder.length !== order.length) {
        try { localStorage.setItem(usedKey, JSON.stringify(cleanOrder)); } catch { /* ignore */ }
      }
      // الفاتحة أولاً دائماً (لو جاء ترتيب قديم بصفحة غريبة في الصدارة)
      const isFatihaPage = (src: string) => /fatiha|(\b|\/)0\.jpg$/i.test(src);
      const firstNonFatiha = cleanOrder.findIndex(src => !isFatihaPage(src));
      if (firstNonFatiha > 0) {
        const fIdx = cleanOrder.findIndex(src => isFatihaPage(src));
        if (fIdx > 0) {
          const [f] = cleanOrder.splice(fIdx, 1);
          cleanOrder.unshift(f);
        }
      }
      const pageMap = new Map<string, PageInfo>();
      allPages.forEach(p => pageMap.set(p.src, p));
      
      const ordered: PageInfo[] = [];
      const added = new Set<string>();
      const addedPageNums = new Set<number>();
      
      for (const src of cleanOrder) {
        if (pageMap.has(src) && !added.has(src)) {
          const page = pageMap.get(src)!;
          const pNum = page.pageNumber || pageNumForKey(src);
          if (pNum && pNum !== Number.MAX_SAFE_INTEGER && addedPageNums.has(pNum)) continue;
          ordered.push(page);
          added.add(src);
          if (pNum && pNum !== Number.MAX_SAFE_INTEGER) addedPageNums.add(pNum);
        }
      }
      
      for (const p of allPages) {
        if (!added.has(p.src)) {
          const pNum = p.pageNumber || pageNumForKey(p.src);
          if (pNum && pNum !== Number.MAX_SAFE_INTEGER && addedPageNums.has(pNum)) continue;
          ordered.push(p);
          added.add(p.src);
          if (pNum && pNum !== Number.MAX_SAFE_INTEGER) addedPageNums.add(pNum);
        }
      }
      
      return ordered.length > 0 ? ordered : allPages;
    } catch {
      return allPages;
    }
  };

  const pages = useMemo<PageInfo[]>(() => {
    // منع تكرار أي صفحة في المصحف نهائياً (الفاتحة وسائر صفحات جزء عم والقرآن)
    const dedupeMap = new Map<string, PageInfo>();
    const seenPageNums = new Set<number>();
    const normKey = (p: PageInfo) => normalizeImageKey(p.src) || p.src;
    
    CODE_QURAN_PAGES.forEach(p => {
      if (p && p.src) {
        const k = normKey(p);
        const pNum = p.pageNumber || pageNumForKey(k);
        if (pNum && pNum !== Number.MAX_SAFE_INTEGER && seenPageNums.has(pNum)) return;
        if (!dedupeMap.has(k)) {
          dedupeMap.set(k, p);
          if (pNum && pNum !== Number.MAX_SAFE_INTEGER) seenPageNums.add(pNum);
        }
      }
    });

    // السور المتوفّرة في الصفحات المدمجة — لتمييز الصفحات المضافة المكرّرة
    const coveredSurahs = new Set<number>();
    dedupeMap.forEach((p) => p.surahs.forEach((s) => coveredSurahs.add(s.number)));

    customPageList.forEach(cp => {
      if (!cp || !cp.src) return;
      const k = normalizeImageKey(cp.src) || cp.src;
      if (dedupeMap.has(k)) return;
      const regions = getPageSurahRegions(cp.src);
      const boxes = getPageAyahBoxes(cp.src);

      // صفحة مضافة بلا صورة ولا بيانات سور (بقايا «استعادة» قديمة): لا تُفتح إطلاقاً،
      // فلا تظهر في الفهرس ولا في التنقل — هذه هي الصفحات الزائدة التي لا تعمل.
      if (imgsReady && cp.src.startsWith("custom:")) {
        const hasImg = !!(customImgs[cp.src] || customImgs[k]);
        if (!hasImg && !regions?.length && !boxes.length) return;
      }

      const surahNums: number[] = [];
      const seenSurahs = new Set<number>();
      const pushSurah = (n?: number) => {
        if (n && n > 0 && !seenSurahs.has(n)) {
          seenSurahs.add(n);
          surahNums.push(n);
        }
      };
      regions?.forEach(r => pushSurah(r.surah));
      boxes?.forEach(b => pushSurah(b.surah));
      pushSurah(cp.surah);

      const builtSurahs = surahNums.map(num => {
        const meta = ALL_SURAHS.find(s => s.number === num);
        const region = regions?.find(r => r.surah === num);
        const ayahCount =
          new Set(boxes.filter(b => b.surah === num && b.ayah > 0).map(b => b.ayah)).size ||
          meta?.ayahCount || 0;
        return {
          name: region?.name || meta?.name || `سورة ${num}`,
          number: num,
          src: audioPath(num),
          ayahCount,
        };
      });

      // الصفحة رقم 0 هي الفاتحة دائماً (0.jpg): نُوحّدها قبل فحص التكرار
      const rawNum = pageNumForKey(cp.src);
      const parsedNum = rawNum === 0 ? 1 : rawNum;

      // 1) صفحة مضافة تحمل رقم صفحة موجود بالفعل (صفحة مدمجة أو نسخة مرفوعة سابقاً):
      //    لا نُضيفها حتى لا تتكرّر أرقام الصفحات في الفهرس وتُحجب الصفحة الأصلية.
      if (parsedNum !== Number.MAX_SAFE_INTEGER && seenPageNums.has(parsedNum)) return;

      // 2) صفحة «مستعادة»/«افتراضية» بلا رقم وبلا أي بيانات سور: صفحة لا تعمل،
      //    فلا نعرضها في الفهرس ولا في التنقل.
      if (
        parsedNum === Number.MAX_SAFE_INTEGER &&
        surahNums.length === 0 &&
        /مستعادة|افتراضي/.test(cp.name || "")
      ) return;

      // 3) صفحة مضافة بلا رقم وكل سورها موجودة أصلاً في المصحف المدمج = نسخة مكرّرة.
      if (
        parsedNum === Number.MAX_SAFE_INTEGER &&
        surahNums.length > 0 &&
        surahNums.every((n) => coveredSurahs.has(n))
      ) return;

      if (parsedNum !== Number.MAX_SAFE_INTEGER) seenPageNums.add(parsedNum);
      dedupeMap.set(k, {
        name: cp.name || `صفحة مضافة`,
        src: cp.src,
        pageNumber: parsedNum !== Number.MAX_SAFE_INTEGER ? parsedNum : undefined,
        surahs: builtSurahs,
      });
    });

    const allPages = Array.from(dedupeMap.values());

    return applyPageOrder(allPages);
  }, [orderVersion, customPageList, customImgs, imgsReady]);

  // === حالة الصفحة: نحفظ src الصفحة (لا الفهرس) ليظل الموضع صحيحاً بعد تحميل صور السيرفر ===
  const [currentPage, setCurrentPage] = useState(() => {
    // المحاولة الأولى: قراءة src المحفوظة
    const savedSrc = localStorage.getItem(STORAGE_KEY + ":src");
    if (savedSrc) {
      // سنحاول إيجاد الفهرس بعد تحميل الصفحات (pages) — مؤقتاً نبدأ 0
    }
    // قراءة الفهرس القديم (للتوافق)
    const s = parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10);
    return isNaN(s) || s < 0 ? 0 : s;
  });
  // === تحميل مسبق للصفحات المجاورة (±1 و ±2) → تصفح فوري بلا انتظار ===
  useEffect(() => {
    if (pages.length === 0) return;
    const cur = Math.min(Math.max(currentPage, 0), pages.length - 1);
    [cur + 1, cur - 1, cur + 2, cur - 2].forEach((i) => {
      const p = pages[i];
      if (!p) return;
      const src = imgSrcFor(p.src);
      if (!src) return;
      const im = new Image();
      im.decoding = "async";
      im.src = src;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, pages, customImgs]);

  // فاصل واحد واضح: 1024px فأكثر = حاسوب (وجهان متقابلان) · أقل = هاتف (صفحة واحدة)
  const DESKTOP_BREAKPOINT = 1024;
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== "undefined" ? window.innerWidth >= DESKTOP_BREAKPOINT : false);
  // مقاس الجهاز قد يتغيّر (تدوير الهاتف أو تغيير حجم النافذة): نُحدّث الفاصل فوراً
  // حتى يتبدّل تنسيق صفحة/صفحتين ويُعاد قياس مساحة العرض بلا قصّ ولا تشويه.

  // قياس مساحة العرض لحساب مقاس الصفحة (أو الصفحتين) بدقة: بلا قصّ ولا تشويه
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      // القياس يعتمد على عرض الإطار قبل الحشوة: الحشوة نفسها تتغيّر مع وضع الصفحتين،
      // فقياس العرض بعدها كان يخلق تذبذباً (صفحة ↔ صفحتين) وحلقة تحديث لا نهائية.
      const frameW = el.clientWidth;
      const w = Math.max(0, frameW - padX);
      const h = Math.max(0, el.clientHeight - padY);
      setStage((prev) => (Math.abs(prev.w - w) < 1 && Math.abs(prev.h - h) < 1 ? prev : { w, h }));
      // صفحتان متقابلتان فقط عندما تتّسع لهما المساحة فعلاً (شاشة حاسوب عريضة)؛
      // وإلا صفحة واحدة بتنسيق الهاتف — وبذلك يظهر التطبيق بنصف الشاشة على الحاسوب بأريحية.
      // الحسم بعرض الشاشة فقط (لا بعرض الإطار) حتى لا يرجع الحاسوب لصفحة واحدة
      // إذا ضاق الإطار قليلاً بمجرد ظهور لوحة أو شريط جانبي.
      const twoPages = window.innerWidth >= DESKTOP_BREAKPOINT;
      setIsDesktop((prev) => (prev === twoPages ? prev : twoPages));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("orientationchange", measure);
    window.addEventListener("resize", measure);
    document.addEventListener("fullscreenchange", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("orientationchange", measure);
      window.removeEventListener("resize", measure);
      document.removeEventListener("fullscreenchange", measure);
    };
  }, []);
  const [controlsOpen, setControlsOpen] = useState(false);
  // طيّ شريط التشغيل السفلي لترك مساحة قراءة أكبر على الهواتف (الأزرار تبقى ظاهرة)
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  // وضع القراءة الغامر: يُخفي الشريط السفلي كلياً فتملأ الصفحة الشاشة.
  // يبدأ مفعّلاً افتراضياً (ملء شاشة تلقائي) ويُحفظ كما تركه المستخدم.
  const [immersive, setImmersive] = useState<boolean>(() => getReaderPrefs().immersive);
  // الشريط العائم للتحكم الصوتي داخل الوضع الغامر
  const [hudOpen, setHudOpen] = useState(true);
  // المتصفح منع التشغيل التلقائي بلا لمسة → نطلب لمسة واحدة ثم نكمل
  const [needsTap, setNeedsTap] = useState(false);
  const [rangePlayerOpen, setRangePlayerOpen] = useState(false);
  // مرجع متزامن: أي تشغيل من مشغل المصحف يُغلق مشغل المقطع حتى لا يتداخل صوتان
  const rangePlayerOpenRef = useRef(false);
  useEffect(() => { rangePlayerOpenRef.current = rangePlayerOpen; }, [rangePlayerOpen]);
  // مدى التلاوة (من آية ← إلى آية): يُستأنف تلقائياً عند الدخول ويحدّ نهاية التشغيل
  const [playRange, setPlayRange] = useState<ReaderRange | null>(() => getReaderPrefs().range);
  const playRangeRef = useRef<ReaderRange | null>(playRange);
  useEffect(() => { playRangeRef.current = playRange; }, [playRange]);
  // حفظ وضع القراءة الغامر ليفتح التطبيق دائماً على شاشة قراءة نظيفة
  useEffect(() => { saveReaderPrefs({ immersive }); }, [immersive]);
  // نافذة إجراءات الآية المنبثقة عند النقر على آية في المصحف (تشغيل من آية إلى آية، إيقاف، تعيين)
  interface AyahActionBoxData {
    surah: SurahAudio;
    ayah: number;
    box: AyahBox;
    globalIdx?: number;
    pageSrc: string;
  }
  const [ayahActionBox, setAyahActionBox] = useState<AyahActionBoxData | null>(null);
  const [isGridOpen, setIsGridOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  // تنظيف أي قيمة سابقة لإعداد تخطي البسملة الخاطئ الذي كان يقفز من الفاتحة إلى النبأ
  useEffect(() => {
    try {
      localStorage.removeItem("mushaf:skipBismillah:v1");
    } catch { /* ignore */ }
  }, []);

  // Audio state
  const [activeSurah, setActiveSurah] = useState<SurahAudio | null>(null);
  const [selectedSurahIdx, setSelectedSurahIdx] = useState(0);
  const [selectedAyah, setSelectedAyah] = useState(-1);
  const [selectedPageSrc, setSelectedPageSrc] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  // === الآية النشطة + المتكلم + السورة النشطة (رسم التظليل من React state مباشرة) ===
  const [activeSurahNum, setActiveSurahNum] = useState(-1);
  const [activeAyahNum, setActiveAyahNum] = useState(-1);
  const [activeBoxIndex, setActiveBoxIndex] = useState(-1);
  const [playMode, _setPlayMode] = useState<PlayMode>(() => {
    try {
      const saved = localStorage.getItem(PLAY_MODE_STORAGE_KEY);
      if (saved === "teacher" || saved === "kids" || saved === "both") return saved;
    } catch { /* ignore */ }
    return "both";
  });
  const [continuousPlay, _setContinuousPlay] = useState(true);
  const [autoAdvanceSurah, _setAutoAdvanceSurah] = useState<boolean>(() => {
    try { return localStorage.getItem("mushaf:autoAdvanceSurah:v1") === "1"; } catch { return false; }
  });
  const [repeatCount, _setRepeatCount] = useState(0);

  // === REFS that mirror state for use inside callbacks (avoids stale closures) ===
  const playModeRef = useRef<PlayMode>(playMode);
  const continuousPlayRef = useRef(continuousPlay);
  const autoAdvanceSurahRef = useRef(autoAdvanceSurah);
  const repeatCountRef = useRef(repeatCount);
  const hideShadingRef = useRef(false);
  // سرعة التلاوة في مرجع ثابت: `load()` يعيد السرعة إلى 1 فندرّجها يدوياً
  const playbackSpeedRef = useRef<number>(1);

  // Wrapper setters that keep refs in sync
  const setPlayMode = useCallback((v: PlayMode | ((prev: PlayMode) => PlayMode)) => {
    _setPlayMode(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      playModeRef.current = next;
      try { localStorage.setItem(PLAY_MODE_STORAGE_KEY, next); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const setContinuousPlay = useCallback((v: boolean | ((prev: boolean) => boolean)) => {
    _setContinuousPlay(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      continuousPlayRef.current = next;
      return next;
    });
  }, []);
  const setAutoAdvanceSurah = useCallback((v: boolean | ((prev: boolean) => boolean)) => {
    _setAutoAdvanceSurah(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      autoAdvanceSurahRef.current = next;
      try { localStorage.setItem("mushaf:autoAdvanceSurah:v1", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const setRepeatCount = useCallback((v: number | ((prev: number) => number)) => {
    _setRepeatCount(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      repeatCountRef.current = next;
      return next;
    });
  }, []);

  // Shuffle state
  const [isShuffled, setIsShuffled] = useState(false);
  const [shuffledPageOrder, setShuffledPageOrder] = useState<number[]>([]);

  // ترتيب الصفحات (من شاشة «ترتيب» في المعايرة، مُخزَّن على السيرفر كقائمة src).
  // يُعاد حسابه عند تغيّر الصفحات أو اكتمال المزامنة (orderVersion).
  const customPageOrder = useMemo<number[]>(() => {
    const srcs = getPageOrderSrcs();
    if (srcs.length === 0) return [];
    const order = srcs.map((s: string) => pages.findIndex(p => p.src === s)).filter((i: number) => i >= 0);
    pages.forEach((_, i) => { if (!order.includes(i)) order.push(i); });
    return order;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, orderVersion]);

  // Split view state
  const [isSplitView, setIsSplitView] = useState(false);

  // ─── التظليل: حالة مزامَنة مع السيرفر ───
  const [shadingSettings, setShadingSettings] = useState<ShadingSettings>(() => getLocalShadingSettings());
  const [hideShading, setHideShading] = useState<boolean>(() => getLocalShadingSettings().hidden);
  const [shadingOpacity, setShadingOpacity] = useState<number>(() => getLocalShadingSettings().opacity);
  const [activeSpeaker, setActiveSpeaker] = useState<Speaker>("teacher");
  const [shadingTheme, setShadingThemeState] = useState<ShadingTheme>(() => {
    const s = getLocalShadingSettings();
    return SHADING_THEMES.find(t => t.key === s.theme) || SHADING_THEMES[0];
  });

  const handleShadingChangedRef = useRef(false);
  // مزامنة التظليل من السيرفر عند التحميل والتركيز (بدون فرض المتحدث أثناء التشغيل الفعلي)
  useEffect(() => {
    const syncShading = async () => {
      const synced = await syncShadingFromServer();
      // اللون الذي حدده المستخدم في صفحة التظليل له الأولوية على أي نسخة قديمة من السيرفر
      const customColor = getLocalShadingCustomColor();
      if (customColor?.color) {
        synced.teacherColor = customColor.color;
      }
      setShadingSettings(synced);
      setHideShading(synced.hidden);
      setShadingOpacity(synced.opacity);
      if (!handleShadingChangedRef.current && audioRef.current?.paused !== false) {
        const savedPlayMode = (() => {
          try { return localStorage.getItem(PLAY_MODE_STORAGE_KEY); } catch { return null; }
        })();
        if (!savedPlayMode) {
          const sp: Speaker = synced.speaker === "kids" ? "kids" : "teacher";
          setActiveSpeaker(sp);
        }
      }
      handleShadingChangedRef.current = true;
      const theme = SHADING_THEMES.find(t => t.key === synced.theme) || SHADING_THEMES[0];
      setShadingThemeState(theme);
    };
    syncShading();
    const handler = () => {
      syncShading();
      setOrderVersion(v => v + 1);
    };
    window.addEventListener("mushaf:sync_complete", handler);
    window.addEventListener("focus", handler);
    return () => {
      window.removeEventListener("mushaf:sync_complete", handler);
      window.removeEventListener("focus", handler);
    };
  }, [setPlayMode]);

  const persistHideShading = useCallback((v: boolean) => {
    hideShadingRef.current = v;
    setHideShading(v);
    if (v) { setActiveAyahNum(-1); setActiveSurahNum(-1); }
    saveShadingToServer({ hidden: v });
  }, []);

  // تصدير المصحف المظلَّل: ملف ZIP فيه صفحة HTML + صور المصحف + التظليل (قراءة فقط — لا يعدّل البيانات)
  const handleExportShading = useCallback(async () => {
    try {
      toast({ title: "جارٍ تجهيز المصحف المظلَّل…", description: "يتم تجميع صور الصفحات والتظليل" });
      const { result } = await downloadShadedMushafZip();
      if (!result.pages) {
        toast({ title: "لا توجد صفحات للتظليل", description: "لم يُعثر على صور أو مربعات تظليل للتصدير", variant: "destructive" });
        return;
      }
      toast({
        title: "تم تصدير المصحف المظلَّل",
        description: `${result.pages} صفحة • ${result.boxes} مربّع — فُكّ الضغط وافتح index.html${result.missing ? ` (${result.missing} صفحة بلا صورة)` : ""}`,
      });
    } catch (e) {
      toast({ title: "تعذّر التصدير", description: String(e), variant: "destructive" });
    }
  }, []);

  // مرجع الحالة يجب أن يطابق الإعداد المحفوظ (وإلا فشل إظهار التظليل عند البحث)
  useEffect(() => { hideShadingRef.current = hideShading; }, [hideShading]);

  const persistShadingOpacity = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0.3, v));
    setShadingOpacity(clamped);
    saveShadingToServer({ opacity: clamped });
  }, []);

  const persistShadingTheme = useCallback((t: ShadingTheme) => {
    setShadingThemeState(t);
    setShadingSettings(prev => ({ ...prev, theme: t.key }));
    saveShadingToServer({ theme: t.key });
  }, []);

  // ملاحظة: التحكم بألوان التظليل أصبح حصرياً في صفحة الإعدادات (Settings).
  // القارئ يقرأ اللون من الإعدادات ويطبّقه لحظياً، ولا يعرض أي أداة لاختياره.

  // الاستماع لأي تغيير في التظليل يحدث من صفحة الإعدادات أو غيرها
  useEffect(() => {
    const handleShadingChanged = (e: Event) => {
      const detail = (e as CustomEvent<ShadingSettings>).detail;
      if (detail) {
        setShadingSettings(detail);
        if (typeof detail.hidden === "boolean") setHideShading(detail.hidden);
        if (typeof detail.opacity === "number") setShadingOpacity(detail.opacity);
        if (detail.speaker) setActiveSpeaker(detail.speaker as Speaker);
      }
    };
    window.addEventListener("mushaf:shading_changed", handleShadingChanged);
    return () => window.removeEventListener("mushaf:shading_changed", handleShadingChanged);
  }, []);

  // ركن الأطفال (قفل برمز) + لوحة التنقّل
  const [kidsMode, setKidsModeState] = useState(isKidsMode);
  const [kidsCorner, setKidsCorner] = useState(getKidsEnabled);   // ركن الأطفال مُفعَّل؟ (ليس وضع وليّ الأمر فقط)
  const [pinAction, setPinAction] = useState<null | "enter" | "exit" | "settings" >(null);
  const [surahListOpen, setSurahListOpen] = useState(false);
  const [readerGuideOpen, setReaderGuideOpen] = useState<boolean>(() => {
    try { return localStorage.getItem("mushaf:readerGuideSeen:v1") !== "1"; } catch { return false; }
  });
  const dismissReaderGuide = useCallback(() => {
    setReaderGuideOpen(false);
    try { localStorage.setItem("mushaf:readerGuideSeen:v1", "1"); } catch { /* ignore */ }
  }, []);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderMode, setReorderMode] = useState<"grid" | "list">("grid");
  const [reorderedPages, setReorderedPages] = useState<PageInfo[]>([]);
  const [pageOrderOpen, setPageOrderOpen] = useState(false);
  const [splitToolOpen, setSplitToolOpen] = useState(false);
  const [pageOrderSrcs, setPageOrderSrcs] = useState<string[]>(() => getPageOrderSrcs());
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // قراءة ترتيب الصفحات محلياً
  useEffect(() => {
    if (!pageOrderOpen) return;
    try { localStorage.removeItem("mushaf:customPageOrder:v1"); } catch { /* ignore */ }
    setPageOrderSrcs(getPageOrderSrcs());
  }, [pageOrderOpen]);

  const openReorder = useCallback(() => {
    const allPages = isShuffled
      ? shuffledPageOrder.map(i => pages[i]).filter((p): p is PageInfo => !!p)
      : pages;
    setReorderedPages([...allPages]);
    setReorderOpen(true);
  }, [isShuffled, shuffledPageOrder, pages]);

  const saveReorder = useCallback(async () => {
    if (reorderedPages.length === 0) return;
    // ترتيب نظيف: بلا مكرّر/خاطئ + الفاتحة أولاً
    const newOrder = sanitizePageOrder(reorderedPages.map(p => p.src));
    if (isShuffled) {
      // تحويل srcs إلى فهارس لقائمة الخلط
      setShuffledPageOrder(
        reorderedPages.map(p => pages.findIndex(x => x.src === p.src)).filter(i => i >= 0)
      );
    } else {
      localStorage.setItem("mushaf:pageOrder:v1", JSON.stringify(newOrder));
      dispatchEvent(new CustomEvent("mushaf:order_changed", { detail: newOrder }));
    }
    setReorderOpen(false);
    toast({ title: "تم حفظ ترتيب الصفحات" });
  }, [reorderedPages, isShuffled, pages]);

  const movePage = useCallback((fromIdx: number, toIdx: number) => {
    setReorderedPages(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const handleSavePageOrder = useCallback(() => {
    // تحويل srcs إلى الفهارس الفعلية
    const srcToIdx: Record<string, number> = {};
    pages.forEach((p, i) => { srcToIdx[p.src] = i; });
    const idxOrder = pageOrderSrcs.map(s => srcToIdx[s]).filter(i => i !== undefined && i >= 0);
    // إضافة أي صفحات غير موجودة في الترتيب في النهاية
    for (let i = 0; i < pages.length; i++) {
      if (!idxOrder.includes(i)) idxOrder.push(i);
    }
    savePageOrder(sanitizePageOrder(idxOrder.map(i => pages[i].src)));
    setOrderVersion(v => v + 1);
    setPageOrderOpen(false);
    toast({ title: "تم حفظ ترتيب الصفحات", description: "سيظهر الترتيب الجديد عند إعادة فتح المصحف" });
  }, [pageOrderSrcs]);

  const handleResetPageOrder = useCallback(() => {
    savePageOrder([]);
    setPageOrderSrcs([]);
    setOrderVersion(v => v + 1);
    setPageOrderOpen(false);
    toast({ title: "تم إعادة تعيين الترتيب", description: "سيعود الترتيب الأصلي" });
  }, []);

  const handleDragStart = useCallback((idx: number) => {
    setDraggedIdx(idx);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDragOverIdx(idx);
  }, []);

  const handleDrop = useCallback((targetIdx: number) => {
    if (draggedIdx === null || draggedIdx === targetIdx) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }
    setPageOrderSrcs(prev => {
      const next = [...prev];
      const [moved] = next.splice(draggedIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setDraggedIdx(null);
    setDragOverIdx(null);
  }, [draggedIdx]);
  const [navTab, setNavTab] = useState<"surahs" | "bookmarks" | "boxes" | "search">("surahs");
  const [boxSearchQuery, setBoxSearchQuery] = useState("");
  const [surahSearchQuery, setSurahSearchQuery] = useState("");
  // بحث الكلمات في نصّ القرآن: يُظهر مواضع الكلمة ثم ينقل إلى الآية ويظلّلها
  const [wordQuery, setWordQuery] = useState("");
  const [wordPartial, setWordPartial] = useState(false);
  // الانتقال إلى آية من البحث أو من نظام المربعات يجب أن يُبقي تظليلها ظاهراً،
  // لا أن يمسحه تأثير تغيير الصفحة بعد وصول الصفحة الجديدة.
  const preserveHighlightOnPageChangeRef = useRef(false);
  const [wordHits, setWordHits] = useState<SearchHit[]>([]);
  const [wordLoading, setWordLoading] = useState(false);
  const [wordError, setWordError] = useState("");
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => getTheme() === "dark");

  useEffect(() => {
    const handleThemeEvent = (e: Event) => {
      const customEvent = e as CustomEvent<"dark" | "light">;
      setIsDarkMode(customEvent.detail ? customEvent.detail === "dark" : getTheme() === "dark");
    };
    window.addEventListener("mushaf:theme", handleThemeEvent);
    return () => window.removeEventListener("mushaf:theme", handleThemeEvent);
  }, []);

  const [bookmarks, setBookmarks] = useState<Bookmark[]>(getBookmarks);
  useEffect(() => { const h = () => setKidsModeState(isKidsMode()); window.addEventListener("mushaf:kidsmode", h); return () => window.removeEventListener("mushaf:kidsmode", h); }, []);
  useEffect(() => { const h = () => setKidsCorner(getKidsEnabled()); window.addEventListener("mushaf:appmode", h); return () => window.removeEventListener("mushaf:appmode", h); }, []);

  const [playExpired, setPlayExpired] = useState(() => getProgress().playExpired);
  useEffect(() => {
    const h = () => setPlayExpired(getProgress().playExpired);
    h();
    window.addEventListener("mushaf:activeprofile", h);
    window.addEventListener("focus", h);
    return () => {
      window.removeEventListener("mushaf:activeprofile", h);
      window.removeEventListener("focus", h);
    };
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && !isBackgroundAudioEnabled() && isPlaying) {
        audioRef.current?.pause();
        setIsPlaying(false);
        setMediaPlaybackState("paused");
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [isPlaying]);

  // Simultaneous playback (teacher + kids together)
  const audioRef2 = useRef<HTMLAudioElement>(null);
  const [isSimultaneousPlaying, setIsSimultaneousPlaying] = useState(false);

  const stopSimultaneous = useCallback(() => {
    const a2 = audioRef2.current;
    if (a2) { a2.pause(); a2.currentTime = 0; }
    setIsSimultaneousPlaying(false);
  }, []);

  // Get the actual page index (shuffle > custom order > identity)
  const getActualPageIndex = useCallback((displayIdx: number) => {
    if (isShuffled && shuffledPageOrder.length > 0) {
      return shuffledPageOrder[displayIdx] ?? displayIdx;
    }
    if (customPageOrder.length > 0) {
      return customPageOrder[displayIdx] ?? displayIdx;
    }
    return displayIdx;
  }, [isShuffled, shuffledPageOrder, customPageOrder]);

  const actualPage = getActualPageIndex(currentPage);

  // ── ركن الأطفال: الدخول يقفل التطبيق، والخروج يتطلّب الرمز ──
  const enterKids = () => {
    if (hasKidsPin()) {
      setKidsLocked(true);
      if (isGamesLocked()) {
        toast({
          title: "مرحباً يا بطل!",
          description: "أكمل ورد دراستك وتلاوتك أولاً لتفتح الألعاب.",
        });
        safeNavigate("/audio");
      } else {
        safeNavigate("/games");
      }
    } else setPinAction("enter");
  };
  const requestExitKids = () => setPinAction("exit");
  // الإعدادات محميّة: تتطلّب رمز ولي الأمر في وضع الأطفال فقط (الوضع الشامل لا يسأل)
  const openSettings = () => { if (isKidsMode() && hasKidsPin()) setPinAction("settings"); else safeNavigate("/settings"); };
  const openTools = () => { if (isKidsMode() && hasKidsPin()) setPinAction("settings"); else safeNavigate("/teacher-tools"); };

  // ── قائمة كل السور للانتقال المباشر ──
  const allSurahsList = useMemo(() => {
    const seen = new Set<number>();
    const out: { number: number; name: string; pageIdx: number; surahIdx: number; ayahCount: number }[] = [];
    pages.forEach((p, pi) => p.surahs.forEach((s, si) => {
      if (!seen.has(s.number)) {
        seen.add(s.number);
        const meta = ALL_SURAHS.find((x) => x.number === s.number);
        out.push({
          number: s.number,
          name: s.name,
          pageIdx: pi,
          surahIdx: si,
          ayahCount: meta?.ayahCount || s.ayahCount || 0,
        });
      }
    }));
    return out;
  }, [pages]);
  const filteredSurahsList = useMemo(() => {
    if (!surahSearchQuery.trim()) return allSurahsList;
    const rawQ = surahSearchQuery.trim();
    const latinQ = rawQ
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
    const cleanQ = normalizeArabic(rawQ).toLowerCase();
    const isNumberQuery = /^\d+$/.test(latinQ);
    return allSurahsList.filter((s) => {
      if (isNumberQuery) return String(s.number).includes(latinQ);
      const cleanName = normalizeArabic(s.name).toLowerCase();
      return cleanName.includes(cleanQ);
    });
  }, [allSurahsList, surahSearchQuery]);

  const jumpToSurah = (pageIdx: number, surahIdx: number, autoPlayMode?: PlayMode) => {
    let display = pageIdx;
    if (customPageOrder.length > 0) { const d = customPageOrder.indexOf(pageIdx); if (d >= 0) display = d; }
    setCurrentPage(display);
    setSelectedSurahIdx(surahIdx);
    setSurahListOpen(false);

    if (autoPlayMode) {
      const page = pages[pageIdx];
      const surah = page?.surahs[surahIdx];
      if (surah) {
        const canKids = hasKidsRecitation(surah.number);
        const resolvedMode: PlayMode = (autoPlayMode === "kids" && !canKids) ? "teacher" : autoPlayMode;
        setPlayMode(resolvedMode);
        playModeRef.current = resolvedMode;
        const sp: Speaker = resolvedMode === "kids" ? "kids" : "teacher";
        const pageBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
        const surahBoxes = pageBoxes.filter(b => b.surah === surah.number).sort((a, b) => a.ayah - b.ayah);
        const targetAyah = surahBoxes[0]?.ayah ?? 1;
        playAyah(surah, targetAyah, sp);
        if (autoPlayMode === "kids" && !canKids) {
          toast({
            title: `سورة ${surah.name}`,
            description: "صوت الطفل متاح لسور جزء عم والفاتحة، تم اعتماد صوت المعلم.",
          });
        }
      }
    }
  };

  // ── نظام المربعات: تجميع كافة المربعات المسجلة مع أسمائها وصفحاتها ──
  const allMushafBoxes = useMemo(() => {
    const list: {
      box: AyahBox;
      pageSrc: string;
      pageIdx: number;
      pageName: string;
      surahName: string;
      displayLabel: string;
    }[] = [];

    pages.forEach((p, pIdx) => {
      // نمر دائماً عبر getPageAyahBoxes حتى تُستبعد أي مربعات لسور ليست على الصفحة
      const pageBoxes = getPageAyahBoxes(p.src);
      pageBoxes.forEach((b) => {
        const surah = p.surahs?.find((s) => s.number === b.surah) || pages.flatMap(x => x.surahs || []).find(s => s.number === b.surah);
        const displayLabel = b.label || (b.ayah === 0 ? "بسملة" : `الآية ${b.ayah}`);
        list.push({
          box: b,
          pageSrc: p.src,
          pageIdx: pIdx,
          pageName: p.name,
          surahName: surah?.name || `سورة ${b.surah}`,
          displayLabel,
        });
      });
    });
    return list;
  }, [pages, orderVersion]);

  const filteredMushafBoxes = useMemo(() => {
    if (!boxSearchQuery.trim()) return allMushafBoxes;
    const rawQ = boxSearchQuery.trim();
    const q = normalizeArabic(rawQ).toLowerCase();
    return allMushafBoxes.filter(
      (item) =>
        normalizeArabic(item.displayLabel).toLowerCase().includes(q) ||
        normalizeArabic(item.surahName).toLowerCase().includes(q) ||
        normalizeArabic(item.pageName).toLowerCase().includes(q) ||
        String(item.box.ayah).includes(rawQ)
    );
  }, [allMushafBoxes, boxSearchQuery]);

  const surahBoxMap = useMemo(() => {
    const map: Record<number, { count: number; labels: string[] }> = {};
    allMushafBoxes.forEach((item) => {
      if (!map[item.box.surah]) {
        map[item.box.surah] = { count: 0, labels: [] };
      }
      map[item.box.surah].count++;
      if (!map[item.box.surah].labels.includes(item.displayLabel)) {
        map[item.box.surah].labels.push(item.displayLabel);
      }
    });
    return map;
  }, [allMushafBoxes]);

  const jumpToBox = (item: { box: AyahBox; pageSrc: string; pageIdx: number; pageName: string; surahName: string; displayLabel: string }) => {
    let display = item.pageIdx;
    if (customPageOrder.length > 0) {
      const d = customPageOrder.indexOf(item.pageIdx);
      if (d >= 0) display = d;
    }
    if (display !== currentPageRef.current) {
      preserveHighlightOnPageChangeRef.current = true;
    }
    setCurrentPage(display);
    setSelectedPageSrc(item.pageSrc);
    setSelectedAyah(item.box.ayah);
    const surah = pages[item.pageIdx]?.surahs.find((s) => s.number === item.box.surah);
    if (surah) {
      const sIdx = currentPageSurahs.findIndex((s) => s.number === surah.number);
      if (sIdx !== -1) setSelectedSurahIdx(sIdx);
      playAyah(surah, item.box.ayah, playModeRef.current === "kids" ? "kids" : "teacher");
    }
    setSurahListOpen(false);
    toast({
      title: item.displayLabel,
      description: `${item.surahName} — ${item.pageName}`,
    });
  };

  // ── بحث الكلمات في نصّ القرآن ──
  const runWordSearch = useCallback(async (raw: string, partialOverride?: boolean) => {
    setWordQuery(raw);
    const q = raw.trim();
    if (!q) { setWordHits([]); setWordError(""); return; }
    setWordLoading(true);
    try {
      const corpus = await ensureCorpus();
      const usePartial = partialOverride ?? wordPartial;
      const hits = searchWord(q, corpus, { partial: usePartial });
      setWordHits(hits);
      setWordError(hits.length === 0 ? "لا توجد كلمة مطابقة في سور المصحف المتاحة." : "");
    } catch {
      setWordHits([]);
      setWordError("تعذّر تحميل نصّ القرآن للبحث.");
    } finally {
      setWordLoading(false);
    }
  }, [wordPartial]);

  const wordHitPageMap = useMemo(() => {
    const map = new Map<string, number>();
    pages.forEach((p, idx) => {
      const pageNo = p.pageNumber || pageNumForKey(p.src) || idx + 1;
      const boxes = getPageAyahBoxes(p.src);
      boxes.forEach((b) => {
        const key = `${b.surah}:${b.ayah}`;
        if (!map.has(key)) map.set(key, pageNo);
      });
      (p.surahs || []).forEach((s) => {
        const key = `${s.number}:0`;
        if (!map.has(key)) map.set(key, pageNo);
      });
    });
    return map;
  }, [pages]);

  // الانتقال إلى موضع كلمة: يفتح صفحتها، ينتظر جاهزية الصورة، ويضع التظليل على الآية نفسها
  const jumpToWordHit = useCallback((hit: SearchHit) => {
    const norm = (s: string) => normalizeArabic(s);
    let pageIdx = -1;
    let surahNum = -1;
    for (let pi = 0; pi < pages.length; pi++) {
      const s = pages[pi].surahs.find((x) => norm(x.name) === norm(hit.name) || x.number === hit.app);
      if (s) { pageIdx = pi; surahNum = s.number; break; }
    }
    if (pageIdx === -1) {
      toast({ title: "الموضع غير متاح", description: `سورة ${hit.name} غير موجودة في صفحات المصحف الحالية.`, variant: "destructive" });
      return;
    }
    // السورة قد تمتدّ على عدة صفحات: نختار الصفحة التي تحتوي مربع رقم الآية المطلوب
    for (let pi = pageIdx; pi < pages.length; pi++) {
      if (!pages[pi].surahs.some((s) => s.number === surahNum)) continue;
      const boxes = getPageAyahBoxes(pages[pi].src);
      if (boxes.some((b) => b.surah === surahNum && b.ayah === hit.ayah)) { pageIdx = pi; break; }
    }
    const targetPage = pages[pageIdx];
    if (isPlaying) { try { audioRef.current?.pause(); } catch { /* ignore */ } }
    setIsPlaying(false);
    // التظليل قد يكون مخفياً من الإعدادات: البحث يجب أن يُظهر موضع الكلمة دائماً
    if (hideShading) persistHideShading(false);
    let display = pageIdx;
    if (customPageOrder.length > 0) {
      const d = customPageOrder.indexOf(pageIdx);
      if (d >= 0) display = d;
    }
    if (display !== currentPageRef.current) {
      preserveHighlightOnPageChangeRef.current = true;
    }
    setCurrentPage(display);
    setSelectedPageSrc(targetPage?.src || null);
    const si = targetPage?.surahs.findIndex((s) => s.number === surahNum) ?? -1;
    if (si >= 0) setSelectedSurahIdx(si);
    // التظليل يعتمد على الآية النشطة: يظهر بدقة على الصفحة الصحيحة في الفردي والمزدوج
    setActiveSpeaker("teacher");
    setActiveSurahNum(surahNum);
    setActiveAyahNum(hit.ayah);
    setActiveBoxIndex(-1);
    setSelectedAyah(hit.ayah);
    setSurahListOpen(false);
    toast({
      title: `سورة ${hit.name} — الآية ${hit.ayah}`,
      description: `الصفحة ${targetPage?.pageNumber ?? pageIdx + 1}`,
    });
  }, [pages, customPageOrder, isPlaying, hideShading, persistHideShading]);

  // ── العلامات المرجعية ──
  const addCurrentBookmark = () => {
    const page = pages[actualPage];
    if (!page) return;
    const sName = currentPageSurahs[selectedSurahIdx]?.name || currentPageSurahs[0]?.name;
    const bm: Bookmark = { id: `bm-${Date.now()}`, src: page.src, name: getPageDisplayName(page), surah: sName, createdAt: Date.now() };
    setBookmarks(addBookmark(bm));
    toast({ title: "تم حفظ العلامة", description: getPageDisplayName(page) });
  };
  const jumpToBookmark = (bm: Bookmark) => {
    const idx = pages.findIndex(p => p.src === bm.src);
    if (idx < 0) { toast({ title: "الصفحة غير متوفرة", variant: "destructive" }); return; }
    let display = idx;
    if (customPageOrder.length > 0) { const d = customPageOrder.indexOf(idx); if (d >= 0) display = d; }
    setCurrentPage(display);
    setSurahListOpen(false);
  };
  const delBookmark = (id: string) => setBookmarks(removeBookmark(id));

  // Page naming state
  const [editingPageName, setEditingPageName] = useState(false);
  const [tempPageName, setTempPageName] = useState("");
  const [pageNamesVersion, setPageNamesVersion] = useState(0);

  // Offline States — معزولة بالكامل لكل سورة عبر خريطة downloadingMap[surahNumber]
  const [offlineStatus, setOfflineStatus] = useState<Record<number, boolean>>({});
  const [, setDownloadMapTick] = useState(0);
  const [activeDownloadSurah, setActiveDownloadSurah] = useState<{ number: number; name: string; src?: string } | null>(null);
  const [activeDownloadProgressMap, setActiveDownloadProgressMap] = useState<Record<number, SurahDownloadProgress | undefined>>({});
  const downloadAbortMapRef = useRef<Map<number, AbortController>>(new Map());
  const activeDownloadSurahRef = useRef(activeDownloadSurah);
  activeDownloadSurahRef.current = activeDownloadSurah;

  useEffect(() => {
    return subscribeDownloadingMap(() => setDownloadMapTick((t) => t + 1));
  }, []);

  const isSurahCurrentlyDownloading = useCallback((surahNum: number) => {
    const status = getDownloadState(surahNum)?.status;
    return status === "downloading" || status === "queued";
  }, []);

  const getSurahDownloadProgressPct = useCallback((surahNum: number) => {
    const st = getDownloadState(surahNum);
    if (st?.status === "done") return 100;
    return st?.status === "downloading" || st?.status === "queued" ? st.progress : 0;
  }, []);

  const getSurahDownloadError = useCallback((surahNum: number) => {
    const st = getDownloadState(surahNum);
    return st?.status === "error" ? (st.error || "تعذر تنزيل الصوت") : "";
  }, []);

  const activeDownloadProgressData = activeDownloadSurah ? activeDownloadProgressMap[activeDownloadSurah.number] : undefined;

  // Check offline status for all surahs on current page
  const checkCurrentPageOffline = useCallback(async () => {
    const page = pages[actualPage];
    if (!page) return;
    const status: Record<number, boolean> = {};
    for (const s of page.surahs) {
      status[s.number] = isTauri()
        ? await checkOfflineStatus(s.number)
        : await isAudioCachedOffline(s.number, s.src);
    }
    setOfflineStatus(prev => ({ ...prev, ...status }));
  }, [actualPage]);

  useEffect(() => {
    void checkCurrentPageOffline();
  }, [checkCurrentPageOffline]);

  // Listen to download progress (Tauri native) — scoped strictly to payload.surah_number
  useEffect(() => {
    if (!isTauri()) return;
    const unsub = listenToDownloadProgress((payload) => {
      const { surah_number, progress, status } = payload;
      const rounded = Math.round(progress);
      setActiveDownloadProgressMap((prev) => ({
        ...prev,
        [surah_number]: {
          progress: rounded,
          status,
          receivedBytes: payload.downloaded_bytes,
          totalBytes: payload.total_bytes,
        },
      }));
      if (status === "completed") {
        setOfflineStatus(prev => ({ ...prev, [surah_number]: true }));
      }
    });
    return () => unsub();
  }, []);

  const handleSurahDownload = useCallback(async (surah: { number: number; name: string; src?: string }) => {
    const targetNum = surah.number;
    setActiveDownloadSurah(surah);
    if (offlineStatus[targetNum]) {
      setActiveDownloadProgressMap((prev) => ({ ...prev, [targetNum]: { progress: 100, status: "completed" } }));
      return;
    }
    const targetStatus = getDownloadState(targetNum)?.status;
    if (targetStatus === "downloading" || targetStatus === "queued") return;

    setActiveDownloadProgressMap((prev) => ({ ...prev, [targetNum]: { progress: 0, status: "downloading" } }));
    const controller = new AbortController();
    downloadAbortMapRef.current.set(targetNum, controller);
    const { signal } = controller;

    try {
      await downloadSurahOffline(
        targetNum,
        surah.src,
        (progressInfo) => {
          if (signal.aborted) return;
          setActiveDownloadProgressMap((prev) => ({ ...prev, [targetNum]: progressInfo }));
          if (progressInfo.status === "completed") {
            setOfflineStatus(prev => ({ ...prev, [targetNum]: true }));
          }
        },
        signal
      );
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
        clearSurahDownloadState(targetNum);
        setActiveDownloadProgressMap((prev) => {
          const next = { ...prev };
          delete next[targetNum];
          return next;
        });
        if (activeDownloadSurahRef.current?.number === targetNum) {
          setActiveDownloadSurah(null);
        }
        return;
      }
      const msg = error instanceof Error ? error.message : "تعذر تنزيل الصوت";
      setActiveDownloadProgressMap((prev) => ({
        ...prev,
        [targetNum]: { progress: 0, status: "error", error: msg },
      }));
    } finally {
      if (downloadAbortMapRef.current.get(targetNum) === controller) {
        downloadAbortMapRef.current.delete(targetNum);
      }
    }
  }, [offlineStatus]);

  // كشف ذكي استباقي: هل تتوفر تلاوة وترديد للأطفال في هذه السورة فعلياً؟
  const hasKidsRecitation = useCallback((surahNum: number): boolean => {
    try {
      // 1. فحص استوديو الربط والتوقيتات المحفوظة
      const savedTimings = getSavedTimings()[surahNum];
      const link = getSurahLink(surahNum);
      if (savedTimings?.kidsAudioUrl && !savedTimings.kidsAudioUrl.startsWith("blob:")) return true;
      if (link?.kidsUrl && !link.kidsUrl.includes("your-server.com") && !link.kidsUrl.startsWith("blob:")) return true;
      if (savedTimings?.kids && savedTimings.kids.length > 0) return true;
      if (savedTimings?.kidsStart !== undefined) return true;
      if (savedTimings?.segments?.some(s => s.speaker === "kids")) return true;
    } catch { /* ignore */ }

    // 2. فحص شرائح التظليل الصوتية المحفوظة للسورة
    try {
      const segs = getSurahSegments(surahNum);
      if (segs && segs.some(s => s.speaker === "kids")) return true;
    } catch { /* ignore */ }

    // 3. فحص التوقيتات المدمجة من قاعدة البيانات
    const tm = AYAH_TIMINGS[surahNum];
    if (tm && typeof tm === "object" && !Array.isArray(tm)) {
      if (tm.kids && tm.kids.length > 0) return true;
      if (tm.kidsStart !== undefined) return true;
    }

    // 4. السور المدمج بها تسجيل أطفال افتراضياً في التطبيق (جزء عم 78-114 وسورة الفاتحة 1)
    if (surahNum === 1 || surahNum >= 78) return true;

    return false;
  }, []);

  const resolveAudioSrc = useCallback(async (surah: SurahAudio, speaker: Speaker = "teacher") => {
    try {
      const resolved = await resolveMushafAudioUrl(surah.number, speaker, surah.src);
      if (resolved) return resolved;
    } catch (e) {
      console.warn("Offline audio resolution fallback:", e);
    }
    return surah.src;
  }, []);

  // === تشغيل السورة بالتناوب بين المعلم والطفل ===
  const [alternatingMode, setAlternatingMode] = useState<boolean>(false);
  const [autoAdvanceSegments, setAutoAdvanceSegments] = useState<boolean>(true);
  const [currentSpeaker, setCurrentSpeaker] = useState<"teacher" | "kids">("teacher");
  const [currentSegments, setCurrentSegments] = useState<SurahSegment[]>([]);
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState<number>(0);

  const curSurah = activeSurah || pages[actualPage]?.surahs?.[selectedSurahIdx] || pages[actualPage]?.surahs?.[0];
  // مصادر كل الصفحات لمشغّل المقطع (من آية → إلى آية) — ثابتة حتى لا يُعاد حسابها مع كل نقرة
  const rangePageSrcs = useMemo(() => pages.map((p) => p.src), [pages]);

  // تحميل مقاطع السورة عند تغير السورة
  useEffect(() => {
    const segs = getOrderedSegments(curSurah?.number || 1);
    setCurrentSegments(segs);
    setCurrentSegmentIndex(0);
  }, [curSurah?.number]);

  // تحميل مقاطع تلقائية للسورة إذا لم تكن موجودة
  useEffect(() => {
    if (curSurah && currentSegments.length === 0) {
      const totalAyahs = curSurah.ayahCount || 7;
      const autoSegs = createAlternatingSegments(curSurah.number, totalAyahs, 3, "teacher");
      saveSurahSegments(curSurah.number, autoSegs);
      setCurrentSegments(autoSegs);
    }
  }, [curSurah, currentSegments.length]);
  const { globalAudioRef, currentTrack, setCurrentTrack, setPlayNextHandler, setPlayPrevHandler, requestPlay, registerAudio, unregisterAudio } = useAudioContext();
  const audioRef = globalAudioRef;
  const requestRef = useRef<number>();
  const lastSavedTimeRef = useRef(0);
  const stopAtRef = useRef<number | null>(null);
  const currentRepeatRef = useRef(0);
  const currentAyahRef = useRef(-1);
  const currentBoxIndexRef = useRef(-1);
  const currentSpeakerRef = useRef<Speaker>("teacher");
  const currentBoxLabelRef = useRef<string | null>(null);
  const handleAyahSegmentEndRef = useRef<() => void>(() => {});
  const pendingPlaybackRef = useRef<(() => void) | null>(null);
  const allBoxesRef = useRef<AyahBox[]>([]);
  const boxesByPageSrcRef = useRef<Map<string, AyahBox[]>>(new Map());
  const segmentEndGuardRef = useRef(false); // prevent double-fire from stopAt + onEnded
  const isHandlingSegmentEndRef = useRef(false);
  const isSeekingRef = useRef(false);
  const seekStartedAtRef = useRef(0);
  // ── أجزاء الآية الطويلة: طابور تشغيل «معلم ← طفل» داخل الآية الواحدة ──
  const partQueueRef = useRef<PartStep[]>([]);
  const partBoxIndexRef = useRef<number | undefined>(undefined);
  const expectedStartTimeRef = useRef(0);
  const currentAyahStartRef = useRef(0);
  const currentAyahEndRef = useRef(0);
  const sourceWatchdogRef = useRef<number | null>(null); // يمنع تجمّد الصوت (والتظليل) عند مصدر لا يستجيب
  const trackAliveRef = useRef(0); // آخر نبضة لحلقة متابعة الصوت — لإعادة تشغيلها إن توقفت
  const trackHighlightCheckRef = useRef(0); // تهدئة فحص تظليل الآيات لتوفير المعالج والبطارية أثناء القراءة
  const internalPauseRef = useRef(false); // guards against external pause listener firing on internal pauses
  const autoFollowRef = useRef(false); // true عندما يتغيّر الصفحة بسبب متابعة التشغيل لسورة ممتدّة على صفحتين (يمنع إيقاف الصوت)
  const isMountedRef = useRef(true);
  const playRequestSeqRef = useRef(0);

  // ── تنظيف عناصر الصوت عند الخروج من المصحف ──
  // عنصر <audio> لا يتوقف تلقائياً عند إزالة المكوّن، فقد يبقى مقطع من صفحة/سورة سابقة يعمل
  // في الخلفية أو يتشغّل مع مصدر آخر (قائمة التلاوات) أو يبدأ بعد تأخر التحميل عند دخول الألعاب.
  useEffect(() => {
    isMountedRef.current = true;
    const a1 = audioRef.current;
    const a2 = audioRef2.current;
    if (a1) registerAudio("mushaf", a1);
    return () => {
      isMountedRef.current = false;
      playRequestSeqRef.current += 1;
      pendingPlaybackRef.current = null;
      if (sourceWatchdogRef.current) {
        window.clearTimeout(sourceWatchdogRef.current);
        sourceWatchdogRef.current = null;
      }
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      [a1, a2].forEach((a) => {
        if (!a) return;
        try {
          a.pause();
          a.removeAttribute("src");
          a.load();
        } catch { /* ignore */ }
      });
      unregisterAudio("mushaf");
    };
  }, [audioRef, registerAudio, unregisterAudio]);


  // === التظليل عبر React state — لا DOM مباشر ===
  const clearAllHighlights = useCallback(() => {
    setActiveAyahNum(-1);
    setActiveSurahNum(-1);
    setActiveBoxIndex(-1);
  }, []);

  const highlightAyah = useCallback((surahNum: number, ayahNum: number, speaker: Speaker, boxIndex?: number) => {
    if (hideShadingRef.current) return;
    setActiveSpeaker(speaker);
    setActiveSurahNum(prev => (prev === surahNum ? prev : surahNum));
    setActiveAyahNum(prev => (prev === ayahNum ? prev : ayahNum));
    setActiveBoxIndex(boxIndex !== undefined ? boxIndex : -1);
  }, []);

  // تشغيل المقطع الحالي بالتناوب بين المعلم والطفل
  const playCurrentSegment = useCallback(async (segment: SurahSegment) => {
    if (!audioRef.current) return;
    
    // تحديد المتحدث
    setCurrentSpeaker(segment.speaker);
    
    // جلب رابط الصوت حسب المتحدث مع دعم الملفات المحملة أوفلاين
    // ملاحظة: لا يُستخدم رابط السيرفر الوهمي (your-server.com) لأنه يُوقف الصوت فوراً؛
    // عند غياب رابط مربوط نعود إلى الصوت الافتراضي للسورة.
    const link = getSurahLink(segment.surah);
    const validUrl = (u?: string) => (u && !u.includes("your-server.com") && !u.startsWith("blob:")) ? u : "";
    const configuredUrl = segment.speaker === "kids"
      ? (validUrl(link?.kidsUrl) || audioPath(segment.surah, "kids"))
      : (validUrl(link?.teacherUrl) || validUrl(link?.audioUrl) || "");

    const rawAudioUrl = configuredUrl || audioPath(segment.surah, segment.speaker);
    
    let audioUrl = rawAudioUrl;
    try {
      audioUrl = await resolvePlayableAudioUrl(segment.surah, rawAudioUrl, segment.speaker);
    } catch {
      /* ignore */
    }
    
    // تعيين مصدر الصوت فقط إذا تغيّر لتجنب التقطيع
    if (audioRef.current.src !== audioUrl) {
      audioRef.current.src = audioUrl;
    }
    audioRef.current.currentTime = segment.startTime;
    audioRef.current.play().catch(() => {});
    
    // تحديد توقيت الإيقاف
    stopAtRef.current = segment.endTime;
    
    // تظليل الآية الأولى للمقطع
    highlightAyah(segment.surah, segment.startAyah, segment.speaker);
  }, [audioRef, highlightAyah]);

  // الانتقال للمقطع التالي
  const playNextSegment = useCallback(() => {
    setCurrentSegmentIndex(prev => {
      const nextIdx = prev + 1;
      const nextSeg = currentSegments[nextIdx];
      if (nextSeg) {
        playCurrentSegment(nextSeg);
        return nextIdx;
      }
      // انتهى جميع المقاطع - التوقف
      if (audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      toast({ title: "انتهى تشغيل السورة بالتناوب بين المعلم والطفل" });
      return prev;
    });
  }, [currentSegments, playCurrentSegment, toast, audioRef]);

  // تبديل نمط التشغيل التناوبي
  const toggleAlternatingMode = useCallback(() => {
    setAlternatingMode(prev => {
      const next = !prev;
      if (next && currentSegments.length > 0) {
        setCurrentSegmentIndex(0);
        playCurrentSegment(currentSegments[0]);
      }
      return next;
    });
  }, [currentSegments, playCurrentSegment]);

  // مراقبة انتهاء المقطع والتحويل تلقائياً
  useEffect(() => {
    if (!audioRef.current || !autoAdvanceSegments || !alternatingMode) return;

    const handleTimeUpdate = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const currentTime = audio.currentTime;
      const stopAt = stopAtRef.current;

      if (stopAt !== null && currentTime >= stopAt - 0.5) {
        stopAtRef.current = null; // منع إعادة الإطلاق لنفس النهاية عدة مرات
        audio.pause();
        playNextSegment();
      }
    };

    audioRef.current.addEventListener("timeupdate", handleTimeUpdate);
    return () => audioRef.current?.removeEventListener("timeupdate", handleTimeUpdate);
  }, [audioRef, autoAdvanceSegments, alternatingMode, playNextSegment]);

  // Shuffle handlers
  const handleShuffle = useCallback(() => {
    if (isShuffled) {
      setIsShuffled(false);
      setShuffledPageOrder([]);
    } else {
      const indices = Array.from({ length: pages.length }, (_, i) => i);
      setShuffledPageOrder(shuffleArray(indices));
      setIsShuffled(true);
      setCurrentPage(0);
    }
  }, [isShuffled]);

  // Page name display helper (re-read on version change)
  const currentPageName = useMemo(() => {
    void pageNamesVersion; // trigger re-computation
    return getPageDisplayName(pages[actualPage] || pages[0]);
  }, [actualPage, pageNamesVersion]);

  const handleSavePageName = useCallback(async () => {
    const page = pages[actualPage];
    if (page) {
      await saveCustomPageName(page.src, tempPageName);
      setPageNamesVersion(v => v + 1);
    }
    setEditingPageName(false);
  }, [actualPage, tempPageName]);

  const handleStartEditPageName = useCallback(() => {
    setTempPageName(currentPageName);
    setEditingPageName(true);
  }, [currentPageName]);

  useEffect(() => {
    const r = () => {
      const elW = stageRef.current?.clientWidth ?? window.innerWidth;
      setIsDesktop(window.innerWidth >= 768 && elW >= 680);
    };
    window.addEventListener("resize", r); return () => window.removeEventListener("resize", r);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch (err) {
      console.debug("Fullscreen toggle failed:", err);
    }
  }, []);

  useEffect(() => {
    const h = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  // حفظ الصفحة: نحفظ src + الفهرس معاً (يبقى الموضع صحيحاً حتى بعد تحميل صور السيرفر)
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(currentPage));
    const curPage = pages[currentPage];
    if (curPage) {
      localStorage.setItem(STORAGE_KEY + ":src", curPage.src);
    }
  }, [currentPage, pages]);

  const pageSrcRestoredRef = useRef(false);

  // تهيئة الروابط الافتراضية للسور وتوقيتاتها عند تحميل التطبيق
  useEffect(() => {
    initDefaultLinks();
    syncLinksFromServer().catch(() => {});
    syncTimingsFromServer().catch(() => {});
  }, []);

  useEffect(() => {
    if (pageSrcRestoredRef.current) return;
    if (pages.length === 0) return;

    let targetIdx = -1;

    // 1. الأولوية لمسار URL (يدعم كلاً من الاستعلام العادي و HashRouter)
    const hashQuery = window.location.hash.includes("?") ? window.location.hash.slice(window.location.hash.indexOf("?") + 1) : "";
    const urlParams = new URLSearchParams(window.location.search || hashQuery);
    const surahParam = urlParams.get("surah");
    if (surahParam) {
      const targetSurah = parseInt(surahParam, 10);
      targetIdx = pages.findIndex(p => p.surahs?.some(s => s.number === targetSurah));
    }

    // 2. إذا لم يكن هناك رابط، أو لم نجد السورة، نقرأ من التخزين المحلي
    if (targetIdx === -1) {
      const savedSrc = localStorage.getItem(STORAGE_KEY + ":src");
      if (savedSrc) {
        targetIdx = pages.findIndex(p => p.src === savedSrc);
      }
    }

    if (targetIdx >= 0 && targetIdx !== currentPage) {
      setCurrentPage(targetIdx);
    }

    pageSrcRestoredRef.current = true;
  }, [pages, currentPage]);
  const lastPageRef = useRef(currentPage);
  useEffect(() => {
    if (lastPageRef.current === currentPage) return;
    lastPageRef.current = currentPage;

    // تغيُّر الصفحة بسبب متابعة التشغيل لسورة ممتدّة على صفحتين أو متابعة تلاوة: لا توقف الصوت
    if (autoFollowRef.current) { autoFollowRef.current = false; return; }
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setActiveSurah(null);
    currentAyahRef.current = -1;
    currentBoxIndexRef.current = -1;
    if (!preserveHighlightOnPageChangeRef.current) {
      setSelectedSurahIdx(0);
      setSelectedAyah(-1);
      setSelectedPageSrc(null);
      stopAtRef.current = null;
      currentRepeatRef.current = 0;
      clearAllHighlights();
    }
    preserveHighlightOnPageChangeRef.current = false;
    setEditingPageName(false);
  }, [currentPage, clearAllHighlights]);

  const resumedRef = useRef(false);
  useEffect(() => {
    if (resumedRef.current) return;
    resumedRef.current = true;
    const savedNum = parseInt(localStorage.getItem(MUSHAF_LAST_SURAH) || "0", 10);
    const savedTime = parseFloat(localStorage.getItem(MUSHAF_LAST_TIME) || "0");
    if (!savedNum) return;
    const surahIdx = pages[actualPage]?.surahs.findIndex(s => s.number === savedNum) ?? -1;
    if (surahIdx === -1) return;
    const surah = pages[actualPage].surahs[surahIdx];
    const a = audioRef.current; if (!a) return;
    const ep = getAudioRouteEpoch();
    
    resolveAudioSrc(surah).then(src => {
      if (!isMountedRef.current || !isAudioRouteEpochCurrent(ep) || !src) return;
      a.src = src; a.load();
      setActiveSurah(surah);
      setSelectedSurahIdx(surahIdx);
      a.addEventListener("loadedmetadata", () => {
        if (!isMountedRef.current || !isAudioRouteEpochCurrent(ep)) return;
        if (savedTime > 0 && savedTime < a.duration) {
          a.currentTime = savedTime;
          lastSavedTimeRef.current = savedTime;
        }
      }, { once: true });
    });
  }, [currentPage, resolveAudioSrc, actualPage]);



  const getActualAyahCount = useCallback((surahNumber: number, fallback: number) => {
    const pageBoxes = allBoxesRef.current;
    const surahBoxes = pageBoxes.filter(b => b.surah === surahNumber);
    if (surahBoxes.length === 0) return fallback;
    return Math.max(...surahBoxes.map(b => b.ayah));
  }, []);

  // تحميل مسبق لصوت المتحدث (معلم/طفل) في عنصر standby (audioRef2) لتسخين ذاكرة HTTP
  // وجعل انتقال teacher↔child (أجزاء الآية) سلساً (بدون تقطيع ملحوظ).
  const preloadAudioForSpeaker = useCallback(async (surahNum: number, speaker: Speaker) => {
    try {
      const url = await resolveMushafAudioUrl(surahNum, speaker);
      if (!url) return;
      const el = audioRef2.current;
      if (el) {
        if (el.src !== url) { el.src = url; }
        el.preload = "auto";
        try { el.load(); } catch { /* ignore */ }
      }
      // تسخين ذاكرة HTTP (best-effort)
      try { fetch(url, { cache: "force-cache" }).catch(() => {}); } catch { /* ignore */ }
    } catch { /* ignore */ }
  }, []);

  const playAyah = useCallback(async (surah: SurahAudio, ayahNum: number, forceSpeaker?: Speaker, boxIndex?: number, partStep?: PartStep) => {
    const a = audioRef.current; if (!a) return;
    const reqSeq = ++playRequestSeqRef.current;
    const routeEp = getAudioRouteEpoch();
    const isAborted = () =>
      !isMountedRef.current || reqSeq !== playRequestSeqRef.current || !isAudioRouteEpochCurrent(routeEp);

    // صوت واحد فقط: إغلاق مشغل المقطع «من ← إلى» قبل تشغيل القارئ الأساسي
    if (rangePlayerOpenRef.current) {
      rangePlayerOpenRef.current = false;
      setRangePlayerOpen(false);
    }
    let sp: Speaker = forceSpeaker ?? (playModeRef.current === "kids" ? "kids" : "teacher");
    // فحص ذكي: إذا كانت السورة خارج جزء عم ولا تملك تسجيل أطفال، التبديل تلقائياً لصوت المعلم
    if (sp === "kids" && !hasKidsRecitation(surah.number)) {
      if (playModeRef.current === "kids") {
        toast({
          title: "تلاوة المعلم المعتمدة",
          description: `تلاوة وترديد الأطفال متاحة في جزء عم وسورة الفاتحة. تم تشغيل صوت المعلم لسورة ${surah.name}.`,
        });
        setPlayMode("teacher");
        playModeRef.current = "teacher";
      }
      sp = "teacher";
    }
    currentSpeakerRef.current = sp;
    setActiveSpeaker(sp);

    const targetSrc = await resolveAudioSrc(surah, sp);
    if (isAborted()) return;
    // تسخين ذاكرة الصوت للمتحدث المعاكس (معلم↔طفل) لجعل التناوب سلساً
    if (playModeRef.current === "both") {
      const opposite: Speaker = sp === "teacher" ? "kids" : "teacher";
      void preloadAudioForSpeaker(surah.number, opposite);
    }

    // وضع الطفل بلا صوت طفل مربوط: لا نشغّل صوت المعلم مكانه، بل نُعلم المستخدم بوضوح
    if (!targetSrc) {
      toast({
        title: "لا توجد تلاوة طفل لهذه السورة",
        description: "ارفع صوت الطفل واربطه من صفحة «ربط الصوت بالتظليل» ثم أعد المحاولة",
        variant: "destructive",
      });
      setIsPlaying(false);
      setPlayMode("teacher");
      playModeRef.current = "teacher";
      setActiveSpeaker("teacher");
      currentSpeakerRef.current = "teacher";
      return;
    }

    const sameSrc = (() => {
      if (!a.src || !targetSrc) return false;
      if (a.src === targetSrc) return true;
      try {
        return new URL(a.src, window.location.href).href === new URL(targetSrc, window.location.href).href;
      } catch {
        return false;
      }
    })();

    setActiveSurah(surah);
    setSelectedAyah(ayahNum);
    currentAyahRef.current = ayahNum;
    currentBoxIndexRef.current = boxIndex ?? -1;
    stopAtRef.current = null;
    // أي طلب تشغيل جديد (غير استكمال أجزاء الآية) يُلغي طابور الأجزاء السابق
    if (!partStep) {
      partQueueRef.current = [];
      partBoxIndexRef.current = undefined;
    }
    // تظليل فوري ومباشر للآية في واجهة المصحف
    highlightAyah(surah.number, ayahNum, sp, boxIndex);

    // متابعة عبر الصفحات: إن كان صندوق هذه الآية في صفحة غير المعروضة، اقلب إليها دون إيقاف الصوت
    // (لا يقع هذا للسور المضمّنة لأن كل سورة على صفحة واحدة — يُفعَّل فقط لسورة موزّعة على صفحتين)
    {
      const cachedBoxes = allBoxesRef.current;
      const tgtIdx = boxIndex !== undefined ? boxIndex : cachedBoxes.findIndex(b => b.surah === surah.number && b.ayah === ayahNum);
      if (tgtIdx >= 0) {
        let ownerActual = -1, acc = 0;
        for (let pi = 0; pi < pages.length; pi++) {
          const len = boxesByPageSrcRef.current.get(pages[pi].src)?.length ?? 0;
          if (tgtIdx < acc + len) { ownerActual = pi; break; }
          acc += len;
        }
        if (ownerActual >= 0 && ownerActual !== actualPage) {
          let displayIdx = ownerActual;
          if (isShuffled && shuffledPageOrder.length > 0) displayIdx = shuffledPageOrder.indexOf(ownerActual);
          else if (customPageOrder.length > 0) displayIdx = customPageOrder.indexOf(ownerActual);
          if (displayIdx >= 0) {
            currentBoxIndexRef.current = -1;   // يُعاد التظليل بعد ظهور صناديق الصفحة الجديدة
            autoFollowRef.current = true;
            setCurrentPage(displayIdx);
          }
        }
      }
    }

    const savedTimingsForSrc = getSavedTimings()[surah.number];
    const linkForSrc = getSurahLink(surah.number);
    const hasDedicatedKidsAudio =
      sp === "kids" &&
      (!!(savedTimingsForSrc?.kidsAudioUrl && !savedTimingsForSrc.kidsAudioUrl.startsWith("blob:")) ||
        !!(linkForSrc?.kidsUrl && !linkForSrc.kidsUrl.includes("your-server.com") && !linkForSrc.kidsUrl.startsWith("blob:")) ||
        !!getCustomAudioUrl(surah.number, "kids"));

    const startPlayback = () => {
      currentSpeakerRef.current = sp;
      setActiveSpeaker(sp);

      const timings = getSurahTimings(surah.number);
      const segments = timings?.segments || [];

      let startT = 0;
      let nextT = a.duration || 1e9;
      let foundTimingInBox = false;

      const pageBoxes = allBoxesRef.current;
      const surahBoxes = pageBoxes.filter(b => b.surah === surah.number);
      const box = boxIndex !== undefined ? pageBoxes[boxIndex] : surahBoxes.find(b => b.ayah === ayahNum);

      // ── أجزاء الآية الطويلة أو التناوب داخل الآية (معلم ← طفل) ──
      const modeNow = playModeRef.current;
      if (!partStep && box && box.parts && box.parts.length > 0) {
        const allSteps = partSequence(box, { kids: true });
        const steps = modeNow === "both"
          ? allSteps
          : allSteps.filter(s => s.speaker === sp);
        if (steps.length > 1 || (steps.length === 1 && steps[0].speaker !== sp)) {
          partQueueRef.current = steps.slice(1);
          partBoxIndexRef.current = boxIndex;
          currentSpeakerRef.current = steps[0].speaker;
          setActiveSpeaker(steps[0].speaker);
          const _nextStep = partQueueRef.current[0];
          if (_nextStep) void preloadAudioForSpeaker(surah.number, _nextStep.speaker);
          playAyah(surah, ayahNum, steps[0].speaker, boxIndex, steps[0]);
          return;
        }
      }

      if (partStep) {
        // مدى الجزء المطلوب من الآية (معلم أو طفل) يتقدّم على توقيت الآية الكامل
        startT = partStep.start;
        nextT = partStep.end;
        foundTimingInBox = true;
      } else if (box) {
        // فحص الأجزاء أولاً إذا كانت الآية مقسمة بين المعلم والطفل
        if (box.parts && box.parts.length > 0) {
          if (sp === "teacher") {
            const tp = box.parts.find(p => p.tStart !== undefined && p.tEnd !== undefined);
            if (tp) {
              startT = tp.tStart;
              nextT = tp.tEnd;
              foundTimingInBox = true;
            }
          } else if (sp === "kids") {
            const kp = box.parts.find(p => p.kStart !== undefined && p.kEnd !== undefined);
            if (kp) {
              startT = kp.kStart;
              nextT = kp.kEnd;
              foundTimingInBox = true;
            }
          }
        }

        if (!foundTimingInBox) {
          const hasExplicitKidsTiming =
            (box.kidsStart !== undefined && box.kidsEnd !== undefined) ||
            (timings?.kids && timings.kids.length > 0) ||
            timings?.kidsStart !== undefined ||
            segments.some(s => s.speaker === "kids");

          if (sp === "teacher" && box.audioStart !== undefined) {
            startT = box.audioStart;
            if (box.kidsStart !== undefined && box.kidsStart > box.audioStart) {
              nextT = box.audioEnd !== undefined && box.audioEnd > box.audioStart
                ? Math.min(box.audioEnd, box.kidsStart)
                : box.kidsStart;
            } else if (box.audioEnd !== undefined && box.audioEnd > box.audioStart) {
              const span = box.audioEnd - box.audioStart;
              if (!hasExplicitKidsTiming && hasKidsRecitation(surah.number) && span > 2) {
                nextT = box.audioStart + span * 0.48;
              } else {
                nextT = box.audioEnd;
              }
            }
            foundTimingInBox = true;
          } else if (sp === "kids") {
            if (box.kidsStart !== undefined && box.kidsEnd !== undefined && box.kidsEnd > box.kidsStart + 0.05) {
              startT = box.kidsStart;
              nextT = box.kidsEnd;
              foundTimingInBox = true;
            } else if (box.audioStart !== undefined && box.audioEnd !== undefined && (box.audioEnd - box.audioStart) > 2 && !hasExplicitKidsTiming) {
              const span = box.audioEnd - box.audioStart;
              startT = box.audioStart + span * 0.48;
              nextT = box.audioEnd;
              foundTimingInBox = true;
            }
          }
        }
      }

      // ── الأولوية التالية: مقاطع التوقيت الصريحة (timings.segments) للآية والمتحدث ──
      if (!foundTimingInBox && segments.length > 0) {
        const speakerSegs = segments
          .filter(s => s.speaker === sp)
          .sort((a, b) => a.start - b.start);
        const exactSeg =
          speakerSegs.find(s => s.ayah === ayahNum) ||
          (ayahNum > 0 ? speakerSegs[ayahNum - 1] : undefined);
        if (exactSeg && exactSeg.end > exactSeg.start + 0.05) {
          startT = exactSeg.start;
          nextT = exactSeg.end;
          foundTimingInBox = true;
        }
      }

      // ── وضع الطفل: توقيت الطفل فقط (kids[] مقيداً ببداية المعلم التالي ← إزاحة قسم الطفل ← توزيع) ──
      if (sp === "kids" && !foundTimingInBox) {
        const idxK = ayahNum > 0 ? ayahNum - 1 : 0;
        const kidList = timings?.kids || [];
        const teachList = timings?.teacher || [];
        const durK = a.duration && isFinite(a.duration) && a.duration > 0 ? a.duration : 0;

        if (kidList[idxK] !== undefined) {
          startT = kidList[idxK];
          const nextKid = kidList[idxK + 1];
          const nextTeach = teachList[idxK + 1];
          // إذا كان الملف متناوباً (معلم ثم طفل لكل آية)، يقف الطفل عند بداية الآية التالية للمعلم لا عند الطفل التالي
          const upperBound =
            nextTeach !== undefined && nextTeach > startT
              ? (nextKid !== undefined && nextKid > startT ? Math.min(nextKid, nextTeach) : nextTeach)
              : nextKid;
          nextT = upperBound !== undefined && upperBound > startT
            ? upperBound
            : (durK > 0 ? durK : startT + 10);
          foundTimingInBox = true;
        } else if (timings?.kidsStart !== undefined && teachList[idxK] !== undefined) {
          const t0 = teachList[0] ?? 0;
          const curT = teachList[idxK] ?? 0;
          startT = timings.kidsStart + (curT - t0);
          const nextTeacher = teachList[idxK + 1];
          nextT = nextTeacher !== undefined ? (timings.kidsStart + (nextTeacher - t0)) : (durK > 0 ? durK : startT + 10);
          foundTimingInBox = true;
        } else if (teachList[idxK] !== undefined) {
          const tStart = teachList[idxK];
          const tNext = teachList[idxK + 1] !== undefined ? teachList[idxK + 1] : (durK > 0 ? durK : tStart + 12);
          startT = tStart + (tNext - tStart) * 0.48;
          nextT = tNext;
          foundTimingInBox = true;
        } else if (durK > 0) {
          const total = surah.ayahCount || 1;
          const ayahDur = durK / total;
          startT = hasDedicatedKidsAudio ? idxK * ayahDur : idxK * ayahDur + (ayahDur * 0.48);
          nextT = Math.min(durK, (idxK + 1) * ayahDur);
          foundTimingInBox = true;
        }
      }

      if (!foundTimingInBox) {
        if (segments.length > 0) {
          const speakerSegments = segments.filter(s => s.speaker === sp).sort((a, b) => a.start - b.start);
          const segIdx = ayahNum > 0 ? ayahNum - 1 : 0;
          const seg = speakerSegments[segIdx];
          if (seg) {
            startT = seg.start;
            nextT = seg.end;
          } else if (sp === "kids") {
            // مقاطع المعلم موجودة ولكن لم يتم استخراج مقاطع الطفل بعد: الطفل يتلو بعد مقطع المعلم
            const teacherSegments = segments.filter(s => s.speaker === "teacher").sort((a, b) => a.start - b.start);
            const tSeg = teacherSegments.find(s => s.ayah === ayahNum) || teacherSegments[segIdx];
            if (tSeg) {
              startT = tSeg.end;
              const nextTSeg = teacherSegments.find(s => s.ayah === ayahNum + 1) || teacherSegments[teacherSegments.indexOf(tSeg) + 1];
              nextT = nextTSeg ? nextTSeg.start : (a.duration || (tSeg.end + 15));
            } else {
              const total = surah.ayahCount || 1;
              const dur = a.duration && isFinite(a.duration) ? a.duration : 60;
              const ayahDur = dur / total;
              startT = segIdx * ayahDur + (ayahDur * 0.48);
              nextT = Math.min(dur, (segIdx + 1) * ayahDur);
            }
          } else {
            const total = surah.ayahCount || 1;
            const dur = a.duration && isFinite(a.duration) ? a.duration : 60;
            const ayahDur = dur / total;
            startT = segIdx * ayahDur;
            nextT = segIdx * ayahDur + (ayahDur * 0.48);
          }
        } else {
          const segIdx = ayahNum > 0 ? ayahNum - 1 : 0;
          if (sp === "kids") {
            if (timings?.kids && timings.kids.length > 0 && timings.kids[segIdx] !== undefined) {
              startT = timings.kids[segIdx];
              nextT = timings.kids[segIdx + 1] !== undefined ? timings.kids[segIdx + 1] : (timings.teacher?.[segIdx + 1] ?? (a.duration || 1e9));
            } else if (timings?.kidsStart !== undefined && timings.teacher) {
              const t0 = timings.teacher[0] || 0;
              const curT = timings.teacher[segIdx] || 0;
              startT = timings.kidsStart + (curT - t0);
              const nextTeacher = timings.teacher[segIdx + 1];
              nextT = nextTeacher !== undefined ? (timings.kidsStart + (nextTeacher - t0)) : (a.duration || 1e9);
            } else if (timings?.teacher && timings.teacher[segIdx] !== undefined) {
              const tStart = timings.teacher[segIdx];
              const tNext = timings.teacher[segIdx + 1] ?? (a.duration || (tStart + 15));
              startT = tStart + (tNext - tStart) * 0.48;
              nextT = tNext;
            } else {
              const total = surah.ayahCount || 1;
              const dur = a.duration && isFinite(a.duration) ? a.duration : 60;
              const ayahDur = dur / total;
              startT = segIdx * ayahDur + (ayahDur * 0.48);
              nextT = Math.min(dur, (segIdx + 1) * ayahDur);
            }
          } else {
            // المعلم وحده: يقف عند بداية مقطع الطفل أو عند منتصف الآية المشتركة
            const list = timings?.teacher || [];
            if (list[segIdx] !== undefined) {
              startT = list[segIdx];
              const nextAyahStart = list[segIdx + 1];
              if (timings?.kids && timings.kids[segIdx] !== undefined && timings.kids[segIdx] > startT) {
                // وقت بداية الطفل معلوم بدقة: يقف المعلم عنده مباشرة
                nextT = timings.kids[segIdx];
              } else if (timings?.kidsStart !== undefined) {
                // قسم المعلم مفصول عن قسم الطفل في نفس الملف: يقف قبل قسم الطفل
                nextT = Math.min(nextAyahStart ?? timings.kidsStart, timings.kidsStart);
              } else if (nextAyahStart !== undefined && nextAyahStart > startT) {
                // ملف التلقين المدمج: المعلم يقرأ في النصف الأول (~48%) فقط ثم يتوقف
                nextT = startT + (nextAyahStart - startT) * 0.48;
              } else {
                const dur = a.duration && isFinite(a.duration) ? a.duration : (startT + 12);
                nextT = startT + (dur - startT) * 0.48;
              }
            } else {
              const total = surah.ayahCount || 1;
              const dur = a.duration && isFinite(a.duration) ? a.duration : 60;
              const ayahDur = dur / total;
              startT = segIdx * ayahDur;
              nextT = segIdx * ayahDur + (ayahDur * 0.48);
            }
          }
        }
      }

      // التقدير بالتساوي كان يفصل الآية الطويلة كالقصيرة: نعيد توزيعه بأوزان أطوال الآيات
      // حتى يبقى التظليل على الآية المسموعة نفسها أثناء التلاوة.
      if (!foundTimingInBox && !timings?.segments?.length && !timings?.teacher?.length &&
          a.duration > 0 && isFinite(a.duration)) {
        const total = surah.ayahCount || 1;
        const bounds = getAyahTimeBounds(surah.number, a.duration, total);
        const i0 = Math.max(0, Math.min(ayahNum > 0 ? ayahNum - 1 : 0, bounds.length - 2));
        const u0 = (a.duration * i0) / total;
        const u1 = (a.duration * (i0 + 1)) / total;
        const span = Math.max(0.001, u1 - u0);
        const remap = (t: number) =>
          bounds[i0] + ((Math.min(Math.max(t, u0), u1) - u0) / span) * (bounds[i0 + 1] - bounds[i0]);
        startT = remap(startT);
        nextT = remap(nextT);
      }

      // حراسة أخيرة: أي مدى معكوس أو معدوم (nextT <= startT) يُفسد التشغيل الفردي
      // (لا يُشغّل الطفل وحده ولا المعلم وحده)، فنستبدله بمدى آمن داخل مدة الملف.
      {
        const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
        if (dur > 0 && startT > dur - 0.2) startT = Math.max(0, dur - 0.2);
        if (!(nextT > startT + 0.05)) {
          const total = surah.ayahCount || 1;
          const est = dur > 0 ? Math.max(1.5, dur / total) : Math.max(3, ayahNum === 1 ? 6 : 5);
          nextT = dur > 0 ? Math.min(dur, startT + est) : startT + est;
        }
      }

      currentAyahStartRef.current = startT;
      currentAyahEndRef.current = nextT;
      // سرعة التلاوة المحفوظة تُعاد على كل مصدر جديد (load() يصفرها إلى 1)
      a.playbackRate = playbackSpeedRef.current;
      try {
        a.preservesPitch = true;
      } catch {
        /* ignore */
      }
      // ضبط stopAtRef دائماً على نهاية المقطع (nextT) لضمان إيقاف أو انتقال الصوت فور انتهاء تلاوة المتحدث المختار
      stopAtRef.current = nextT;
      expectedStartTimeRef.current = startT;
      // انتقال سلس دون تقطيع أو "كسر" بين الآيات: إذا كان نفس الملف يعمل حالياً والمقطع التالي يبعد أقل من 1.25 ثانية نترك الصوت ينساب طبيعياً بلا قفز قسري
      const isSeamlessNext =
        sameSrc &&
        !a.paused &&
        startT >= a.currentTime - 0.25 &&
        startT <= a.currentTime + 1.25;
      if (isSeamlessNext) {
        isSeekingRef.current = false;
      } else {
        isSeekingRef.current = true;
        seekStartedAtRef.current = performance.now();
        try {
          if (Math.abs(a.currentTime - startT) > 0.08) {
            a.currentTime = startT;
          }
        } catch { /* ignore */ }
      }
      highlightAyah(surah.number, ayahNum, sp, boxIndex);
      pendingPlaybackRef.current = null;

      if (isAborted()) return;

      if (!isSeamlessNext || a.paused) {
        requestPlay("mushaf", a);
        a.play().then(() => {
          if (isAborted()) {
            try { a.pause(); } catch { /* ignore */ }
            return;
          }
          setIsPlaying(true);
          setNeedsTap(false);
          updateMediaSession({
            title: `سورة ${surah.name} - آية ${ayahNum}`,
            artist: "القرآن الكريم",
            album: "المصحف المرتل برواية ورش",
            onPlay: () => { const aud = audioRef.current; if (aud && isMountedRef.current) aud.play().catch(() => {}); },
            onPause: () => { const aud = audioRef.current; if (aud) aud.pause(); },
          });
          setMediaPlaybackState("playing");
          if (requestRef.current) cancelAnimationFrame(requestRef.current);
          requestRef.current = requestAnimationFrame(trackAudio);
        }).catch((err: unknown) => {
          if (isAborted()) return;
          setIsPlaying(false);
          if ((err as { name?: string } | null)?.name === "NotAllowedError") {
            setNeedsTap(true);
            setHudOpen(true);
            toast({
              title: "اضغط زر التشغيل لبدء الصوت",
              description: "المتصفح يتطلب نقرة مباشرة على زر التشغيل لبدء التلاوة.",
            });
          }
          console.warn("تعذّر تشغيل الصوت:", err);
        });
      } else {
        setIsPlaying(true);
        setNeedsTap(false);
        if (requestRef.current) cancelAnimationFrame(requestRef.current);
        requestRef.current = requestAnimationFrame(trackAudio);
      }
    };

    const guardedStartPlayback = () => {
      if (isAborted()) return;
      startPlayback();
    };

    pendingPlaybackRef.current = guardedStartPlayback;

    // حارِس تعليق المصدر: يعمل فقط مع روابط الإنترنت — أما الملف المحمّل أو المحلي فلا يذهب للإنترنت أبداً
    if (sourceWatchdogRef.current) {
      window.clearTimeout(sourceWatchdogRef.current);
      sourceWatchdogRef.current = null;
    }
    const isOfflineOrLocalSrc =
      targetSrc.startsWith("blob:") ||
      targetSrc.startsWith("data:") ||
      targetSrc.startsWith("asset:") ||
      targetSrc.startsWith("tauri:") ||
      targetSrc.startsWith("http://asset.") ||
      targetSrc.startsWith("/local-disk-audio/") || targetSrc.startsWith("/__local_audio__/");
    const sourceChain = isOfflineOrLocalSrc
      ? [targetSrc]
      : [targetSrc, getFallbackAudioUrl(surah.number), getArchiveGatewayAudioUrl(surah.number)]
          .filter((u, i, arr) => !!u && arr.indexOf(u) === i);
    let sourceIdx = Math.max(0, sourceChain.indexOf(targetSrc));

    const armWatchdog = () => {
      if (isOfflineOrLocalSrc || isAborted()) return;
      if (sourceWatchdogRef.current) window.clearTimeout(sourceWatchdogRef.current);
      sourceWatchdogRef.current = window.setTimeout(() => {
        if (isAborted()) return;
        const el = audioRef.current;
        if (!el || el.readyState >= 1) return; // وصلت البيانات — لا حاجة للبديل
        const nextIdx = sourceIdx + 1;
        if (nextIdx >= sourceChain.length) return; // لا بديل متبقٍ
        sourceIdx = nextIdx;
        const nextUrl = sourceChain[nextIdx];
        if (nextUrl.includes("archive.org")) reportHuggingFaceFailure();
        el.src = nextUrl;
        el.load();
        el.addEventListener("loadedmetadata", () => pendingPlaybackRef.current?.(), { once: true });
        armWatchdog();
      }, 5000);
    };

    const clearWatchdog = () => {
      if (sourceWatchdogRef.current) {
        window.clearTimeout(sourceWatchdogRef.current);
        sourceWatchdogRef.current = null;
      }
    };

    if (isAborted()) return;

    if (!sameSrc) {
      a.dataset.failedChain = "";
      a.src = targetSrc;
      a.load();
      if (a.readyState >= 1 && a.duration > 0) {
        guardedStartPlayback();
      } else {
        a.addEventListener("loadedmetadata", guardedStartPlayback, { once: true });
        armWatchdog();
      }
    } else {
      if (a.readyState >= 1 && a.duration > 0) guardedStartPlayback();
      else {
        a.addEventListener("loadedmetadata", guardedStartPlayback, { once: true });
        if (a.readyState < 1) armWatchdog();
      }
    }

    // أوقف الحارِس متى ما بدأ التشغيل فعلياً
    if (sourceWatchdogRef.current) {
      const stopWatchdog = () => clearWatchdog();
      a.addEventListener("playing", stopWatchdog, { once: true });
      a.addEventListener("loadedmetadata", stopWatchdog, { once: true });
    }
  }, [actualPage, resolveAudioSrc, isShuffled, shuffledPageOrder, customPageOrder, preloadAudioForSpeaker]);

  const advanceSurah = useCallback((sp: Speaker) => {
    if (!activeSurah) return;

    // افتراضياً (عند عدم تفعيل «تواصل للسور»): تتوقف التلاوة بهدوء عند نهاية السورة دون القفز لسورة أو مقطع آخر
    if (!autoAdvanceSurahRef.current) {
      stopAtRef.current = null;
      audioRef.current?.pause();
      setIsPlaying(false);
      setActiveAyahNum(-1);
      setActiveSurahNum(-1);
      clearAllHighlights();
      toast({
        title: `انتهت تلاوة سورة ${activeSurah.name}`,
        description: "توقفت القراءة بنهاية السورة. يمكنك تفعيل «تواصل للسور» للمتابعة التلقائية.",
      });
      return;
    }

    // 1) الانتقال للسورة التالية داخل نفس الصفحة
    const page = pages[actualPage];
    const surahIdx = page.surahs.findIndex(s => s.number === activeSurah.number);
    if (surahIdx >= 0 && surahIdx < page.surahs.length - 1) {
      const nextSurah = page.surahs[surahIdx + 1];
      setSelectedSurahIdx(surahIdx + 1);
      
      const pageBoxes = allBoxesRef.current;
      const nextSurahBoxes = pageBoxes.filter(b => b.surah === nextSurah.number).sort((a,b) => a.ayah - b.ayah);
      const firstAyah = nextSurahBoxes[0]?.ayah ?? 1;
      const firstBoxIndex = nextSurahBoxes.length > 0 ? pageBoxes.indexOf(nextSurahBoxes[0]) : undefined;
      
      setSelectedAyah(firstAyah);
      playAyah(nextSurah, firstAyah, sp, firstBoxIndex);
      return;
    }

    // 2) آخر سورة في الصفحة → ننتقل للصفحة التالية تلقائياً ونكمل منها.
    // هذا هو الإصلاح الأساسي: كان التشغيل يتوقف تماماً عند نهاية الصفحة
    // فلا يمكن الاستماع لسورة التالية («استمع إلى طفل» / «تقسيم الحفظ») بشكل متواصل.
    const order = isShuffled && shuffledPageOrder.length === pages.length ? shuffledPageOrder : null;
    const nextPageIndex = actualPage + 1;
    if (nextPageIndex >= pages.length) {
      // نهاية المصحف — إيقاف طبيعي
      setIsPlaying(false);
      clearAllHighlights();
      return;
    }

    const resolvedPage = order ? order[nextPageIndex] : nextPageIndex;
    const nextPage = pages[resolvedPage];
    if (!nextPage || nextPage.surahs.length === 0) {
      setIsPlaying(false);
      clearAllHighlights();
      return;
    }

    const nextSurah = nextPage.surahs[0];
    autoFollowRef.current = true;               // يمنع إيقاف الصوت عند تغيير الصفحة
    setCurrentPage(resolvedPage);
    setSelectedSurahIdx(0);

    const cachedNextAll = allBoxesRef.current;
    const nextBoxes = cachedNextAll.filter(b => b.surah === nextSurah.number).sort((a, b) => a.ayah - b.ayah);
    const firstAyah = nextBoxes[0]?.ayah ?? 1;
    const firstBoxIndex = nextBoxes.length > 0 ? cachedNextAll.indexOf(nextBoxes[0]) : undefined;

    setSelectedAyah(firstAyah);
    const routeEp = getAudioRouteEpoch();
    // تأخير قصير حتى يُحدَّث src الصوت للصفحة الجديدة قبل التشغيل
    window.setTimeout(() => {
      if (!isMountedRef.current || !isAudioRouteEpochCurrent(routeEp)) return;
      playAyah(nextSurah, firstAyah, sp, firstBoxIndex);
    }, 260);
  }, [activeSurah, actualPage, playAyah, clearAllHighlights, pages, isShuffled, shuffledPageOrder]);

  const handleAyahSegmentEnd = useCallback(() => {
    stopAtRef.current = null;
    isHandlingSegmentEndRef.current = false;
    const a = audioRef.current; if (!a || !activeSurah) return;

    // ── أجزاء الآية الطويلة: أكمل الجزء التالي من نفس الآية قبل أي انتقال ──
    const pendingPart = partQueueRef.current.shift();
    if (pendingPart) {
      // تحميل مسبق للمقطع التالي (إن وُجد) لتقليل فجوة teacher↔child
      const _nextPending = partQueueRef.current[0];
      if (_nextPending && activeSurah) void preloadAudioForSpeaker(activeSurah.number, _nextPending.speaker);
      currentSpeakerRef.current = pendingPart.speaker;
      setActiveSpeaker(pendingPart.speaker);
      playAyah(activeSurah, currentAyahRef.current, pendingPart.speaker, partBoxIndexRef.current, pendingPart);
      return;
    }
    partBoxIndexRef.current = undefined;

    // === READ FROM REFS to always get the latest values (not stale closures) ===
    const mode = playModeRef.current;
    const repeat = repeatCountRef.current;
    const continuous = continuousPlayRef.current;

    const savedTimingsAll = getSavedTimings()[activeSurah.number];
    const resolvedTimings = getSurahTimings(activeSurah.number);
    // كشف صوت الطفل من جميع مصادر التقسيم: المربعات المحفوظة + توقيتات الآيات + مقاطع السورة
    const ayahBoxes = allBoxesRef.current
      .filter(b => b.surah === activeSurah.number && b.ayah === currentAyahRef.current);
    const boxHasKids = ayahBoxes.some(b =>
      (b.kidsStart !== undefined && b.kidsEnd !== undefined && b.kidsEnd > b.kidsStart + 0.05) ||
      (b.parts && b.parts.some(p => p.kStart !== undefined && p.kEnd !== undefined && p.kEnd > p.kStart + 0.05))
    );
    const ayahIdx0 = currentAyahRef.current > 0 ? currentAyahRef.current - 1 : -1;
    const timingHasKidsForAyah =
      (ayahIdx0 >= 0 && resolvedTimings?.kids?.[ayahIdx0] !== undefined) ||
      !!resolvedTimings?.segments?.some(s => s.speaker === "kids" && (s.ayah === currentAyahRef.current || ayahIdx0 === -1)) ||
      savedTimingsAll?.kidsStart !== undefined ||
      resolvedTimings?.kidsStart !== undefined;
    const hasKidsForAyah = boxHasKids || timingHasKidsForAyah || hasKidsRecitation(activeSurah.number);

    const advanceToNextSegment = (sp: Speaker) => {
      const pageBoxes = allBoxesRef.current;
      const surahBoxesUnsorted = pageBoxes.filter(b => b.surah === activeSurah.number);
      const sortedBoxesWithIndex = surahBoxesUnsorted.map(b => ({ box: b, globalIndex: pageBoxes.indexOf(b) }))
        .sort((a, b) => a.box.ayah - b.box.ayah);

      let nextItem = null;
      let currentIndex = -1;

      if (currentBoxIndexRef.current !== -1) {
        currentIndex = sortedBoxesWithIndex.findIndex(item => item.globalIndex === currentBoxIndexRef.current);
      } else {
        currentIndex = sortedBoxesWithIndex.map(item => item.box.ayah).lastIndexOf(currentAyahRef.current);
      }

      for (let i = currentIndex + 1; i < sortedBoxesWithIndex.length; i++) {
        const candidate = sortedBoxesWithIndex[i];
        // آية واحدة فقط في المرة: أي صندوق لنفس الآية (سطر إضافي أو نسخة مكرّرة)
        // يُتجاهل تماماً، فلا تُشغَّل الآية نفسها مرتين ولا يُظلَّل غيرها.
        if (candidate.box.ayah <= currentAyahRef.current) continue;
        nextItem = candidate;
        break;
      }

      // ── حدّ المدى «من آية ← إلى آية»: نتوقف بسلاسة عند آخر آية في المدى ──
      const rng = playRangeRef.current;
      if (rng && activeSurah.number === rng.surah) {
        const totalAyahs = activeSurah.ayahCount || 7;
        const after = nextItem
          ? nextItem.box.ayah
          : (currentAyahRef.current < totalAyahs ? currentAyahRef.current + 1 : totalAyahs);
        // @ts-expect-error debug probe
        window.__qrRange = { after, rng, cur: currentAyahRef.current };
        if (after > rng.to) {
          stopAtRef.current = null;
          audioRef.current?.pause();
          setIsPlaying(false);
          setActiveAyahNum(-1);
          setActiveSurahNum(-1);
          clearAllHighlights();
          toast({ title: "انتهى المدى المحدد", description: `من الآية ${rng.from} إلى الآية ${rng.to}` });
          return;
        }
      }

      if (nextItem) {
        setSelectedAyah(nextItem.box.ayah);
        playAyah(activeSurah, nextItem.box.ayah, sp, nextItem.globalIndex);
      } else {
        const totalAyahs = activeSurah.ayahCount || 7;
        const curAyah = currentAyahRef.current > 0 ? currentAyahRef.current : 1;
        if (curAyah < totalAyahs) {
          const nextAyah = curAyah + 1;
          setSelectedAyah(nextAyah);
          playAyah(activeSurah, nextAyah, sp);
        } else {
          advanceSurah(sp);
        }
      }
    };

    // وضع "معاً" (المعلم ثم الطفل حسب التقسيم): عند انتهاء المعلم ننتقل لصوت الطفل لنفس الآية قبل الانتقال للآية التالية
    if (mode === "both") {
      if (currentSpeakerRef.current === "teacher" && hasKidsForAyah) {
        playAyah(
          activeSurah,
          currentAyahRef.current,
          "kids",
          currentBoxIndexRef.current !== -1 ? currentBoxIndexRef.current : undefined,
        );
        return;
      }
      // انتهى دور الطفل (أو لم يكن للآية مقطع طفل): نتحقق من التكرار على كامل (المعلم + الطفل)
      if (repeat === 999 || currentRepeatRef.current < repeat) {
        currentRepeatRef.current++;
        playAyah(
          activeSurah,
          currentAyahRef.current,
          "teacher",
          currentBoxIndexRef.current !== -1 ? currentBoxIndexRef.current : undefined,
        );
      } else {
        currentRepeatRef.current = 0;
        if (continuous) {
          advanceToNextSegment("teacher");
        } else {
          setIsPlaying(false);
        }
      }
      return;
    }

    // "teacher" or "kids" only mode
    const speakerForMode: Speaker = mode === "kids" ? "kids" : "teacher";

    if (repeat === 999 || currentRepeatRef.current < repeat) {
      currentRepeatRef.current++;
      playAyah(activeSurah, currentAyahRef.current, speakerForMode, currentBoxIndexRef.current !== -1 ? currentBoxIndexRef.current : undefined);
    } else {
      currentRepeatRef.current = 0;
      if (continuous) {
        advanceToNextSegment(speakerForMode);
      } else {
        setIsPlaying(false);
      }
    }
  }, [activeSurah, playAyah, actualPage, advanceSurah, clearAllHighlights, pages, hasKidsRecitation, preloadAudioForSpeaker]);

  const trackAudio = useCallback(() => {
    trackAliveRef.current = performance.now();
    const a = audioRef.current;
    if (!a || !activeSurah) return;

    if (a.seeking) {
      if (!a.paused) requestRef.current = requestAnimationFrame(trackAudio);
      return;
    }
    if (isSeekingRef.current) {
      const targetStart = expectedStartTimeRef.current;
      const elapsedSeekMs = performance.now() - seekStartedAtRef.current;
      const closeToTarget = Math.abs(a.currentTime - targetStart) < 0.75;
      const insideSegmentWindow =
        stopAtRef.current !== null
          ? a.currentTime >= targetStart - 0.15 && a.currentTime < stopAtRef.current - 0.2
          : a.currentTime >= targetStart - 0.15;

      if (closeToTarget || (!a.seeking && insideSegmentWindow) || elapsedSeekMs > 3000) {
        isSeekingRef.current = false;
      } else {
        if (!a.paused) requestRef.current = requestAnimationFrame(trackAudio);
        return;
      }
    }

    if (stopAtRef.current !== null && a.currentTime >= stopAtRef.current - 0.01) {
      // أجزاء الآية الطويلة تُكمل أولاً، مستقلة عن التكرار أو التشغيل المستمر
      if (partQueueRef.current.length > 0) {
        stopAtRef.current = null;
        segmentEndGuardRef.current = true;
        handleAyahSegmentEndRef.current();
        return;
      }
      if (repeatCountRef.current > 0) {
        if (repeatCountRef.current === 999 || currentRepeatRef.current < repeatCountRef.current) {
          currentRepeatRef.current++;
          isSeekingRef.current = true;
          seekStartedAtRef.current = performance.now();
          expectedStartTimeRef.current = currentAyahStartRef.current;
          a.currentTime = currentAyahStartRef.current;
          if (!a.paused) requestRef.current = requestAnimationFrame(trackAudio);
          return;
        } else {
          currentRepeatRef.current = 0;
          if (continuousPlayRef.current) {
            stopAtRef.current = null;
            segmentEndGuardRef.current = true;
            handleAyahSegmentEndRef.current();
            return;
          } else {
            a.pause();
            setIsPlaying(false);
            stopAtRef.current = null;
            return;
          }
        }
      }

      if (continuousPlayRef.current) {
        stopAtRef.current = null;
        segmentEndGuardRef.current = true;
        handleAyahSegmentEndRef.current();
        return;
      } else {
        a.pause();
        setIsPlaying(false);
        stopAtRef.current = null;
        return;
      }
    }

    // توفير المعالج والبطارية: إيقاف فحص التظليل عند إخفاء الشاشة وتقليص مسح الصناديق إلى ~11 مرة/ثانية مع بقاء دقة التوقف لكل إطار
    const nowMs = trackAliveRef.current;
    const shouldScanHighlights =
      !document.hidden &&
      (currentAyahRef.current === -1 || nowMs - trackHighlightCheckRef.current >= 90);

    if (!shouldScanHighlights) {
      if (Math.abs(a.currentTime - lastSavedTimeRef.current) >= 2) {
        lastSavedTimeRef.current = a.currentTime;
        localStorage.setItem(MUSHAF_LAST_SURAH, String(activeSurah.number));
        localStorage.setItem(MUSHAF_LAST_TIME, String(a.currentTime));
      }
      if (!a.paused && !document.hidden) {
        requestRef.current = requestAnimationFrame(trackAudio);
      }
      return;
    }
    trackHighlightCheckRef.current = nowMs;

    const pageBoxes = allBoxesRef.current;
    const surahBoxes = pageBoxes.filter(b => b.surah === activeSurah.number);

    let activeBox = null;
    let foundSpeaker: Speaker | null = null;
    let activeBoxGlobalIndex = -1;

    const currentSp = currentSpeakerRef.current;

    // فصل تام بين المعلم والطفل في التظليل:
    // إذا كان المتحدث الحالي طفلاً، لا يُفحص سوى توقيت الطفل (kidsStart/End).
    // وإذا كان المتحدث معلماً، لا يُفحص سوى توقيت المعلم (audioStart/End).
    if (currentSp === "kids") {
      // توقيتات الطفل تأتي من: توقيتات الصندوق ← توقيتات المخزن kids[] ← إزاحة قسم الطفل في نفس الملف.
      // لا تُستخدم أبداً توقيتات قسم المعلم (audioStart/audioEnd) كتوقيت للطفل لأنها لن تتطابق أبداً.
      const kTimings = getSurahTimings(activeSurah.number);
      const kidList = kTimings?.kids || [];
      const teachList = kTimings?.teacher || [];
      const segs = kTimings?.segments || [];
      const kidsSectionOffset = kTimings?.kidsStart !== undefined
        ? kTimings.kidsStart - (teachList[0] ?? 0)
        : 0;

      for (let i = 0; i < pageBoxes.length; i++) {
        const box = pageBoxes[i];
        if (box.surah !== activeSurah.number) continue;

        const idx = box.ayah > 0 ? box.ayah - 1 : 0;
        let kStart = box.kidsStart;
        let kEnd = box.kidsEnd;

        if (kStart === undefined || kEnd === undefined) {
          const seg = segs.find(s => s.speaker === "kids" && s.ayah === box.ayah);
          if (seg && seg.end > seg.start + 0.05) {
            kStart = seg.start;
            kEnd = seg.end;
          } else if (box.ayah > 0 && kidList[idx] !== undefined) {
            kStart = kidList[idx];
            const nk = kidList[idx + 1];
            const nt = teachList[idx + 1];
            const bound = nt !== undefined && nt > kStart ? (nk !== undefined && nk > kStart ? Math.min(nk, nt) : nt) : nk;
            kEnd = bound !== undefined && bound > kStart ? bound : (a.duration || kStart + 10);
          } else if (box.ayah > 0 && kTimings?.kidsStart !== undefined && teachList[idx] !== undefined) {
            kStart = teachList[idx] + kidsSectionOffset;
            kEnd = (teachList[idx + 1] !== undefined ? teachList[idx + 1] : (a.duration || (teachList[idx] + 10))) + kidsSectionOffset;
          }
        }

        if (kStart !== undefined && kEnd !== undefined && kEnd > kStart) {
          const endThreshold = kEnd + 0.15;
          if (a.currentTime >= (kStart - 0.05) && a.currentTime <= endThreshold) {
            activeBox = box;
            foundSpeaker = "kids";
            activeBoxGlobalIndex = i;
            break;
          }
        }
      }
    } else {
      for (let i = 0; i < pageBoxes.length; i++) {
        const box = pageBoxes[i];
        if (box.surah !== activeSurah.number) continue;
        if (box.audioStart !== undefined && box.audioEnd !== undefined) {
          const endThreshold = box.audioEnd + 0.15;
          if (a.currentTime >= (box.audioStart - 0.05) && a.currentTime <= endThreshold) {
            activeBox = box;
            foundSpeaker = "teacher";
            activeBoxGlobalIndex = i;
            break;
          }
        }
      }
    }

    if (activeBox && foundSpeaker) {
      if (activeBoxGlobalIndex !== currentBoxIndexRef.current || foundSpeaker !== currentSpeakerRef.current) {
        currentAyahRef.current = activeBox.ayah;
        currentBoxIndexRef.current = activeBoxGlobalIndex;
        currentSpeakerRef.current = foundSpeaker;
        currentBoxLabelRef.current = activeBox.label || null;
        highlightAyah(activeSurah.number, activeBox.ayah, foundSpeaker, activeBoxGlobalIndex);
      }
    } else {
      const timings = getSurahTimings(activeSurah.number);
      const allSegments = timings?.segments || [];
      const speakerSegments = allSegments.filter(s => s.speaker === currentSp);
      if (speakerSegments.length > 0) {
        const activeSeg = speakerSegments.find(s => a.currentTime >= s.start && a.currentTime <= s.end);
        if (activeSeg) {
          // Use segment's own ayah field if available, fallback to index-based lookup
          const segAyah = activeSeg.ayah;
          let ayahNumber: number;
          if (segAyah !== undefined) {
            ayahNumber = segAyah;
          } else {
            const sortedSpeakerSegs = [...speakerSegments].sort((a, b) => a.start - b.start);
            const ayahIdx = sortedSpeakerSegs.findIndex(s => s.id === activeSeg.id);
            const sortedBoxes = [...surahBoxes].sort((a, b) => a.ayah - b.ayah);
            ayahNumber = sortedBoxes[ayahIdx]?.ayah ?? (ayahIdx + 1);
          }

          if (ayahNumber !== currentAyahRef.current || activeSeg.speaker !== currentSpeakerRef.current || currentBoxIndexRef.current !== -1) {
            currentAyahRef.current = ayahNumber;
            currentBoxIndexRef.current = -1;
            currentSpeakerRef.current = activeSeg.speaker;
            currentBoxLabelRef.current = null;
            highlightAyah(activeSurah.number, ayahNumber, activeSeg.speaker);
          }
        } else {
          if (a.paused && currentAyahRef.current !== -1) {
            currentAyahRef.current = -1;
            currentBoxIndexRef.current = -1;
            clearAllHighlights();
          }
        }
      } else if (currentSp === "kids" && allSegments.some(s => s.speaker === "teacher")) {
        const teacherSegs = allSegments.filter(s => s.speaker === "teacher").sort((a, b) => a.start - b.start);
        let foundKidSeg = false;
        for (let i = 0; i < teacherSegs.length; i++) {
          const tSeg = teacherSegs[i];
          const nextTSeg = teacherSegs[i + 1];
          const kStart = tSeg.end;
          const kEnd = nextTSeg ? nextTSeg.start : (a.duration || (tSeg.end + 20));
          if (a.currentTime >= (kStart - 0.05) && a.currentTime <= (kEnd + 0.15)) {
            const segAyah = tSeg.ayah;
            let ayahNumber: number;
            if (segAyah !== undefined) {
              ayahNumber = segAyah;
            } else {
              const sortedBoxes = [...surahBoxes].sort((a, b) => a.ayah - b.ayah);
              ayahNumber = sortedBoxes[i]?.ayah ?? (i + 1);
            }
            if (ayahNumber !== currentAyahRef.current || currentSpeakerRef.current !== "kids" || currentBoxIndexRef.current !== -1) {
              currentAyahRef.current = ayahNumber;
              currentBoxIndexRef.current = -1;
              currentSpeakerRef.current = "kids";
              currentBoxLabelRef.current = null;
              highlightAyah(activeSurah.number, ayahNumber, "kids");
            }
            foundKidSeg = true;
            break;
          }
        }
        if (!foundKidSeg && currentAyahRef.current !== -1) {
          currentAyahRef.current = -1;
          currentBoxIndexRef.current = -1;
          clearAllHighlights();
        }
      } else {
        const speaker: Speaker = currentSp;
        const list = speaker === "kids" && timings?.kids ? timings.kids : timings?.teacher || [];
        if (list.length > 0) {
          let idx = 0;
          for (let i = 0; i < list.length; i++) {
            if (list[i] <= a.currentTime + 0.05) idx = i;
            else break;
          }
          const ayahOnlyBoxes = surahBoxes.filter(b => b.ayah > 0).sort((a, b) => a.ayah - b.ayah);
          const actualCount = getActualAyahCount(activeSurah.number, activeSurah.ayahCount);
          const fallbackNumber = Math.min(idx + 1, actualCount);
          const ayahNumber = ayahOnlyBoxes[idx]?.ayah ?? fallbackNumber;
          if (ayahNumber !== currentAyahRef.current || speaker !== currentSpeakerRef.current || currentBoxIndexRef.current !== -1) {
            currentAyahRef.current = ayahNumber;
            currentBoxIndexRef.current = -1;
            currentSpeakerRef.current = speaker;
            currentBoxLabelRef.current = null;
            highlightAyah(activeSurah.number, ayahNumber, speaker);
          }
        } else {
          // Linear estimation fallback when no timings exist
          const total = activeSurah.ayahCount;
          if (total > 0 && a.duration > 0 && isFinite(a.duration)) {
            const ayahDur = a.duration / total;
            const idx = Math.min(Math.floor(a.currentTime / ayahDur), total - 1);
            const ayahOnlyBoxes = surahBoxes.filter(b => b.ayah > 0).sort((a, b) => a.ayah - b.ayah);
            const matchingBox = ayahOnlyBoxes[idx] || surahBoxes.find(b => b.ayah === idx + 1);
            if (matchingBox) {
              const ayahNumber = matchingBox.ayah;
              const globalIdx = pageBoxes.indexOf(matchingBox);
              const speaker = currentSpeakerRef.current || "teacher";
              if (ayahNumber !== currentAyahRef.current || speaker !== currentSpeakerRef.current || currentBoxIndexRef.current !== globalIdx) {
                currentAyahRef.current = ayahNumber;
                currentBoxIndexRef.current = globalIdx;
                currentSpeakerRef.current = speaker;
                currentBoxLabelRef.current = matchingBox.label || null;
                highlightAyah(activeSurah.number, ayahNumber, speaker, globalIdx);
              }
            }
          }
        }
      }
    }

    if (Math.abs(a.currentTime - lastSavedTimeRef.current) >= 2) {
      lastSavedTimeRef.current = a.currentTime;
      localStorage.setItem(MUSHAF_LAST_SURAH, String(activeSurah.number));
      localStorage.setItem(MUSHAF_LAST_TIME, String(a.currentTime));
    }

    if (!a.paused && !document.hidden) {
      requestRef.current = requestAnimationFrame(trackAudio);
    }
  }, [activeSurah, actualPage, getActualAyahCount, handleAyahSegmentEnd, highlightAyah, clearAllHighlights]);

  useEffect(() => {
    if (isPlaying) {
      requestRef.current = requestAnimationFrame(trackAudio);
    } else {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    }
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isPlaying, trackAudio]);

  // حارِس استمرارية التظليل: بعض مسارات "انتقال الآية" تنتهي بـ return بلا جدولة إطار جديد،
  // فتتوقف حلقة المتابعة نهائياً ويبقى التظليل مجمّداً رغم أن الصوت يعمل. نعيد تشغيلها ذاتياً.
  useEffect(() => {
    const id = window.setInterval(() => {
      // لا حاجة لإحياء الحلقة والنافذة مخفية (لا أحد يرى التظليل)
      if (document.hidden) return;
      const a = audioRef.current;
      if (!a || a.paused) return;
      if (performance.now() - trackAliveRef.current < 600) return;
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      requestRef.current = requestAnimationFrame(trackAudio);
    }, 800);
    return () => window.clearInterval(id);
  }, [trackAudio]);

  // مصدر ثانٍ للمتابعة: حدث timeupdate يعمل حتى عندما يُوقف المتصفح requestAnimationFrame
  // (نافذة غير مرئية / وضع توفير الطاقة) وكان التظليل يتجمّد رغم استمرار الصوت.
  // توفير الموارد: عندما تكون النافذة مخفية (شاشة مقفلة أثناء الاستماع) لا نحدّث
  // التظليل إطلاقاً — الصوت يعمل أصلياً — ونستأنف فور عودة الرؤية.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => {
      if (document.hidden) return;
      if (!a.paused) trackAudio();
    };
    const onVis = () => {
      if (!document.hidden && !a.paused) trackAudio();
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("seeked", onTime);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("seeked", onTime);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [trackAudio]);


  // Keep ref always pointing to the latest handleAyahSegmentEnd
  useEffect(() => {
    handleAyahSegmentEndRef.current = handleAyahSegmentEnd;
  }, [handleAyahSegmentEnd]);


  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const audioDurationRef = useRef(0);
  const [playbackSpeed] = useState<number>(1);

  const syncProgressBar = useCallback((curTime: number, durTime?: number) => {
    const bar = progressBarRef.current;
    if (!bar) return;
    const start = currentAyahStartRef.current || 0;
    const dur = durTime !== undefined && isFinite(durTime) ? durTime : audioDurationRef.current;
    const end = currentAyahEndRef.current > start ? currentAyahEndRef.current : dur;
    const span = Math.max(0.1, end - start);
    const pct = curTime > start
      ? Math.max(0, Math.min(100, ((curTime - start) / span) * 100))
      : 0;
    bar.style.width = `${pct}%`;
  }, []);

  // إخفاء تلقائي للشريط العائم بعد فترة قصيرة من التلاوة الهادئة،
  // ويعود عند أي نقرة على صفحة المصحف.
  useEffect(() => {
    if (!immersive || !isPlaying) return;
    const t = window.setTimeout(() => setHudOpen(false), 4500);
    return () => window.clearTimeout(t);
  }, [immersive, isPlaying, hudOpen]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => {
      // تحديث شريط التقدّم مباشرة عبر المرجع بلا إعادة تصيير كامل المصحف
      if (!document.hidden) syncProgressBar(a.currentTime);
    };
    const onVis = () => {
      if (!document.hidden) syncProgressBar(a.currentTime);
    };
    const onLoaded = () => {
      audioDurationRef.current = a.duration || 0;
      if (!document.hidden) syncProgressBar(a.currentTime, audioDurationRef.current);
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onLoaded);
    a.addEventListener("durationchange", onLoaded);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onLoaded);
      a.removeEventListener("durationchange", onLoaded);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [audioRef, syncProgressBar]);

  // أُزيل اختيار السرعة من التطبيق: التلاوة تعمل دائماً بالسرعة العادية 1×
  const handleSpeedChange = (_speed: number) => {
    playbackSpeedRef.current = 1;
    if (audioRef.current) audioRef.current.playbackRate = 1;
  };

  const cyclePlaybackSpeed = useCallback(() => {
    const i = SPEEDS.indexOf(playbackSpeed);
    handleSpeedChange(SPEEDS[(i + 1) % SPEEDS.length]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackSpeed]);

  const cycleRepeatCount = useCallback(() => {
    setRepeatCount(prev => {
      if (prev === 0) return 1;
      if (prev === 1) return 2;
      if (prev === 2) return 3;
      if (prev === 3) return 5;
      if (prev === 5) return 999;
      return 0;
    });
  }, [setRepeatCount]);

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return "00:00";
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
  };



  // Swipe page turning gestures
  const touchStartXRef = useRef<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? null;
    if (endX !== null) {
      const diffX = endX - touchStartXRef.current;
      const swipeThreshold = 50; // pixels
      if (diffX > swipeThreshold) {
        // Dragged finger to the right (RTL: Go to previous page)
        goPrev();
      } else if (diffX < -swipeThreshold) {
        // Dragged finger to the left (RTL: Go to next page)
        goNext();
      }
    }
    touchStartXRef.current = null;
  };

  const totalDisplayPages = isShuffled ? shuffledPageOrder.length : pages.length;
  useEffect(() => {
    if (!pageDataReady || totalDisplayPages === 0 || currentPage < totalDisplayPages) return;
    setCurrentPage(totalDisplayPages - 1);
  }, [currentPage, pageDataReady, totalDisplayPages]);

  // ── فرشات المصحف (كما في المصحف الورقي) ──
  // الصفحة 1 وحدها دائماً (الفاتحة)، ثم كل زوج متتالٍ: (2+3)، (4+5)…
  // هذا يضمن أن الصفحتين في الحاسوب هما فعلاً وجهان متقابلان، لا صفحة عشوائية مع تاليتها.
  const displayPageNumbers = useMemo(
    () =>
      Array.from({ length: totalDisplayPages }, (_, i) => {
        const p = pages[getActualPageIndex(i)];
        if (!p) return Number.MAX_SAFE_INTEGER;
        const n = p.pageNumber || pageNumForKey(p.src);
        return n && Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
      }),
    [pages, getActualPageIndex, totalDisplayPages]
  );

  const spreads = useMemo<number[][]>(() => {
    const out: number[][] = [];
    if (!isDesktop) {
      for (let i = 0; i < displayPageNumbers.length; i++) out.push([i]);
      return out;
    }
    // على الحاسوب: وجهان متقابلان كالمصحف الورقي — الصفحة الزوجية يميناً
    // والفردية يساراً. الصفحة 0 (الفاتحة المنفصلة) و581 (أول جزء عمّ) تظهران
    // مفردتين لأن وجههما المقابل غير موجود في المصحف المتاح.
    let i = 0;
    while (i < displayPageNumbers.length) {
      const n = displayPageNumbers[i];
      const next = displayPageNumbers[i + 1];
      if (n === 0 || n % 2 === 1 || next !== n + 1) {
        out.push([i]);
        i += 1;
        continue;
      }
      out.push([i, i + 1]);
      i += 2;
    }
    return out;
  }, [displayPageNumbers, isDesktop]);

  const spreadIndexFor = useCallback(
    (displayIdx: number) => {
      const found = spreads.findIndex((sp) => sp.includes(displayIdx));
      return found >= 0 ? found : 0;
    },
    [spreads]
  );

  // ── الأبعاد الحقيقية لكل صورة صفحة (naturalWidth/naturalHeight) ──
  // طبقة التظليل تُقاس على أبعاد الصورة الفعلية لا على حاوية أكبر منها.
  const [imgDims, setImgDims] = useState<Record<string, { width: number; height: number }>>({});
  const imgDimsRef = useRef<Record<string, { width: number; height: number }>>({});
  const rememberImgDims = useCallback((src: string, el: HTMLImageElement | null) => {
    if (!src || !el || !el.naturalWidth || !el.naturalHeight) return;
    const old = imgDimsRef.current[src];
    if (old && old.width === el.naturalWidth && old.height === el.naturalHeight) return;
    const nextEntry = { width: el.naturalWidth, height: el.naturalHeight };
    imgDimsRef.current = { ...imgDimsRef.current, [src]: nextEntry };
    setImgDims((prev) => {
      const pOld = prev[src];
      if (pOld && pOld.width === nextEntry.width && pOld.height === nextEntry.height) return prev;
      return { ...prev, [src]: nextEntry };
    });
  }, []);

  const visiblePages = useMemo(() => {
    // إذا كان الفهرس المحفوظ أعلى من الصفحات المحلية المتاحة حالياً، اعرض
    // صفحة مؤقتة إلى أن تصل قائمة السيرفر، مع إبقاء currentPage لاستعادته لاحقاً.
    const displayPage = pageDataReady
      ? currentPage
      : Math.min(currentPage, Math.max(0, (isShuffled ? shuffledPageOrder.length : pages.length) - 1));
    const p1 = pages[getActualPageIndex(displayPage)];
    if (!p1) return [];
    if (!isDesktop) return [p1];

    const ids = spreads[spreadIndexFor(displayPage)] ?? [displayPage];
    const group = ids
      .map((i) => pages[getActualPageIndex(i)])
      .filter((p): p is PageInfo => Boolean(p));
    return group.length > 0 ? group : [p1];
  }, [currentPage, getActualPageIndex, isDesktop, isShuffled, pageDataReady, pages, shuffledPageOrder.length, spreads, spreadIndexFor]);

  // ضمان ظهور الصفحة: كثير من المتصفحات تُكمل تحميل الصورة من الكاش قبل ربط onLoad،
  // فلا يُستدعى الحدث أبداً وتبقى الصفحة شفافة. نتحقّق من جاهزية كل صورة معروضة دورياً
  // هنا بدل الاعتماد على onLoad وحده.
  useEffect(() => {
    let stopped = false;
    const check = () => {
      if (stopped) return;
      const imgs = document.querySelectorAll<HTMLImageElement>("img.mushaf-page-img[data-page-src]");
      imgs.forEach((img) => {
        const key = img.dataset.pageSrc;
        if (key && img.complete && img.naturalWidth > 0) {
          rememberImgDims(key, img);
          markLoaded(key);
        }
      });
    };
    check();
    const id = window.setInterval(check, 250);
    const stop = window.setTimeout(() => { window.clearInterval(id); stopped = true; }, 12000);
    return () => {
      stopped = true;
      window.clearInterval(id);
      window.clearTimeout(stop);
    };
  }, [markLoaded, rememberImgDims, visiblePages]);

  // ── مقاس الصفحة المعروضة: يُحسب من المساحة الحقيقية حتى تظهر الصفحتان معاً دائماً (حاسوب) ──
  const pageRatio = PAGE_IMAGE_SIZE.width / PAGE_IMAGE_SIZE.height;
  const pagesShown = Math.max(visiblePages.length, 1);
  const pageGap = 0;
  const availWidth = Math.max(0, stage.w - pageGap * (pagesShown - 1));
  const fittedWidth = stage.w > 0 ? Math.min(availWidth / pagesShown, stage.h * pageRatio) : 0;
  const fittedHeight = fittedWidth > 0 ? fittedWidth / pageRatio : 0;

  // مقاس إطار كل صفحة بنسبة الصورة الحقيقية: لا فراغ ولا إزاحة لمنطقة الصورة
  const frameFor = useCallback(
    (src: string) => {
      const dims = imgDims[src] ?? PAGE_IMAGE_SIZE;
      const ratio = dims.width / dims.height;
      const width = fittedWidth > 0 ? Math.min(fittedWidth, fittedHeight * ratio) : 0;
      return {
        dims,
        ratio,
        width,
        height: width > 0 ? width / ratio : 0,
        scX: dims.width / PAGE_IMAGE_SIZE.width,
        scY: dims.height / PAGE_IMAGE_SIZE.height,
      };
    },
    [imgDims, fittedWidth, fittedHeight],
  );

  const boxesByPageSrc = useMemo(() => {
    const map = new Map<string, AyahBox[]>();
    for (const p of pages) {
      map.set(p.src, getPageAyahBoxes(p.src));
    }
    boxesByPageSrcRef.current = map;
    return map;
  }, [pages, orderVersion]);

  const allBoxes = useMemo(() => {
    const out: AyahBox[] = [];
    for (const p of pages) {
      const list = boxesByPageSrc.get(p.src);
      if (list) out.push(...list);
    }
    allBoxesRef.current = out;
    return out;
  }, [pages, boxesByPageSrc]);

  // بداية فهرس مربعات كل صفحة داخل القائمة الشاملة — يُحسب حسابياً لأن getPageAyahBoxes
  // تُنشئ كائنات جديدة في كل نداء فلا تصلح المقارنة بالهوية (indexOf) لمطابقة التظليل بالصوت.
  const pageBoxStart = useMemo(() => {
    const map = new Map<string, number>();
    let acc = 0;
    for (const p of pages) {
      map.set(p.src, acc);
      acc += (boxesByPageSrc.get(p.src)?.length ?? 0);
    }
    return map;
  }, [pages, boxesByPageSrc]);
  // ── اتجاه قلب الصفحة: يُستخدم لتحريك المجموعة كلها (صفحة/صفحتين) معاً ──
  const [turnDir, setTurnDir] = useState<1 | -1>(1);
  const [turnKey, setTurnKey] = useState(0);
  // الحركة تُطبَّق عند القلب فقط ثم تُزال بعد انتهائها: إن توقّفت الحركة لأي سبب
  // (تبويب في الخلفية/جهاز بطيء) لا تبقى الصفحة مزاحة أو مصغّرة عن موضعها الصحيح.
  const [turning, setTurning] = useState(false);
  useEffect(() => {
    if (turnKey === 0) return;
    setTurning(true);
    const t = window.setTimeout(() => setTurning(false), 500);
    return () => window.clearTimeout(t);
  }, [turnKey]);
  const turnDirRef = useRef<1 | -1>(1);
  // مرجع محدَّث لأحدث صفحة معروضة (يُستخدم لمعرفة اتجاه القلب دون إعادة إنشاء الدالة)
  const currentPageRef = useRef(currentPage);
  useEffect(() => { currentPageRef.current = currentPage; }, [currentPage]);

  const goToPage = useCallback((i: number) => {
    if (i < 0 || i >= totalDisplayPages) return;
    const dir: 1 | -1 = i > currentPageRef.current ? 1 : -1;
    setTurnDir(dir);
    turnDirRef.current = dir;
    setTurnKey(k => k + 1);
    setCurrentPage(i);
  }, [totalDisplayPages]);
  
  const goPrev = useCallback(() => {
    const cur = Math.min(Math.max(currentPage, 0), Math.max(totalDisplayPages - 1, 0));
    const si = spreadIndexFor(cur);
    const prev = spreads[si - 1];
    goToPage(prev ? prev[0] : Math.max(0, cur - 1));
  }, [currentPage, totalDisplayPages, goToPage, spreadIndexFor, spreads]);

  const goNext = useCallback(() => {
    const cur = Math.min(Math.max(currentPage, 0), Math.max(totalDisplayPages - 1, 0));
    const si = spreadIndexFor(cur);
    const next = spreads[si + 1];
    goToPage(next ? next[0] : Math.min(totalDisplayPages - 1, cur + 1));
  }, [currentPage, totalDisplayPages, goToPage, spreadIndexFor, spreads]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goPrev();
      if (e.key === "ArrowLeft") goNext();
      if (e.key === "Escape") { if (controlsOpen) setControlsOpen(false); else navigate("/audio"); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [controlsOpen, navigate, goPrev, goNext]);

  // ── تحميل مسبق ذكي لصور الصفحات (تظهر فوراً عند التنقّل) ──
  // نُحمّل نافذة واسعة حول الصفحة الحالية (للأمام أكثر، لأن التنقّل للأمام أشيع)
  // مع تحديد عدد الطلبات المتزامنة حتى لا نُشبع الشبكة فتتأخر الصفحة الحالية.
  const preloadCacheRef = useRef<Set<string>>(new Set());
  const PRELOAD_AHEAD = 5;   // للأمام
  const PRELOAD_BEHIND = 3;  // للخلف
  const MAX_CONCURRENT_PRELOADS = 4;

  useEffect(() => {
    let cancelled = false;
    // ترتيب الأهداف: الحالية أولاً، ثم ما بعدها بالتدريج، ثم السابقة
    const targets: number[] = [currentPage];
    for (let d = 1; d <= PRELOAD_AHEAD; d++) targets.push(currentPage + d);
    for (let d = 1; d <= PRELOAD_BEHIND; d++) targets.push(currentPage - d);

    const queue = targets
      .filter(d => d >= 0 && d < totalDisplayPages)
      .map(d => pages[getActualPageIndex(d)])
      .filter((p): p is PageInfo => !!p)
      .map(p => imgSrcFor(p.src))
      .filter(src => !!src && !preloadCacheRef.current.has(src));

    // إزالة المكرّرات مع الحفاظ على الأولوية
    const unique = Array.from(new Set(queue));

    let active = 0;
    let cursor = 0;

    const pump = () => {
      while (!cancelled && active < MAX_CONCURRENT_PRELOADS && cursor < unique.length) {
        const src = unique[cursor++];
        if (preloadCacheRef.current.has(src)) continue;
        preloadCacheRef.current.add(src);
        active += 1;
        const img = new Image();
        img.decoding = "async";
        try {
          (img as HTMLImageElement & { fetchpriority?: string }).fetchpriority =
            src === unique[0] ? "high" : "low";
        } catch { /* ignore */ }
        const done = () => { active -= 1; pump(); };
        img.onload = done;
        img.onerror = done;
        img.src = src;
      }
    };
    pump();

    return () => { cancelled = true; };
  }, [currentPage, totalDisplayPages, getActualPageIndex, customImgs, pages, isDesktop]);

  const currentPageSurahs = useMemo(() => {
    const seen = new Set<number>();
    const out: SurahAudio[] = [];
    visiblePages.flatMap(p => p.surahs).forEach(s => {
      if (!seen.has(s.number)) {
        seen.add(s.number);
        out.push(s);
      }
    });
    return out;
  }, [visiblePages]);
  
  const selectedSurah = currentPageSurahs[selectedSurahIdx] || currentPageSurahs[0];
  const ayahCount = selectedSurah ? getActualAyahCount(selectedSurah.number, selectedSurah.ayahCount) : 0;

  // ── التشغيل التلقائي الذكي: يستأنف المدى المحفوظ (من آية ← إلى آية) فور فتح المصحف ──
  const autoStartDoneRef = useRef(false);
  const autoStartTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (autoStartDoneRef.current) return;
    if (pages.length === 0) return;
    const saved = getReaderPrefs();
    if (!saved.autoPlay) return;
    const rng = saved.range;
    if (!rng) return;

    const pageIdx = pages.findIndex((p) => p.surahs.some((s) => s.number === rng.surah));
    if (pageIdx === -1) {
      autoStartDoneRef.current = true;
      return;
    }
    const surah = pages[pageIdx].surahs.find((s) => s.number === rng.surah);
    if (!surah) {
      autoStartDoneRef.current = true;
      return;
    }

    const speaker: Speaker = playModeRef.current === "kids" ? "kids" : "teacher";
    autoStartDoneRef.current = true;
    playRangeRef.current = rng;
    setPlayRange(rng);

    // السورة في صفحة أخرى → نقلب إليها أولا ثم نشغّل بعد استقرار الصفحة
    if (pageIdx !== actualPage) {
      goToPage(pageIdx);
    } else {
      const sIdx = currentPageSurahs.findIndex((s) => s.number === rng.surah);
      if (sIdx !== -1) setSelectedSurahIdx(sIdx);
    }

    // مهلة واحدة لا تُلغى بإعادة التصيير: التنقّل بين الصفحات يعيد تشغيل الأثر
    // فيجب أن يبقى مؤقّت البدء حيّاً حتى ينفّذ
    if (autoStartTimerRef.current) window.clearTimeout(autoStartTimerRef.current);
    autoStartTimerRef.current = window.setTimeout(() => {
      autoStartTimerRef.current = null;
      if (!audioRef.current) return;
      if (!audioRef.current.paused) return; // المستخدم بدأ يدوياً بالفعل
      playAyah(surah, rng.from, speaker);
    }, 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, actualPage]);

  // تنظيف مؤقّت البدء عند مغادرة الصفحة
  useEffect(() => () => {
    if (autoStartTimerRef.current) window.clearTimeout(autoStartTimerRef.current);
  }, []);

  const playNextAyah = useCallback(() => {
    const s = activeSurah || selectedSurah || currentPageSurahs[0];
    if (!s) return;
    const allVisibleBoxes = visiblePages.flatMap(p => getPageAyahBoxes(p.src));
    const surahBoxes = allVisibleBoxes.filter(b => b.surah === s.number).sort((a, b) => a.ayah - b.ayah);
    const total = surahBoxes.length > 0 ? Math.max(...surahBoxes.map(b => b.ayah)) : (s.ayahCount || 7);
    const cur = currentAyahRef.current >= 0 ? currentAyahRef.current : (selectedAyah >= 0 ? selectedAyah : 1);
    const nextSp: Speaker = playModeRef.current === "kids" ? "kids" : "teacher";
    if (cur < total) {
      currentRepeatRef.current = 0;
      playAyah(s, cur + 1, nextSp);
    } else {
      advanceSurah(nextSp);
    }
  }, [activeSurah, selectedSurah, currentPageSurahs, visiblePages, selectedAyah, playAyah, advanceSurah]);

  const playPrevAyah = useCallback(() => {
    const s = activeSurah || selectedSurah || currentPageSurahs[0];
    if (!s) return;
    const allVisibleBoxes = visiblePages.flatMap(p => getPageAyahBoxes(p.src));
    const surahBoxes = allVisibleBoxes.filter(b => b.surah === s.number).sort((a, b) => a.ayah - b.ayah);
    const minAyah = surahBoxes[0]?.ayah ?? 1;
    const cur = currentAyahRef.current >= 0 ? currentAyahRef.current : (selectedAyah >= 0 ? selectedAyah : 1);
    const prevSp: Speaker = playModeRef.current === "kids" ? "kids" : "teacher";
    if (cur > minAyah) {
      currentRepeatRef.current = 0;
      playAyah(s, cur - 1, prevSp);
    }
  }, [activeSurah, selectedSurah, currentPageSurahs, visiblePages, selectedAyah, playAyah]);

  const handleSwitchSpeaker = useCallback((targetMode: PlayMode) => {
    if (isSimultaneousPlaying) { stopSimultaneous(); }
    const s = activeSurah || selectedSurah || currentPageSurahs[0];

    // فحص استباقي لمنع تشغيل تلاوة الأطفال وحدهم لسور لا تملك تسجيلاً لهم
    if (targetMode === "kids" && s && !hasKidsRecitation(s.number)) {
      toast({
        title: "تلاوة وترديد الأطفال",
        description: `تلاوة وترديد الأطفال متاحة في سور جزء عم والفاتحة، تم اعتماد صوت المعلم لسورة ${s.name}.`,
      });
      setPlayMode("teacher");
      playModeRef.current = "teacher";
      setActiveSpeaker("teacher");
      currentSpeakerRef.current = "teacher";
      return;
    }

    setPlayMode(targetMode);
    playModeRef.current = targetMode;
    const initialSp: Speaker = targetMode === "kids" ? "kids" : "teacher";
    setActiveSpeaker(initialSp);
    currentSpeakerRef.current = initialSp;
    saveShadingToServer({ speaker: initialSp }).catch(() => {});

    toast({
      title: targetMode === "teacher" ? "المعلم وحده" : targetMode === "kids" ? "الطفل وحده" : "المعلم والطفل معاً",
      description: targetMode === "teacher"
        ? "تشغيل صوت المعلم فقط حسب التقسيم"
        : targetMode === "kids"
          ? "تشغيل صوت الطفل فقط حسب التقسيم"
          : "تشغيل المعلم ثم الطفل بالتناوب حسب التقسيم المحفوظ",
    });

    if (!s) return;

    const allVisibleBoxes = visiblePages.flatMap(p => getPageAyahBoxes(p.src));
    const surahBoxes = allVisibleBoxes.filter(b => b.surah === s.number).sort((a, b) => a.ayah - b.ayah);
    const firstBoxAyah = surahBoxes[0]?.ayah ?? 1;
    const curAyah = currentAyahRef.current >= 0 ? currentAyahRef.current : (selectedAyah >= 0 ? selectedAyah : firstBoxAyah);
    currentRepeatRef.current = 0;
    playAyah(s, curAyah, initialSp, currentBoxIndexRef.current >= 0 ? currentBoxIndexRef.current : undefined);
  }, [activeSurah, selectedSurah, currentPageSurahs, visiblePages, selectedAyah, playAyah, setPlayMode, isSimultaneousPlaying, stopSimultaneous, hasKidsRecitation]);

  const togglePlayPause = () => {
    const a = audioRef.current;
    if (!a) return;
    const targetSurah = activeSurah || selectedSurah || currentPageSurahs[0];
    if (!targetSurah) return;

    if (isPlaying) {
      a.pause();
      setIsPlaying(false);
    } else {
      let sp: Speaker = playModeRef.current === "kids" ? "kids" : "teacher";
      if (sp === "kids" && !hasKidsRecitation(targetSurah.number)) {
        sp = "teacher";
        setPlayMode("teacher");
        playModeRef.current = "teacher";
      }
      const rng = playRangeRef.current;
      const rangeApplies = rng && rng.surah === targetSurah.number;
      // الشريط العائم: زر التشغيل يبدأ دائماً من أول الآيات في المدى المحدد
      if (currentAyahRef.current === -1 || !activeSurah) {
        const pageBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
        const surahBoxes = pageBoxes.filter(b => b.surah === targetSurah.number).sort((a,b) => a.ayah - b.ayah);
        const targetAyah = rangeApplies
          ? rng!.from
          : (selectedAyah >= 0 ? selectedAyah : (surahBoxes[0]?.ayah ?? 1));
        currentRepeatRef.current = 0;
        playAyah(targetSurah, targetAyah, sp);
      } else if (rangeApplies && (currentAyahRef.current < rng!.from || currentAyahRef.current > rng!.to)) {
        currentRepeatRef.current = 0;
        playAyah(targetSurah, rng!.from, sp);
      } else {
        a.play().then(() => setIsPlaying(true)).catch(() => { });
      }
    }
  };

  // ========== Simultaneous Play (Teacher + Kids at the same time) ==========
  const playSimultaneous = useCallback(async (surah: SurahAudio) => {
    const a1 = audioRef.current;
    const a2 = audioRef2.current;
    if (!a1 || !a2) return;
    const reqSeq = ++playRequestSeqRef.current;
    const routeEp = getAudioRouteEpoch();

    const targetSrc = await resolveAudioSrc(surah);
    if (!isMountedRef.current || reqSeq !== playRequestSeqRef.current || !isAudioRouteEpochCurrent(routeEp)) return;
    const timings = getSavedTimings()[surah.number];
    if (!timings) return;

    // Teacher plays from the start
    const teacherStart = timings.teacher?.[0] ?? 0;
    // Kids plays from kidsStart or kids[0]
    const kidsStart = timings.kidsStart ?? timings.kids?.[0] ?? 0;

    if (kidsStart === 0 && !timings.kids) return; // No kids section

    // Set up both audios
    a1.src = targetSrc;
    a2.src = targetSrc;

    setActiveSurah(surah);
    requestPlay("mushaf", a1);

    const startBoth = () => {
      if (!isMountedRef.current || reqSeq !== playRequestSeqRef.current || !isAudioRouteEpochCurrent(routeEp)) return;
      a1.currentTime = teacherStart;
      a2.currentTime = kidsStart;
      a1.play().catch(console.error);
      a2.play().catch(console.error);
      setIsPlaying(true);
      setIsSimultaneousPlaying(true);
    };

    a1.load();
    a2.load();

    // Wait for both to load
    let loaded = 0;
    const onLoad = () => {
      loaded++;
      if (loaded >= 2) startBoth();
    };
    a1.addEventListener("loadedmetadata", onLoad, { once: true });
    a2.addEventListener("loadedmetadata", onLoad, { once: true });
  }, [resolveAudioSrc, requestPlay]);

  // ========== Split View Surah Data ==========
  const allPageSurahs = useMemo(() => {
    const seen = new Set<number>();
    const out: { number: number; name: string; audioSrc: string }[] = [];
    pages.forEach(p => p.surahs.forEach(s => {
      if (!seen.has(s.number)) {
        seen.add(s.number);
        out.push({
          number: s.number,
          name: s.name,
          audioSrc: s.src,
        });
      }
    }));
    return out;
  }, [pages]);

  const handleSplitViewSelect = useCallback((surah: { number: number; name: string; audioSrc: string }) => {
    // Find which page this surah belongs to
    const pageIdx = pages.findIndex(p => p.surahs.some(s => s.number === surah.number));
    if (pageIdx !== -1) {
      // Navigate to that page
      if (isShuffled) {
        const displayIdx = shuffledPageOrder.indexOf(pageIdx);
        if (displayIdx !== -1) setCurrentPage(displayIdx);
      } else {
        setCurrentPage(pageIdx);
      }
      // Find the surah on that page and play it
      const pageSurahs = pages[pageIdx].surahs;
      const surahIdx = pageSurahs.findIndex(s => s.number === surah.number);
      if (surahIdx !== -1) {
        setTimeout(() => {
          setSelectedSurahIdx(surahIdx);
          const pageBoxes = getPageAyahBoxes(pages[pageIdx].src);
          const surahBoxes = pageBoxes.filter(b => b.surah === surah.number).sort((a, b) => a.ayah - b.ayah);
          const firstAyah = surahBoxes[0]?.ayah ?? 1;
          setSelectedAyah(firstAyah);
          playAyah(pageSurahs[surahIdx], firstAyah, playMode === "kids" ? "kids" : "teacher");
        }, 100);
      }
    }
  }, [isShuffled, shuffledPageOrder, playAyah, playMode]);

  // لوحة إجراءات الآية تُبنى مرة واحدة وتُعرض بطريقتين:
  // بطاقة عائمة فوق الآية على الحاسوب، ودرج سفلي ثابت على الهاتف.
  const ayahPanel = ayahActionBox ? (
    <AyahActionsPanel
      title={`${ayahActionBox.surah.name} : الآية ${ayahActionBox.ayah}`}
      playing={isPlaying && (activeAyahNum === ayahActionBox.ayah || currentAyahRef.current === ayahActionBox.ayah)}
      onClose={() => setAyahActionBox(null)}
      onStop={() => {
        audioRef.current?.pause();
        setIsPlaying(false);
        toast({ title: "إيقاف التلاوة", description: `تم إيقاف تلاوة الآية ${ayahActionBox.ayah}` });
      }}
      onPlay={() => {
        currentRepeatRef.current = 0;
        if (isSimultaneousPlaying) stopSimultaneous();
        playAyah(ayahActionBox.surah, ayahActionBox.ayah, playModeRef.current === "kids" ? "kids" : "teacher", ayahActionBox.globalIdx);
        setAyahActionBox(null);
        setDockCollapsed(true);
      }}
      onRange={() => {
        audioRef.current?.pause();
        setIsPlaying(false);
        const sIdx = currentPageSurahs.findIndex(s => s.number === ayahActionBox.surah.number);
        if (sIdx !== -1) setSelectedSurahIdx(sIdx);
        setSelectedAyah(ayahActionBox.ayah);
        setActiveSurah(ayahActionBox.surah);
        setRangePlayerOpen(true);
        setAyahActionBox(null);
      }}
      onSetStart={() => {
        const surahTotal = ayahActionBox.surah.ayahCount || 7;
        const currentTo = playRange?.surah === ayahActionBox.surah.number
          ? Math.max(ayahActionBox.ayah, playRange.to)
          : Math.min(surahTotal, ayahActionBox.ayah + 3);
        const newRng = { surah: ayahActionBox.surah.number, from: ayahActionBox.ayah, to: currentTo };
        setPlayRange(newRng);
        playRangeRef.current = newRng;
        saveReaderPrefs({ range: newRng });
        toast({ title: "تم تعيين بداية المدى", description: `المدى: من آية ${ayahActionBox.ayah} إلى ${currentTo}` });
        setAyahActionBox(null);
      }}
      onSetEnd={() => {
        const currentFrom = playRange?.surah === ayahActionBox.surah.number
          ? Math.min(ayahActionBox.ayah, playRange.from)
          : 1;
        const newRng = { surah: ayahActionBox.surah.number, from: currentFrom, to: ayahActionBox.ayah };
        setPlayRange(newRng);
        playRangeRef.current = newRng;
        saveReaderPrefs({ range: newRng });
        toast({ title: "تم تعيين نهاية المدى", description: `المدى: من آية ${currentFrom} إلى ${ayahActionBox.ayah}` });
        setAyahActionBox(null);
      }}
    />
  ) : null;

  return (
    <div className="fixed inset-y-0 left-0 right-0 z-50 flex h-[100dvh] w-full flex-col bg-gradient-to-b from-[#ede1c3] via-[#faf4e4] to-[#ede1c3] dark:from-stone-950 dark:via-stone-900 dark:to-stone-950 overflow-hidden select-none">
      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          stopSimultaneous();
          if (segmentEndGuardRef.current) {
            segmentEndGuardRef.current = false;
            return;
          }
          if (continuousPlayRef.current && autoAdvanceSurahRef.current) {
            advanceSurah(playModeRef.current === "kids" ? "kids" : "teacher");
          } else {
            setIsPlaying(false);
            if (activeSurah) {
              setActiveAyahNum(-1);
              setActiveSurahNum(-1);
              clearAllHighlights();
              toast({
                title: `انتهت تلاوة سورة ${activeSurah.name}`,
                description: "يمكنك إعادة التشغيل أو اختيار سورة أخرى.",
              });
            }
          }
        }}
        onSeeked={() => {
          isSeekingRef.current = false;
        }}
        onError={() => {
          const audio = audioRef.current;
          const s = activeSurah || selectedSurah;
          if (!s || !audio) return;
          const failedUrl = audio.currentSrc || audio.src;
          if (failedUrl.includes("huggingface.co")) reportHuggingFaceFailure();

          const applyFallbackCandidates = () => {
            const el = audioRef.current;
            if (!el) return;
            const tried = new Set((el.dataset.failedChain || "").split("|").filter(Boolean));
            tried.add(failedUrl);
            el.dataset.failedChain = Array.from(tried).join("|");
            const candidates = [
              getSurahAudioUrl(s.number),
              getFallbackAudioUrl(s.number),
              getArchiveGatewayAudioUrl(s.number),
            ];
            const next = candidates.find((u) => u && !tried.has(u));
            if (!next) {
              setIsPlaying(false);
              toast({
                title: "تعذّر تشغيل صوت السورة",
                description: `تأكد من توفر ملف الصوت لسورة ${s.name} أو تحميلها أوفلاين.`,
                variant: "destructive",
              });
              return;
            }
            el.src = next;
            el.load();
            if (pendingPlaybackRef.current) {
              el.addEventListener("loadedmetadata", () => pendingPlaybackRef.current?.(), { once: true });
            } else {
              el.play().catch(() => setIsPlaying(false));
            }
          };

          // Tauri: محاولة بديلة واحدة عبر Blob للملف المحلي (أعلام dataset تمنع الحلقة)
          if (isTauri() && !audio.dataset.tauriBlobTried) {
            audio.dataset.tauriBlobTried = "1";
            void getTauriOfflineObjectUrl(s.number)
              .then((blobUrl) => {
                const el = audioRef.current;
                if (!el) return;
                if (blobUrl && blobUrl !== (el.currentSrc || el.src)) {
                  el.src = blobUrl;
                  el.load();
                  if (pendingPlaybackRef.current) {
                    el.addEventListener("loadedmetadata", () => pendingPlaybackRef.current?.(), { once: true });
                  } else {
                    el.play().catch(() => setIsPlaying(false));
                  }
                  return;
                }
                applyFallbackCandidates();
              })
              .catch(() => applyFallbackCandidates());
            return;
          }
          applyFallbackCandidates();
        }}
      />
      {/* Second audio for simultaneous teacher+kids playback */}
      <audio 
        ref={audioRef2} 
        preload="auto"
        onPlay={() => setIsSimultaneousPlaying(true)}
        onPause={() => setIsSimultaneousPlaying(false)}
      />

      {/* ── الشريط العلوي المدمج للمصحف: اسم السورة، التنقل، وملء الشاشة ── */}
      {!immersive && (
        <header
          dir="rtl"
          className="shrink-0 z-30 px-1.5 sm:px-4 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pb-1.5 flex items-center justify-between gap-1 sm:gap-3 bg-[#faf4e4] dark:bg-stone-950 border-b border-amber-900/10 dark:border-white/10"
        >
          {/* يمين: رجوع + اسم السورة */}
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => safeNavigate("/audio")}
              title="رجوع إلى قائمة السور"
              aria-label="رجوع"
              className="h-7 w-7 sm:h-8 sm:w-auto sm:px-2.5 rounded-full bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-center sm:justify-start gap-1 text-xs font-bold shadow-xs cursor-pointer shrink-0 transition-all"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">رجوع</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNavTab("surahs");
                setSurahListOpen(true);
              }}
              className="group h-7 px-2 sm:h-8 sm:px-3 rounded-full bg-white dark:bg-stone-900 border border-amber-500/45 hover:border-amber-500/70 text-stone-900 dark:text-stone-100 flex items-center gap-1 shadow-[0_2px_12px_-6px_rgba(180,120,20,0.55)] hover:shadow-[0_3px_16px_-6px_rgba(180,120,20,0.75)] transition-all cursor-pointer min-w-0"
              title="تبديل السورة أو فتح العلامات والمربعات"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="font-amiri font-black text-xs sm:text-sm truncate">
                {activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "المصحف الشريف"}
              </span>
              <ChevronDown className="w-3 h-3 text-stone-400 shrink-0" />
            </button>
          </div>

          {/* وسط: تنقل سريع + مؤشر الصفحة / الصفحتين */}
          <div className="flex items-center gap-0.5 bg-white dark:bg-stone-900 border border-amber-500/30 rounded-full p-0.5 shadow-[0_4px_18px_-10px_rgba(180,120,20,0.75)] shrink-0">
            <button
              type="button"
              onClick={goPrev}
              disabled={spreadIndexFor(currentPage) <= 0}
              aria-label="الصفحة السابقة"
              title="الصفحة السابقة"
              className="flex w-6 h-6 sm:w-7 sm:h-7 rounded-full items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-amber-500/10 disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsGridOpen(true)}
              title="عرض فهرس جميع الصفحات"
              className="relative overflow-hidden h-7 px-2 sm:px-3.5 rounded-full bg-gradient-to-b from-amber-400/20 to-amber-600/10 border border-amber-500/25 text-[11px] sm:text-xs font-black text-stone-800 dark:text-amber-100 hover:from-amber-400/30 hover:to-amber-600/25 flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="tabular-nums">
                {(() => {
                  const spread = isDesktop ? (spreads[spreadIndexFor(currentPage)] ?? [currentPage]) : [currentPage];
                  const nums = spread
                    .map((idx) => {
                      const p = pages[getActualPageIndex(idx)];
                      return p?.pageNumber || pageNumForKey(p?.src || "") || idx + 1;
                    })
                    .filter((n) => Number.isFinite(n) && n !== Number.MAX_SAFE_INTEGER);
                  if (nums.length === 2) return `ص ${nums[0]}–${nums[1]}`;
                  return `ص ${nums[0] ?? currentPage + 1}`;
                })()}
              </span>
              {/* مؤشر تقدّم رفيع داخل حبة الصفحة: موضعك من المصحف بلمحة */}
              <span aria-hidden className="pointer-events-none absolute inset-x-1.5 bottom-[3px] h-[2px] rounded-full bg-amber-900/15 dark:bg-amber-200/15">
                <span
                  className="block h-full rounded-full bg-gradient-to-l from-amber-500 to-amber-300 transition-[width] duration-300"
                  style={{ width: `${Math.round(((spreadIndexFor(currentPage) + 1) / Math.max(1, spreads.length)) * 100)}%` }}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={goNext}
              disabled={spreadIndexFor(currentPage) >= spreads.length - 1}
              aria-label="الصفحة التالية"
              title="الصفحة التالية"
              className="flex w-6 h-6 sm:w-7 sm:h-7 rounded-full items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-amber-500/10 disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* يسار: المظهر + ركن الأطفال + ملء الشاشة */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 rounded-full bg-white dark:bg-stone-900 border border-stone-200/60 dark:border-stone-800/80 p-0.5 sm:p-1 shadow-xs">
            <button
              type="button"
              onClick={() => {
                const next = toggleTheme();
                setIsDarkMode(next === "dark");
              }}
              title={isDarkMode ? "الوضع النهاري" : "الوضع الليلي"}
              aria-label={isDarkMode ? "الوضع النهاري" : "الوضع الليلي"}
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center border transition-all cursor-pointer ${
                isDarkMode
                  ? "bg-amber-400 text-stone-950 border-amber-500 shadow-xs"
                  : "bg-white/90 text-indigo-700 border-stone-200/80 hover:bg-stone-100"
              }`}
            >
              {isDarkMode ? <Sun className="w-3.5 h-3.5 fill-stone-950" /> : <Moon className="w-3.5 h-3.5 fill-indigo-700" />}
            </button>

            {kidsMode && !isPureMode() ? (
              <button
                type="button"
                onClick={() => {
                  if (isGamesLocked()) {
                    toast({
                      title: "الألعاب مقفلة",
                      description: "أكمل ورد تلاوتك ودراستك أولاً لتفتح الألعاب يا بطل!",
                      variant: "destructive",
                    });
                    return;
                  }
                  safeNavigate("/games");
                }}
                title="ألعاب الأبطال"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 cursor-pointer"
              >
                <Baby className="w-3.5 h-3.5" />
              </button>
            ) : !kidsMode ? (
              <button
                type="button"
                onClick={openSettings}
                title="الإعدادات"
                aria-label="الإعدادات"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                setNavTab("search");
                setSurahListOpen(true);
              }}
              title="بحث الكلمات في القرآن"
              aria-label="بحث الكلمات"
                              className="hidden sm:flex w-7 h-7 sm:w-8 sm:h-8 rounded-xl items-center justify-center bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setReaderGuideOpen(true)}
              title="دليل استخدام المصحف للمستخدم الجديد"
              aria-label="دليل الاستخدام"
                              className="hidden sm:flex w-7 h-7 sm:w-8 sm:h-8 rounded-xl items-center justify-center bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setImmersive(true)}
              title="ملء الشاشة لعرض أكبر"
              aria-label="ملء الشاشة"
              className="w-8 h-8 rounded-xl flex items-center justify-center bg-white/90 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>
      )}

      {/* ── دليل سريع للمستخدم الجديد (يظهر في الزيارة الأولى أو عند الضغط على زر المساعدة) ── */}
      {readerGuideOpen && !immersive && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 animate-fade-in"
          onClick={dismissReaderGuide}
          dir="rtl"
        >
          <div
            className="w-full max-w-md rounded-3xl border-2 border-amber-500/40 bg-white/95 dark:bg-stone-900/95 text-foreground p-5 shadow-2xl space-y-3.5 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <BookOpen className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-black text-base text-foreground">مرحباً بك في المصحف المعلم</h3>
                  <p className="text-[11px] text-muted-foreground font-bold">شرح سريع لطريقة التشغيل والتلاوة</p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissReaderGuide}
                aria-label="إغلاق الدليل"
                className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs leading-relaxed font-bold">
              <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5">
                <Play className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 fill-current" />
                <div>
                  <p className="text-foreground font-black">1. تشغيل السورة أو أي آية</p>
                  <p className="text-muted-foreground">اضغط زر التشغيل بالأسفل لسماع السورة الحالية من بدايتها، أو اضغط على أي آية في الصفحة لتشغيلها منفردة.</p>
                </div>
              </div>

              <div className="p-2.5 rounded-2xl bg-sky-500/10 border border-sky-500/25 flex items-start gap-2.5">
                <Users className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-foreground font-black">2. اختيار الصوت المناسب</p>
                  <p className="text-muted-foreground">اختر «المعلم» لصوت الشيخ وحده، أو «معاً» للتلقين (المعلم ثم الطفل)، أو «الطفل» لتلاوة الطفل.</p>
                </div>
              </div>

              <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5">
                <Repeat className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-foreground font-black">3. التوقف بنهاية السورة والتكرار</p>
                  <p className="text-muted-foreground">افتراضياً تُقرأ السورة مرة واحدة وتتوقف عند نهايتها؛ ويمكنك التحكم في التكرار أو متابعة السور من أزرار الأسفل.</p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={dismissReaderGuide}
              className="w-full py-2.5 rounded-2xl bg-gradient-to-l from-amber-500 to-amber-600 text-stone-950 font-black text-sm shadow-md active:scale-95 transition-transform cursor-pointer"
            >
              فهمت، لنبدأ التلاوة
            </button>
          </div>
        </div>
      )}

      {/* Main content area: mushaf + optional split panel
          flex-1 + min-h-0 = يأخذ كل المساحة المتبقية بعد الشريط العلوي والمشغل السفلي،
          فلا تتداخل أزرار التحكم مع صفحة المصحف إطلاقاً. */}
      <div className="relative flex min-h-0 w-full flex-1" dir="rtl">
        {/* Mushaf pages area */}
        <div
         className={`relative flex h-full transition-all duration-300 ${isSplitView ? 'w-[60%]' : 'w-full'}`}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={() => {
            if (immersive) setHudOpen((v) => !v);
            if (ayahActionBox) setAyahActionBox(null);
          }}
        >
          {/* أزرار التنقل الجميلة على جانبي المصحف (يمين = السابقة، يسار = التالية) */}
          {!immersive && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); goPrev(); }}
                disabled={spreadIndexFor(currentPage) <= 0}
                aria-label="الصفحة السابقة"
                title="الصفحة السابقة (سهم يمين)"
                className="hidden sm:flex absolute right-2 lg:right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-14 rounded-2xl bg-white/85 dark:bg-stone-900/85 hover:bg-amber-50 dark:hover:bg-stone-800 border border-stone-300/70 dark:border-stone-700/80 hover:border-amber-500/60 text-stone-700 dark:text-stone-200 shadow-lg backdrop-blur-md items-center justify-center transition-all hover:scale-105 active:scale-95 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); goNext(); }}
                disabled={spreadIndexFor(currentPage) >= spreads.length - 1}
                aria-label="الصفحة التالية"
                title="الصفحة التالية (سهم يسار)"
                className="hidden sm:flex absolute left-2 lg:left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-14 rounded-2xl bg-white/85 dark:bg-stone-900/85 hover:bg-amber-50 dark:hover:bg-stone-800 border border-stone-300/70 dark:border-stone-700/80 hover:border-amber-500/60 text-stone-700 dark:text-stone-200 shadow-lg backdrop-blur-md items-center justify-center transition-all hover:scale-105 active:scale-95 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </>
          )}

          {/* Single or Double Page wrapper — zero wasted padding on phone so the page renders full-size */}
          <div ref={stageRef} className="flex h-full w-full items-center justify-center px-0 py-0">
            {/* ظرف المجموعة: يُحرَّك كلياً عند قلب الصفحة (صفحة على الهاتف أو صفحتان ككتاب مفتوح على الحاسوب) */}
            <div
              key={turnKey}
              style={{ gap: `${pageGap}px` }}
             className={`mushaf-page-turn relative flex h-full items-center justify-center ${turning ? (turnDir === 1 ? 'mushaf-page-turn--next' : 'mushaf-page-turn--prev') : ''} ${isDesktop ? 'rounded-none shadow-2xl ring-1 ring-amber-900/15 dark:ring-white/10 bg-[#faf5e8] dark:bg-stone-950 p-0' : 'w-full'}`}
            >
              {/* لمعة ورقية خفيفة تُظهر حركة القلب كمجموعة واحدة — تظهر أثناء القلب فقط */}
              {turning && (
                <div
                  aria-hidden="true"
                 className="mushaf-turn-glow absolute inset-0 z-20 bg-gradient-to-l from-transparent via-accent/40 to-transparent"
                />
              )}
              {visiblePages.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-2xl font-bold text-gray-500 z-50 rounded-lg">
                  لا يوجد صفحة
                </div>
              )}
          {visiblePages.map((page, idx) => (
            <div key={page.src} className={`relative flex h-full min-w-0 items-center justify-center ${ayahActionBox?.pageSrc === page.src ? 'z-40' : ''} ${isDesktop ? 'bg-transparent' : 'w-full bg-transparent'}`}>
              <div
               className={`relative ${isDesktop ? 'shadow-none' : 'shadow-md'}`}
                style={
                  frameFor(page.src).width > 0
                    ? { width: `${frameFor(page.src).width}px`, height: `${frameFor(page.src).height}px` }
                    : { aspectRatio: `${frameFor(page.src).dims.width}/${frameFor(page.src).dims.height}`, width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%' }
                }
              >
                {imgSrcFor(page.src) && (<img src={imgSrcFor(page.src)} alt={page.name}
                  data-page-src={page.src}
                  // نخفض أولوية بقية الصور فقط، مع تمرير الخاصية بحروف صغيرة لمنع تحذير React
                  {...(idx === 0 ? { fetchpriority: "high" } : {})}
                                   loading={idx === 0 ? "eager" : "lazy"}
                  className={`mushaf-page-img absolute inset-0 w-full h-full object-fill select-none transition-opacity duration-200 ${loadedImgs.has(page.src) ? "opacity-100" : "opacity-0"}`}
                  draggable={false} decoding="async" referrerPolicy="no-referrer"
                  onLoad={(e) => {
                    const el = e.currentTarget;
                    rememberImgDims(page.src, el);
                    if (typeof el.decode === "function") {
                      el.decode().catch(() => {}).finally(() => markLoaded(page.src));
                    } else {
                      markLoaded(page.src);
                    }
                  }}
                  onError={(e) => {
                    // فشل رابط السيرفر → جرّب النسخة المحلية مرة واحدة قبل الاستسلام
                    const fb = imgFallbackFor(page.src);
                    const el = e.currentTarget;
                    if (fb && !el.dataset.fallbackTried) {
                      el.dataset.fallbackTried = "1";
                      el.src = fb;
                      return;
                    }
                    markLoaded(page.src);
                  }} />)}
                {!imgSrcFor(page.src) && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted/20 px-4 text-center text-[11px] font-bold text-muted-foreground">
                    <ImageOff className="h-6 w-6" />
                    صورة هذه الصفحة غير متوفرة على هذا الجهاز
                  </div>
                )}
                {/* بلا شاشة تحميل: تُكشف الصفحة عند جاهزيتها وفك ترميزها فقط.
                    طبقة التظليل موحّدة على نظام الإحداثيات المعياري (PAGE_IMAGE_SIZE) داخل غلاف الصورة تماماً. */}
                {(!hideShading && (loadedImgs.has(page.src) || activeAyahNum > 0)) && (
                <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={`0 0 ${PAGE_IMAGE_SIZE.width} ${PAGE_IMAGE_SIZE.height}`} preserveAspectRatio="none">
                  <defs>
                    <filter id="ayah-glow-filter" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="4" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  {(boxesByPageSrc.get(page.src) ?? []).map((box, i) => {
                    const globalBoxIdx = (pageBoxStart.get(page.src) ?? 0) + i;
                    const hasSpecificBox = activeBoxIndex >= 0;
                    const isBoxMatch = hasSpecificBox && activeBoxIndex === globalBoxIdx;
                    const isAyahMatch = activeSurahNum === box.surah && activeAyahNum === box.ayah;

                    // تزامن الشرائط المزدوجة: كل صندوق يحمل رقم الآية النشط يُظلَّل معاً
                    // (آية موزّعة على أكثر من سطر أو شريطين) فقط على الصفحة التي تحتويها فعلاً.
                    const isAct = isAyahMatch || isBoxMatch;

                    // التظليل اليدوي بالاختيار لا يظهر أبداً أثناء تشغيل الصوت (يمنع أي تداخل بين سورتين أو تظليلتين كلياً)
                    const isActionTarget =
                      ayahActionBox?.pageSrc === page.src &&
                      ayahActionBox?.surah.number === box.surah &&
                      ayahActionBox?.ayah === box.ayah;
                    const isSelected =
                      (!isPlaying &&
                        activeAyahNum <= 0 &&
                        selectedSurah?.number === box.surah &&
                        selectedAyah === box.ayah &&
                        (!selectedPageSrc || selectedPageSrc === page.src)) ||
                      isActionTarget;
                    if (!isAct && !isSelected) return null;
                    const currentColor = activeSpeaker === "kids"
                      ? (shadingSettings.kidsColor || "#0ea5e9")
                      : (shadingSettings.teacherColor || "#f59e0b");
                    const actStyle = getAyahShadingStyle(currentColor, shadingOpacity);
                    const selectedFill = isActionTarget ? hexToRgba("#f59e0b", 0.35) : hexToRgba(currentColor, 0.22);
                    const selectedStroke = isActionTarget ? "#f59e0b" : hexToRgba(currentColor, 0.65);
                    return (
                      <g key={`ayah-rect-${box.surah}-${box.ayah}-${globalBoxIdx >= 0 ? globalBoxIdx : i}`}>
                        <rect
                          className={`ayah-highlight-smooth ${isAct ? "ayah-current" : ""} ${isSelected ? "ayah-selected" : ""} ${isActionTarget ? "animate-pulse" : ""}`}
                          x={box.x} y={box.y} width={box.width} height={box.height} rx="22" ry="18"
                          fill={isAct ? actStyle.fill : selectedFill}
                          stroke={isAct ? actStyle.stroke : selectedStroke}
                          strokeWidth={isAct ? 4.2 : isActionTarget ? 3.5 : 2.5}
                          opacity={isAct ? Math.min(1, shadingOpacity + 0.22) : shadingOpacity}
                          filter={isAct ? "url(#ayah-glow-filter)" : "none"}
                          style={{
                            "--ayah-glow": actStyle.glow,
                          } as React.CSSProperties}
                        />
                        {isAct && (
                          <circle
                            cx={Math.min(PAGE_IMAGE_SIZE.width - 14, box.x + box.width + 6)}
                            cy={box.y + box.height / 2}
                            r={9}
                            fill={actStyle.stroke}
                            stroke="#ffffff"
                            strokeWidth={2.5}
                            className="animate-pulse"
                          />
                        )}
                      </g>
                    );
                  })}
                  {/* علامة الآيات المرتبطة بمقاطع من استوديو المزامنة (معلم ← طفل) */}
                  {(boxesByPageSrc.get(page.src) ?? []).map((box, i) => {
                    const count = box.parts?.length ?? 0;
                    if (count === 0) return null;
                    const cx = Math.min(PAGE_IMAGE_SIZE.width - 16, box.x + box.width - 16);
                    const cy = Math.max(box.y + 16, 16);
                    return (
                      <g key={`parts-badge-${box.surah}-${box.ayah}-${i}`} className="parts-badge pointer-events-none">
                        <circle cx={cx} cy={cy} r={14} fill="#f59e0b" opacity={0.95} />
                        <text
                          x={cx}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={17}
                          fontWeight={700}
                          fill="#1c1917"
                        >
                          {count.toLocaleString("ar-EG")}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                )}

                <div className="absolute inset-0">
                  {(boxesByPageSrc.get(page.src) ?? []).map((box, i) => {
                    const surah = page.surahs.find((s) => s.number === box.surah);
                    if (!surah) return null;
                    const pct = boxToPercentRect(box);
                    return (
                      <button
                        key={`${box.surah}-${box.ayah}-tap-${i}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const sIdx = currentPageSurahs.findIndex(s => s.number === surah.number);
                          if (sIdx !== -1) setSelectedSurahIdx(sIdx);
                          setSelectedPageSrc(page.src);
                          setSelectedAyah(box.ayah);
                          const globalIdx = (pageBoxStart.get(page.src) ?? 0) + i;
                          setAyahActionBox({
                            surah,
                            ayah: box.ayah,
                            box,
                            globalIdx: globalIdx >= 0 ? globalIdx : undefined,
                            pageSrc: page.src,
                          });
                        }}
                       className="absolute rounded-md outline-none transition-colors hover:bg-amber-500/15 active:bg-amber-500/25 cursor-pointer"
                        style={{
                          left: `${pct.leftPct}%`, top: `${pct.topPct}%`,
                          width: `${pct.widthPct}%`, height: `${pct.heightPct}%`,
                        }}
                        aria-label={`${surah.name} - آية ${box.ayah}`}
                      />
                    );
                  })}
                </div>

                {/* إجراءات الآية على الحاسوب: بطاقة عائمة قرب الآية */}
                {isDesktop && ayahActionBox?.pageSrc === page.src && (
                  <div
                    className="absolute z-50 pointer-events-auto transition-all duration-200 animate-scale-in"
                    style={{
                      left: `clamp(150px, ${((ayahActionBox.box.x + ayahActionBox.box.width / 2) / PAGE_IMAGE_SIZE.width) * 100}%, calc(100% - 150px))`,
                      top: `${(ayahActionBox.box.y / PAGE_IMAGE_SIZE.height) > 0.32
                        ? ((ayahActionBox.box.y / PAGE_IMAGE_SIZE.height) * 100) - 1.5
                        : (((ayahActionBox.box.y + ayahActionBox.box.height) / PAGE_IMAGE_SIZE.height) * 100) + 1.5}%`,
                      transform: (ayahActionBox.box.y / PAGE_IMAGE_SIZE.height) > 0.32
                        ? "translate(-50%, -100%)"
                        : "translate(-50%, 0)",
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="w-[280px] max-w-[calc(100vw-24px)]">{ayahPanel}</div>
                  </div>
                )}
              </div>
            </div>
          ))}
            </div>
          </div>
        </div>

        {/* إجراءات الآية على الهاتف: درج سفلي ثابت لا يُقصّ على الشاشات الضيّقة */}
        {!isDesktop && ayahActionBox && typeof document !== "undefined" && createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-10 backdrop-blur-sm"
            dir="rtl"
            onClick={() => setAyahActionBox(null)}
          >
            <div
              className="w-full max-w-sm animate-fade-in"
              onClick={(e) => e.stopPropagation()}
            >
              {ayahPanel}
            </div>
          </div>,
          document.body,
        )}

        {/* Split View Panel */}
        {isSplitView && (
          <div className="w-[40%] h-full border-r border-white/10 animate-fade-in">
            <SplitViewPanel
              surahs={allPageSurahs}
              currentPlaying={activeSurah?.number ?? null}
              isPlaying={isPlaying}
              onSelect={handleSplitViewSelect}
              onClose={() => setIsSplitView(false)}
            />
          </div>
        )}
      </div>

      {/* ── المشغّل السفلي المدمج (مضغوط على الهاتف ليترك مساحة كبرى لصفحة المصحف) ── */}
      {!immersive && (
        <div
          className="shrink-0 z-40 px-1.5 sm:px-4 pt-0.5 pb-[calc(0.35rem+env(safe-area-inset-bottom,0px))]"
          dir="rtl"
        >
          <div
            className={`mx-auto w-full max-w-3xl rounded-2xl border backdrop-blur-xl shadow-lg overflow-hidden transition-all duration-300 ${
              playMode === "kids"
                ? "border-sky-500/35 bg-white/95 dark:bg-[#0f1722]/95"
                : playMode === "both"
                  ? "border-emerald-500/35 bg-white/95 dark:bg-[#0f1a15]/95"
                  : "border-amber-500/35 bg-white/95 dark:bg-[#141712]/95"
            }`}
          >
            {/* شريط التقدّم الحي للآية الحالية */}
            <div className="h-1 w-full bg-stone-200/70 dark:bg-stone-800/80 overflow-hidden">
              <div
                ref={progressBarRef}
                className={`h-full transition-[width] duration-200 rounded-l-full ${
                  activeSpeaker === "kids"
                    ? "bg-gradient-to-l from-sky-400 via-cyan-400 to-blue-500"
                    : "bg-gradient-to-l from-amber-400 via-yellow-400 to-amber-500"
                }`}
                style={{ width: "0%" }}
              />
            </div>

            {!controlsOpen && !rangePlayerOpen && !dockCollapsed && (
              <div className="px-2 py-1.5 sm:px-3.5 sm:py-2 space-y-1.5">
                {/* الصف الرئيسي: معلومات السورة + التشغيل + الخيارات (مدمج بصفين مضغوطين على الهاتف وواحد على الحاسوب) */}
                <div className="flex items-center justify-between gap-2">
                  {/* معلومات المتحدث والسورة والآية */}
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                        activeSpeaker === "kids"
                          ? "bg-sky-500/15 border-sky-400/50 text-sky-600 dark:text-sky-300"
                          : "bg-amber-500/15 border-amber-400/50 text-amber-600 dark:text-amber-300"
                      }`}
                    >
                      {isPlaying ? (
                        <div className="flex items-center gap-[2px] h-3.5">
                          {[0, 1, 2].map((i) => (
                            <span
                              key={i}
                              className={`w-[2px] rounded-full animate-wave ${activeSpeaker === "kids" ? "bg-sky-500" : "bg-amber-500"}`}
                              style={{ animationDelay: `${i * 0.14}s` }}
                            />
                          ))}
                        </div>
                      ) : activeSpeaker === "kids" ? (
                        <Baby className="w-4 h-4" />
                      ) : (
                        <GraduationCap className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 text-right leading-tight">
                      <div className="font-amiri font-black text-xs sm:text-sm text-stone-900 dark:text-stone-100 truncate">
                        {activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "القرآن الكريم"}
                      </div>
                      <div className={`text-[10px] sm:text-[11px] font-bold truncate ${activeSpeaker === "kids" ? "text-sky-600 dark:text-sky-300" : "text-amber-700 dark:text-amber-300"}`}>
                        {currentBoxLabelRef.current || (currentAyahRef.current === 0 || selectedAyah === 0 ? "البسملة" : `الآية ${currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1)}`)}
                        {isPlaying ? ` · ${activeSpeaker === "kids" ? "الطفل" : "المعلم"}` : ""}
                      </div>
                    </div>
                  </div>

                  {/* اختيار الصوت على الحاسوب بوسط الصف */}
                  <div className="hidden md:flex items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-inner">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleSwitchSpeaker("teacher"); }}
                      className={`flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        playMode === "teacher"
                          ? "bg-amber-500 text-stone-950 shadow-sm"
                          : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                      }`}
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      <span>المعلم</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleSwitchSpeaker("both"); }}
                      title="تشغيل المعلم ثم الطفل بالتناوب حسب التقسيم المحفوظ"
                      className={`flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        playMode === "both"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>معاً</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleSwitchSpeaker("kids"); }}
                      className={`flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        playMode === "kids"
                          ? "bg-sky-500 text-white shadow-sm"
                          : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                      }`}
                    >
                      <Baby className="w-3.5 h-3.5" />
                      <span>الطفل</span>
                    </button>
                  </div>

                  {/* أزرار التشغيل الأساسية + زر خيارات الهاتف */}
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={playPrevAyah}
                      aria-label="الآية السابقة"
                      title="الآية السابقة"
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 flex items-center justify-center cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shadow-md transition-all active:scale-95 cursor-pointer ${
                        needsTap && !isPlaying ? "animate-pulse ring-4 ring-amber-400/50" : ""
                      } ${
                        activeSpeaker === "kids"
                          ? "bg-sky-500 hover:bg-sky-400 text-white"
                          : playMode === "both"
                            ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                            : "bg-amber-500 hover:bg-amber-400 text-stone-950"
                      }`}
                    >
                      {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={playNextAyah}
                      aria-label="الآية التالية"
                      title="الآية التالية"
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 flex items-center justify-center cursor-pointer"
                    >
                      <SkipBack className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setMobileToolsOpen((v) => !v)}
                      title="خيارات التكرار"
                      aria-label="خيارات"
                      className={`md:hidden w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer ${
                        mobileToolsOpen || repeatCount > 0 || playbackSpeed !== 1
                          ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300"
                          : "bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDockCollapsed(true)}
                      className="md:hidden w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
                      title="تصغير المشغل لعرض صفحة أكبر"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* على الهاتف: صف مدمج لـ المعلم / معاً / الطفل فقط دون إطالة المشغل */}
                <div className="flex md:hidden items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-inner">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleSwitchSpeaker("teacher"); }}
                    className={`flex-1 flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                      playMode === "teacher"
                        ? "bg-amber-500 text-stone-950 shadow-sm"
                        : "text-stone-600 dark:text-stone-400"
                    }`}
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span>المعلم</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleSwitchSpeaker("both"); }}
                    className={`flex-1 flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                      playMode === "both"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-stone-600 dark:text-stone-400"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>معاً</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleSwitchSpeaker("kids"); }}
                    className={`flex-1 flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                      playMode === "kids"
                        ? "bg-sky-500 text-white shadow-sm"
                        : "text-stone-600 dark:text-stone-400"
                    }`}
                  >
                    <Baby className="w-3.5 h-3.5" />
                    <span>الطفل</span>
                  </button>
                </div>

                {/* شريط الخيارات (يظهر دائماً على الحاسوب، وبنقرة واحدة على الهاتف ليحافظ على كِبر الصفحة) */}
                <div className={`${mobileToolsOpen ? "flex" : "hidden"} md:flex items-center justify-between gap-1.5 pt-1 border-t border-stone-200/70 dark:border-stone-800/80 text-[11px] font-bold flex-wrap`}>
                  <div className="flex items-center gap-1 flex-wrap">
                    <button
                      type="button"
                      onClick={cycleRepeatCount}
                      className={`h-7 px-2 rounded-lg border flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                        repeatCount > 0
                          ? "bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300"
                          : "bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                      }`}
                      title="تكرار الآية"
                    >
                      <Repeat className="w-3 h-3 shrink-0" />
                      <span>{repeatCount === 0 ? "بلا تكرار" : repeatCount === 999 ? "دائم" : `${repeatCount}×`}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !autoAdvanceSurah;
                        setAutoAdvanceSurah(next);
                        toast({
                          title: next ? "تم تفعيل المتابعة التلقائية للسور" : "تم تفعيل التوقف عند نهاية السورة",
                          description: next
                            ? "سينتقل المصحف تلقائياً للسورة التالية بعد انتهاء السورة الحالية."
                            : "ستتوقف التلاوة بهدوء فور انتهاء السورة الحالية دون تشغيل سورة أخرى.",
                        });
                      }}
                      className={`h-7 px-2 rounded-lg border flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                        autoAdvanceSurah
                          ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
                          : "bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                      }`}
                      title="هل ينتقل للسورة التالية تلقائياً أم يتوقف بعد السورة الحالية؟"
                    >
                      <SkipBack className="w-3 h-3 shrink-0" />
                      <span>{autoAdvanceSurah ? "تواصل للسور" : "توقف بنهاية السورة"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        audioRef.current?.pause();
                        setIsPlaying(false);
                        setRangePlayerOpen(true);
                      }}
                      className="h-7 px-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      title="تشغيل من آية إلى آية"
                    >
                      <Layers className="w-3 h-3 shrink-0" />
                      <span>من ← إلى</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {kidsMode ? (
                      <button
                        type="button"
                        onClick={requestExitKids}
                        title="خروج من وضع الأطفال"
                        className="h-7 px-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Lock className="w-3 h-3" />
                      </button>
                    ) : kidsCorner && !isPureMode() ? (
                      <button
                        type="button"
                        onClick={enterKids}
                        title="دخول ركن الأطفال"
                        className="h-7 px-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-300 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Baby className="w-3 h-3" />
                        <span>الأطفال</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => setDockCollapsed(true)}
                      className="hidden md:flex h-7 px-2 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 items-center gap-1 whitespace-nowrap cursor-pointer"
                      title="تصغير المشغل"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>تصغير</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── شريط مصغّر عند طي المشغل ── */}
            {!controlsOpen && !rangePlayerOpen && dockCollapsed && (
              <div className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-amiri font-bold text-stone-900 dark:text-stone-100 truncate">
                    {activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "القرآن الكريم"}
                  </span>
                  <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 truncate">
                    {playMode === "both" ? "معاً" : playMode === "kids" ? "الطفل" : "المعلم"} · {currentAyahRef.current > 0 ? `آية ${currentAyahRef.current}` : "جاهز"}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shadow-sm cursor-pointer ${
                      activeSpeaker === "kids" ? "bg-sky-500 text-white" : "bg-amber-500 text-stone-950"
                    }`}
                    title={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockCollapsed(false)}
                    className="h-8 px-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>فتح</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* الشريط العائم للتحكم الصوتي والتنقل داخل وضع القراءة الغامر */}
      {immersive && (
        <ReaderAudioHud
          visible={hudOpen}
          isPlaying={isPlaying}
          needsTap={needsTap}
          surahLabel={activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "المصحف"}
          ayahLabel={currentAyahRef.current > 0 ? `الآية ${currentAyahRef.current}` : "البسملة"}
          pageLabel={(() => {
            const spread = isDesktop ? (spreads[spreadIndexFor(currentPage)] ?? [currentPage]) : [currentPage];
            const nums = spread
              .map((idx) => {
                const p = pages[getActualPageIndex(idx)];
                return p?.pageNumber || pageNumForKey(p?.src || "") || idx + 1;
              })
              .filter((n) => Number.isFinite(n) && n !== Number.MAX_SAFE_INTEGER);
            if (nums.length === 2) return `ص ${nums[0]}–${nums[1]}`;
            return `ص ${nums[0] ?? currentPage + 1}`;
          })()}
          totalPages={totalDisplayPages}
          canGoPrevPage={spreadIndexFor(currentPage) > 0}
          canGoNextPage={spreadIndexFor(currentPage) < spreads.length - 1}
          isDarkMode={isDarkMode}
          playMode={playMode}
          activeSpeaker={activeSpeaker}
          repeatLabel={repeatCount === 0 ? "بدون تكرار" : repeatCount === 999 ? "∞" : `تكرار ${repeatCount}×`}
          speed={playbackSpeed}
          shadingHidden={hideShading}
          onBack={() => safeNavigate("/audio")}
          onOpenSurahs={() => {
            setNavTab("surahs");
            setSurahListOpen(true);
            setHudOpen(true);
          }}
          onOpenGrid={() => {
            setIsGridOpen(true);
            setHudOpen(true);
          }}
          onPrevPage={() => {
            goPrev();
            setHudOpen(true);
          }}
          onNextPage={() => {
            goNext();
            setHudOpen(true);
          }}
          onToggleTheme={() => {
            const next = toggleTheme();
            setIsDarkMode(next === "dark");
            setHudOpen(true);
          }}
          onSwitchMode={(mode) => {
            handleSwitchSpeaker(mode);
            setHudOpen(true);
          }}
          onPrevAyah={() => {
            playPrevAyah();
            setHudOpen(true);
          }}
          onNextAyah={() => {
            playNextAyah();
            setHudOpen(true);
          }}
          onToggleShading={() => {
            persistHideShading(!hideShading);
            setHudOpen(true);
          }}
          range={playRange ? { from: playRange.from, to: playRange.to } : null}
          onTogglePlay={() => {
            togglePlayPause();
            setHudOpen(true);
          }}
          onCycleRepeat={cycleRepeatCount}
          onCycleSpeed={cyclePlaybackSpeed}
          onClearRange={() => {
            setPlayRange(null);
            playRangeRef.current = null;
            saveReaderPrefs({ range: null });
            setHudOpen(true);
          }}
          onSettings={() => {
            setHudOpen(true);
            openSettings();
          }}
          onExit={() => {
            setImmersive(false);
            setHudOpen(true);
          }}
        />
      )}

      {/* لوحة التنقّل — السور ونظام المربعات والعلامات المرجعية */}
      {surahListOpen && (
        <div className="absolute inset-0 z-[55] flex items-start justify-center bg-black/60 backdrop-blur-sm animate-fade-in sm:p-4 sm:pt-5" onClick={() => setSurahListOpen(false)}>
          <div className="w-full h-full sm:h-auto sm:max-h-[86dvh] sm:max-w-3xl flex flex-col overflow-hidden bg-gradient-to-b from-white via-amber-50/40 to-white dark:from-[#121915] dark:via-[#0f1613] dark:to-stone-950 sm:rounded-3xl sm:border sm:border-amber-500/30 shadow-2xl text-foreground"
            onClick={e => e.stopPropagation()} dir="rtl">
            {/* رأس اللوحة */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-2.5 sm:px-5 sm:pt-4 sm:pb-3 border-b border-amber-500/20 bg-gradient-to-l from-amber-500/15 via-amber-400/5 to-transparent">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-stone-950 flex items-center justify-center shadow-sm shrink-0">
                  <BookOpen className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-amiri font-black text-base sm:text-xl leading-tight text-stone-900 dark:text-stone-50 truncate">
                    {activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "المصحف الشريف"}
                  </h3>
                  <p className="text-[10px] sm:text-[11px] font-bold text-muted-foreground truncate">
                    ابحث باسم السورة أو رقمها واختر السورة
                  </p>
                </div>
              </div>
              <button onClick={() => setSurahListOpen(false)} aria-label="إغلاق" className="w-9 h-9 rounded-full bg-white/90 dark:bg-white/10 border border-amber-500/30 hover:bg-amber-500/15 text-foreground flex items-center justify-center transition-colors shrink-0 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* تبويبات اللوحة */}
            <div className="shrink-0 px-3 sm:px-5 pt-2.5 sm:pt-3">
              <div className="grid grid-cols-4 gap-1 rounded-2xl bg-foreground/5 dark:bg-white/5 p-1">
                <button onClick={() => setNavTab("surahs")} className={`px-1.5 py-2 rounded-xl text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer ${navTab === "surahs" ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 shadow-sm" : "text-foreground/70 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-white/5"}`}><List className="w-3.5 h-3.5 shrink-0" /> السور</button>
                <button onClick={() => setNavTab("boxes")} className={`px-1.5 py-2 rounded-xl text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer ${navTab === "boxes" ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 shadow-sm" : "text-foreground/70 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-white/5"}`}><Layers className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">المربعات</span></button>
                <button onClick={() => setNavTab("search")} className={`px-1.5 py-2 rounded-xl text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer ${navTab === "search" ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 shadow-sm" : "text-foreground/70 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-white/5"}`}><Search className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">بحث الكلمات</span></button>
                <button onClick={() => setNavTab("bookmarks")} className={`px-1.5 py-2 rounded-xl text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer ${navTab === "bookmarks" ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 shadow-sm" : "text-foreground/70 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-white/5"}`}><BookmarkIcon className="w-3.5 h-3.5 shrink-0" /> العلامات</button>
              </div>
            </div>

            {/* محتوى التبويب — هو الوحيد الذي يُمرَّر */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-4 custom-scrollbar">

            {navTab === "search" ? (
              <div className="space-y-3">
                {/* بحث في كلمات القرآن: يعرض الموضع (السورة والآية والصفحة) ثم ينتقل إليه ويظلّله */}
                <form
                  onSubmit={(e) => { e.preventDefault(); void runWordSearch(wordQuery); }}
                  className="flex gap-1.5"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={wordQuery}
                      onChange={(e) => {
                        const v = e.target.value;
                        setWordQuery(v);
                        if (!v.trim()) {
                          setWordHits([]);
                          setWordError("");
                        } else {
                          void runWordSearch(v);
                        }
                      }}
                      placeholder="ابحث عن كلمة أو عبارة (مثل: الصمد، مسد، الناس)..."
                      className="w-full bg-foreground/5 dark:bg-white/5 border border-border/40 rounded-xl px-3 py-2 pr-9 text-xs font-bold text-foreground outline-none focus:border-amber-500/50"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-400 text-stone-950 hover:bg-amber-300 shrink-0 transition-all"
                  >
                    بحث
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !wordPartial;
                      setWordPartial(next);
                      if (wordQuery.trim()) void runWordSearch(wordQuery, next);
                    }}
                    className={`px-2.5 py-2 rounded-xl text-[10px] font-bold border shrink-0 transition-all ${
                      wordPartial
                        ? "bg-amber-500 text-stone-950 border-amber-600"
                        : "bg-foreground/5 text-muted-foreground border-border/40 hover:bg-foreground/10"
                    }`}
                    title="السماح بمطابقة جزء من كلمة أطول"
                  >
                    جزئي
                  </button>
                </form>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                  <span>{wordLoading ? "جارٍ البحث..." : `المواضع (${wordHits.length})`}</span>
                  <span>اضغط على الموضع للانتقال والتظليل</span>
                </div>

                {wordError ? (
                  <div className="text-center py-8 rounded-2xl bg-foreground/5 border border-dashed border-border/40 p-4">
                    <Search className="w-8 h-8 text-muted-foreground/40 mx-auto mb-1" />
                    <p className="font-bold text-xs text-foreground">{wordError}</p>
                  </div>
                ) : wordHits.length === 0 ? (
                  <p className="text-center text-[11px] text-muted-foreground py-6">
                    اكتب كلمة أو عبارة لعرض جميع مواضعها في المصحف.
                  </p>
                ) : (
                  <div className="space-y-1.5 pr-0.5">
                    {wordHits.map((hit, i) => {
                      const pNo = wordHitPageMap.get(`${hit.app}:${hit.ayah}`) ?? wordHitPageMap.get(`${hit.app}:0`);
                      return (
                        <button
                          key={`word-hit-${hit.app}-${hit.ayah}-${i}`}
                          onClick={() => jumpToWordHit(hit)}
                          className="w-full p-2.5 rounded-2xl border text-right transition-all flex items-start justify-between gap-2.5 bg-foreground/5 hover:bg-amber-500/10 dark:hover:bg-amber-500/15 border-border/30 hover:border-amber-500/40"
                        >
                          <div className="flex flex-col min-w-0">
                            <span className="font-amiri font-bold text-sm text-foreground truncate">
                              سورة {hit.name} — الآية {hit.ayah}
                              {pNo ? <span className="text-xs font-sans text-amber-600 dark:text-amber-400 mr-1.5">(ص {pNo})</span> : null}
                            </span>
                            <span className="font-amiri text-[12px] text-muted-foreground leading-relaxed line-clamp-2">
                              {hit.text}
                            </span>
                          </div>
                          {hit.count > 1 && (
                            <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              ×{hit.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : navTab === "boxes" ? (
              <div className="space-y-3">
                {/* شريط البحث في المربعات */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={boxSearchQuery}
                    onChange={(e) => setBoxSearchQuery(e.target.value)}
                    placeholder="ابحث باسم المربع (مثل: بسملة، الآية 1)..."
                   className="w-full bg-foreground/5 dark:bg-white/5 border border-border/40 rounded-xl px-3 py-2 pr-9 text-xs font-bold text-foreground outline-none focus:border-amber-500/50"
                  />
                  {boxSearchQuery && (
                    <button onClick={() => setBoxSearchQuery("")} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                  <span>المربعات المتاحة ({filteredMushafBoxes.length})</span>
                  <span>اضغط للانتقال المباشر والتظليل</span>
                </div>

                {filteredMushafBoxes.length === 0 ? (
                  <div className="text-center py-8 rounded-2xl bg-foreground/5 border border-dashed border-border/40 p-4 space-y-1">
                    <Layers className="w-8 h-8 text-muted-foreground/40 mx-auto mb-1" />
                    <p className="font-bold text-xs text-foreground">لا توجد مربعات مطابقة</p>
                    <p className="text-[10px] text-muted-foreground">يمكنك إضافة وتسمية مربعات جديدة من محرر التظليل.</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 pr-0.5">
                    {filteredMushafBoxes.map((item, idx) => {
                      const isCurrentBoxActive = activeSurahNum === item.box.surah && activeAyahNum === item.box.ayah;
                      return (
                        <button
                          key={`mushaf-box-${item.box.surah}-${item.box.ayah}-${idx}`}
                          onClick={() => jumpToBox(item)}
                         className={`w-full p-2.5 rounded-2xl border text-right transition-all flex items-center justify-between gap-2.5 ${
                            isCurrentBoxActive
                              ? "bg-amber-500/20 dark:bg-amber-500/30 border-amber-500 shadow-md ring-1 ring-amber-400/50"
                              : "bg-foreground/5 hover:bg-amber-500/10 dark:hover:bg-amber-500/15 border-border/30 hover:border-amber-500/40"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                             className="w-3.5 h-3.5 rounded-full shrink-0 shadow-sm border border-white/20"
                              style={{ backgroundColor: item.box.color || "#eab308" }}
                            />
                            <div className="flex flex-col min-w-0">
                              <span className="font-amiri font-bold text-sm text-foreground truncate">
                                {item.displayLabel}
                              </span>
                              <span className="text-[10px] text-muted-foreground truncate">
                                {item.surahName} · {item.pageName}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-foreground/5 border border-border/30 text-muted-foreground">
                              {item.box.ayah === 0 ? "بسملة" : `آية ${item.box.ayah}`}
                            </span>
                            <Play className="w-3.5 h-3.5 text-amber-500" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : navTab === "surahs" ? (
              <div className="space-y-3">
                {/* شريط البحث الذكي في السور */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={surahSearchQuery}
                    onChange={(e) => setSurahSearchQuery(e.target.value)}
                    placeholder="ابحث باسم السورة أو رقمها (مثل: الفاتحة، النبأ، 114)..."
                    className="w-full bg-white dark:bg-white/5 border-2 border-amber-500/30 rounded-2xl px-3 py-2.5 pr-10 text-xs sm:text-sm font-bold text-foreground outline-none focus:border-amber-500 shadow-xs transition-colors"
                  />
                  {surahSearchQuery && (
                    <button onClick={() => setSurahSearchQuery("")} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                  <span>السور ({filteredSurahsList.length})</span>
                  <span>اضغط على السورة للانتقال إليها</span>
                </div>

                {filteredSurahsList.length === 0 ? (
                  <div className="text-center py-8 rounded-2xl bg-foreground/5 border border-dashed border-border/40 p-4 space-y-1">
                    <BookOpen className="w-8 h-8 text-muted-foreground/40 mx-auto mb-1" />
                    <p className="font-bold text-xs text-foreground">لا توجد سورة بهذا الاسم</p>
                    <p className="text-[10px] text-muted-foreground">تأكد من كتابة اسم السورة بشكل صحيح.</p>
                  </div>
                ) : (
                  <div className="space-y-2 pr-0.5">
                    {filteredSurahsList.map((s, i) => {
                      const isCurrentSurahActive = (activeSurah?.number || selectedSurah?.number || currentPageSurahs[0]?.number) === s.number;
                      return (
                        <div
                          key={`${s.number}-${i}`}
                          className={`p-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                            isCurrentSurahActive
                              ? "bg-amber-500/15 dark:bg-amber-500/25 border-amber-500/60 shadow-sm"
                              : "bg-foreground/5 hover:bg-foreground/10 border-border/30 hover:border-amber-500/30"
                          }`}
                        >
                          {/* الضغط على البطاقة ينتقل لصفحة السورة */}
                          <button
                            type="button"
                            onClick={() => jumpToSurah(s.pageIdx, s.surahIdx)}
                            className="flex-1 min-w-0 text-right flex items-center gap-2.5 cursor-pointer"
                          >
                            <span className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs flex items-center justify-center shrink-0">
                              {s.number}
                            </span>
                            <div className="flex flex-col min-w-0">
                              <span className="font-amiri font-bold text-sm text-foreground truncate">
                                سورة {s.name}
                              </span>
                              {s.ayahCount > 0 && (
                                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-sans font-medium flex items-center gap-1">
                                  <Layers className="w-2.5 h-2.5" /> {s.ayahCount} آية
                                </span>
                              )}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <button onClick={addCurrentBookmark} className="w-full p-2.5 rounded-xl bg-amber-500 text-black font-bold flex items-center justify-center gap-1 active:scale-95"><Plus className="w-4 h-4" /> أضف علامة للموضع الحالي</button>
                {bookmarks.length === 0 && <p className="text-[12px] text-muted-foreground text-center py-3">لا توجد علامات بعد — احفظ موضعك الحالي.</p>}
                {bookmarks.map(b => (
                  <div key={b.id} className="flex items-center gap-2 rounded-xl bg-foreground/5 p-2">
                    <button onClick={() => jumpToBookmark(b)} className="flex-1 min-w-0 text-right active:scale-[0.98]">
                      <span className="block font-bold text-sm text-foreground truncate">{b.surah || b.name}</span>
                      <span className="block text-[11px] text-muted-foreground truncate">{b.name}</span>
                    </button>
                    <button onClick={() => delBookmark(b.id)} aria-label="حذف العلامة" className="w-8 h-8 rounded-lg bg-red-500/15 text-red-600 flex items-center justify-center shrink-0"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      {/* ── (لوحة التظليل تم نقلها بالكامل إلى الإعدادات) ── */}

      {/* ── لوحة ترتيب الصفحات — صديقة الهاتف ── */}
      {pageOrderOpen && (
        <div className="absolute inset-0 z-[56] flex items-end justify-center bg-black/55 animate-fade-in" onClick={() => setPageOrderOpen(false)}>
          <div
           className="w-full max-w-lg max-h-[85dvh] pb-[env(safe-area-inset-bottom,0px)] rounded-t-3xl animate-slide-up-short pointer-events-auto overflow-hidden flex flex-col bg-white/95 dark:bg-[#121915]/95 backdrop-blur-2xl text-foreground border-t border-white/40 dark:border-white/10"
            onClick={e => e.stopPropagation()}
            dir="rtl"
          >
            {/* رأس اللوحة */}
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-muted/50">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-xl bg-accent/10 flex items-center justify-center"><List className="w-4 h-4 text-accent" /></span>
                <div>
                  <h3 className="font-bold text-base text-foreground">ترتيب الصفحات</h3>
                  <p className="text-[10px] text-muted-foreground">اسحب وأفلت لإعادة الترتيب</p>
                </div>
              </div>
              <button onClick={() => setPageOrderOpen(false)} aria-label="إغلاق" className="w-9 h-9 rounded-full bg-foreground/5 flex items-center justify-center active:scale-90">
                <X className="w-4 h-4 text-foreground/70" />
              </button>
            </div>

            {/* قائمة الصفحات بالسحب */}
            <div className="flex-1 overflow-y-auto px-4 py-3">
              {pageOrderSrcs.length === 0 ? (
                <button
                  onClick={() => setPageOrderSrcs(pages.map(p => p.src))}
                 className="w-full py-4 rounded-2xl border-2 border-dashed border-muted-foreground/30 text-muted-foreground font-bold text-sm active:scale-[0.98] transition-transform"
                >
                  تحميل كل الصفحات للترتيب
                </button>
              ) : (
                <div className="space-y-2">
                  {pageOrderSrcs.map((src, idx) => {
                    const page = pages.find(p => p.src === src);
                    if (!page) return null;
                    const isOver = dragOverIdx === idx;
                    return (
                      <div
                        key={src}
                        draggable
                        onDragStart={() => handleDragStart(idx)}
                        onDragOver={(e) => handleDragOver(e, idx)}
                        onDrop={() => handleDrop(idx)}
                        onDragEnd={() => { setDraggedIdx(null); setDragOverIdx(null); }}
                       className={`flex items-center gap-3 p-3 rounded-2xl border-2 transition-all cursor-grab active:cursor-grabbing select-none ${isOver ? "border-accent bg-accent/10 scale-[1.02]" : "border-transparent bg-foreground/5"} ${draggedIdx === idx ? "opacity-50 scale-95" : ""}`}
                      >
                        <span className="text-[10px] font-bold text-muted-foreground bg-muted/50 w-6 h-6 rounded-full flex items-center justify-center">{idx + 1}</span>
                        <div className="w-12 h-16 rounded-lg bg-muted/30 overflow-hidden shrink-0">
                          {imgSrcFor(page.src) ? (
                            <img src={imgSrcFor(page.src)} alt="" className="w-full h-full object-cover" loading="lazy" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-muted-foreground/70">
                              <ImageOff className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="block font-bold text-sm text-foreground truncate">{page.name}</span>
                          <span className="block text-[11px] text-muted-foreground">{page.surahs?.map(s => s.name).join(" • ") || "—"}</span>
                        </div>
                        <GripVertical className="w-4 h-4 text-muted-foreground/50" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* أزرار الحفظ */}
            {pageOrderSrcs.length > 0 && (
              <div className="px-5 py-4 border-t border-muted/50 space-y-2">
                <button
                  onClick={handleSavePageOrder}
                 className="w-full py-3 rounded-2xl bg-accent text-accent-foreground font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.97] shadow-lg"
                >
                  <Check className="w-4 h-4" /> حفظ الترتيب
                </button>
                <button
                  onClick={handleResetPageOrder}
                 className="w-full py-2.5 rounded-2xl bg-foreground/5 text-foreground/70 font-bold text-xs flex items-center justify-center gap-2 active:scale-[0.97]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة تعيين الترتيب الأصلي</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── لوحة تقسيم الصوت — صديقة الهاتف ── */}
      {splitToolOpen && (() => {

        const surah = selectedSurah || currentPageSurahs[0];
        const surahNum = surah?.number ?? 0;
        const timings = getSurahTimings(surahNum);
        const segList: { start: number; end: number; type: 'teacher' | 'kids' }[] = [];
        if (timings?.teacher?.length) {
          for (let i = 0; i < timings.teacher.length; i += 2)
            segList.push({ start: timings.teacher[i], end: timings.teacher[i + 1] ?? timings.teacher[i] + 2, type: 'teacher' });
        }
        if (timings?.kids?.length) {
          for (let i = 0; i < timings.kids.length; i += 2)
            segList.push({ start: timings.kids[i], end: timings.kids[i + 1] ?? timings.kids[i] + 2, type: 'kids' });
        }
        segList.sort((a, b) => a.start - b.start);
        const stats = { t: segList.filter(s => s.type === 'teacher').length, k: segList.filter(s => s.type === 'kids').length };
        return (
          <div className="absolute inset-0 z-[57] flex items-end justify-center bg-black/55 animate-fade-in" onClick={() => setSplitToolOpen(false)}>
            <div className="w-full max-w-lg max-h-[88dvh] pb-[env(safe-area-inset-bottom,0px)] rounded-t-3xl animate-slide-up-short overflow-hidden flex flex-col bg-white/95 dark:bg-[#121915]/95 backdrop-blur-2xl text-foreground border-t border-white/40 dark:border-white/10" onClick={e => e.stopPropagation()} dir="rtl">
              <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-muted/50">
                <div className="flex items-center gap-2">
                  <span className="h-8 w-8 rounded-xl bg-violet-500/10 flex items-center justify-center"><SplitSquareHorizontal className="w-4 h-4 text-violet-600" /></span>
                  <div>
                    <h3 className="font-bold text-base text-foreground">تقسيم الصوت</h3>
                    <p className="text-[10px] text-muted-foreground">{surah ? `${surah.name}` : 'اختر سورة'}</p>
                  </div>
                </div>
                <button onClick={() => setSplitToolOpen(false)} aria-label="إغلاق" className="w-9 h-9 rounded-full bg-foreground/5 flex items-center justify-center active:scale-90"><X className="w-4 h-4 text-foreground/70" /></button>
              </div>
              <div className="px-5 py-3 grid grid-cols-3 gap-2 border-b border-muted/30">
                <div className="rounded-xl bg-amber-500/10 p-2 text-center"><span className="block text-[10px] text-muted-foreground">المعلم</span><span className="block text-lg font-extrabold text-amber-600">{stats.t}</span></div>
                <div className="rounded-xl bg-sky-500/10 p-2 text-center"><span className="block text-[10px] text-muted-foreground">الطفل</span><span className="block text-lg font-extrabold text-sky-600">{stats.k}</span></div>
                <div className="rounded-xl bg-emerald-500/10 p-2 text-center"><span className="block text-[10px] text-muted-foreground">الإجمالي</span><span className="block text-lg font-extrabold text-emerald-600">{segList.length}</span></div>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3">
                {segList.length === 0 ? (
                  <div className="text-center py-8"><Mic className="w-8 h-8 mx-auto mb-2 text-violet-500 opacity-60" /><p className="font-bold text-sm text-foreground mb-1">لا توجد توقيتات بعد</p><p className="text-[11px] text-muted-foreground">اذهب لصفحة التوقيت لتسجيل المقاطع.</p></div>
                ) : (
                  <div className="space-y-2">
                    {segList.map((seg, i) => (
                      <div key={i} className={`flex items-center gap-3 p-3 rounded-2xl border-2 ${seg.type === 'teacher' ? 'border-amber-500/30 bg-amber-500/5' : 'border-sky-500/30 bg-sky-500/5'}`}>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${seg.type === 'teacher' ? 'bg-amber-500/20 text-amber-700' : 'bg-sky-500/20 text-sky-700'}`}>{seg.type === 'teacher' ? 'معلم' : 'طفل'}</span>
                        <div className="flex-1 min-w-0">
                          <span className="block font-bold text-sm">{Math.floor(seg.start / 60)}:{String(Math.floor(seg.start % 60)).padStart(2, '0')} — {Math.floor(seg.end / 60)}:{String(Math.floor(seg.end % 60)).padStart(2, '0')}</span>
                          <span className="block text-[11px] text-muted-foreground">المدة: {(seg.end - seg.start).toFixed(1)} ث</span>
                        </div>
                        <button onClick={async () => { const a = audioRef.current; if (a && surah) { const resolved = await resolveAudioSrc(surah, seg.type); a.dataset.failedChain = ""; a.src = resolved; a.currentTime = seg.start; a.play().catch(() => {}); setIsPlaying(true); setActiveSurah(surah); } }} className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center active:scale-90"><Play className="w-4 h-4 text-accent" /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="px-5 py-4 border-t border-muted/50 space-y-2">
                <button onClick={() => { setSplitToolOpen(false); safeNavigate('/timings'); }} className="w-full py-3 rounded-2xl bg-violet-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.97] shadow-lg"><Wrench className="w-4 h-4" /> صفحة التسجيل المتقدم</button>
                <button onClick={() => setSplitToolOpen(false)} className="w-full py-2.5 rounded-2xl bg-foreground/5 text-foreground/70 font-bold text-xs active:scale-[0.97]">إغلاق</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* حماية وضع الأطفال والوالدين (Parental Gate) */}
      {pinAction && (
        <ParentalGateModal
          title={
            pinAction === "enter"
              ? "إعداد رمز حماية وضع الأطفال"
              : pinAction === "settings"
              ? "أدخل رمز ولي الأمر للإعدادات"
              : "الخروج من ركن الأطفال"
          }
          onSuccess={() => {
            if (pinAction === "enter") {
              setAppMode("kids");
              setKidsLocked(true);
              if (isGamesLocked()) {
                toast({
                  title: "مرحباً يا بطل!",
                  description: "أكمل ورد دراستك وتلاوتك أولاً لتفتح الألعاب.",
                });
                safeNavigate("/audio");
              } else {
                safeNavigate("/games");
              }
            } else if (pinAction === "settings") {
              unlockParentSession();
              safeNavigate("/settings");
            } else {
              setAppMode("parent");
              setKidsLocked(false);
            }
            setPinAction(null);
          }}
          onCancel={() => setPinAction(null)}
        />
      )}

      {controlsOpen && (
        <div className="absolute inset-x-0 bottom-0 z-40 animate-fade-in" onClick={(e) => e.stopPropagation()}>
          <div className="absolute inset-0 -top-32 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
          <div className="relative mx-auto max-w-2xl m-3 max-h-[85dvh] overflow-y-auto rounded-3xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl border border-white/30 dark:border-white/10 bg-white/90 dark:bg-[#121915]/95 backdrop-blur-2xl text-foreground">
            <div className="flex items-center justify-between mb-3">
              {editingPageName ? (
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="text"
                    value={tempPageName}
                    onChange={(e) => setTempPageName(e.target.value)}
                   className="flex-1 px-3 py-1.5 rounded-xl bg-background border border-accent/50 font-amiri font-bold text-base outline-none focus:ring-2 focus:ring-accent/50 text-foreground"
                    autoFocus
                    dir="rtl"
                    placeholder="اسم الصفحة..."
                    onKeyDown={(e) => { if (e.key === "Enter") handleSavePageName(); if (e.key === "Escape") setEditingPageName(false); }}
                  />
                  <button onClick={handleSavePageName} className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-700 flex items-center justify-center hover:bg-emerald-500/30 transition-colors">
                    <Check className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <p className="font-amiri font-bold text-base">{currentPageName}</p>
                  <button onClick={handleStartEditPageName} className="w-6 h-6 rounded-full bg-foreground/5 flex items-center justify-center hover:bg-foreground/10 transition-colors" title="تعديل اسم الصفحة">
                    <Pencil className="w-3 h-3 text-muted-foreground" />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                {selectedSurah && (
                  <div className="mr-2">
                    {isSurahCurrentlyDownloading(selectedSurah.number) ? (
                      <button
                        onClick={() => {
                          setActiveDownloadSurah({ number: selectedSurah.number, name: selectedSurah.name, src: selectedSurah.src });
                        }}
                       className="text-[10px] bg-amber-100/10 hover:bg-amber-100/20 text-amber-500 border border-amber-500/20 font-bold px-2.5 py-1 rounded-full animate-pulse flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="انقر لعرض تفاصيل التحميل الدقيقة"
                      >
                        <Download className="w-3 h-3 animate-pulse" />
                        <span>جاري التحميل {getSurahDownloadProgressPct(selectedSurah.number)}%</span>
                      </button>
                    ) : offlineStatus[selectedSurah.number] ? (
                      <button
                        onClick={() => {
                          setActiveDownloadSurah({ number: selectedSurah.number, name: selectedSurah.name, src: selectedSurah.src });
                          setActiveDownloadProgressMap((prev) => ({
                            ...prev,
                            [selectedSurah.number]: { progress: 100, status: "completed" },
                          }));
                        }}
                       className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold px-2.5 py-1 rounded-full flex items-center gap-1 hover:bg-emerald-500/20 transition-colors"
                        title="السورة محفوظة أوفلاين على الجهاز (انقر للتفاصيل)"
                      >
                        <Check className="w-3 h-3" />
                        <span>متوفر أوفلاين</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          void handleSurahDownload(selectedSurah);
                        }}
                       className="rounded-full bg-blue-600 hover:bg-blue-700 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm flex items-center gap-1 transition-colors"
                      >
                        <Download className="w-3 h-3" /> {getSurahDownloadError(selectedSurah.number) ? "إعادة المحاولة" : "تحميل أوفلاين"}
                      </button>
                    )}
                    {getSurahDownloadError(selectedSurah.number) && !isSurahCurrentlyDownloading(selectedSurah.number) && (
                      <p role="alert" className="mt-1 max-w-48 text-[10px] text-red-500">تعذر حفظ الصوت دون اتصال: {getSurahDownloadError(selectedSurah.number)}</p>
                    )}
                  </div>
                )}
                <button onClick={() => setControlsOpen(false)} className="w-8 h-8 rounded-full bg-foreground/10 flex items-center justify-center">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Shuffle indicator */}
            {isShuffled && (
              <div className="mb-3 flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-800 text-xs font-bold">
                <Shuffle className="w-3.5 h-3.5" />
                <span>الترتيب العشوائي مُفعّل</span>
                <button onClick={handleShuffle} className="px-2 py-0.5 rounded-md bg-amber-400/20 hover:bg-amber-400/30 text-[10px] transition-colors">إلغاء</button>
              </div>
            )}



            {/* سورة الاختيار في الصفحات التي تضم أكثر من سورة */}
            {currentPageSurahs.length > 1 && (
              <div className="mb-3">
                <p className="text-[11px] font-bold text-muted-foreground mb-1.5">السور في هذه الصفحة:</p>
                <div className="flex flex-wrap gap-1.5">
                  {currentPageSurahs.map((s, i) => {
                    const allVisibleBoxes = visiblePages.flatMap(p => getPageAyahBoxes(p.src));
                    const firstA = allVisibleBoxes.filter(b => b.surah === s.number).sort((a,b)=>a.ayah-b.ayah)[0]?.ayah ?? 1;
                    return (
                      <button
                        key={`${s.number}-${i}`}
                        onClick={() => { setSelectedSurahIdx(i); setSelectedAyah(firstA); }}
                       className={`px-3 py-1.5 rounded-full text-sm font-amiri border transition-all ${
                          selectedSurahIdx === i
                            ? "bg-accent text-accent-foreground shadow font-bold"
                            : "bg-card/80 dark:bg-card/40 border-border/60 text-foreground"
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* شبكة اختيار الآيات مع التظليل الفوري ومؤشر الآية النشطة */}
            <div className="mb-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-foreground/90 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>اختر الآية للاستماع مع التظليل الفوري:</span>
                </p>
                {activeAyahNum > 0 && isPlaying && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 flex items-center gap-1 animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    جاري تلاوة آية {activeAyahNum}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-9 gap-1.5 max-h-52 overflow-y-auto pr-1 custom-scrollbar">
                {(() => {
                  const allVisibleBoxes = visiblePages.flatMap(p => getPageAyahBoxes(p.src));
                  const surahBoxes = allVisibleBoxes.filter(b => b.surah === selectedSurah?.number);
                  const numbers = surahBoxes.length > 0
                    ? Array.from(new Set(surahBoxes.map(b => b.ayah))).sort((a, b) => a - b)
                    : Array.from({ length: ayahCount }, (_, i) => i + 1);
                  return numbers.map(n => {
                    const box = surahBoxes.find(b => b.ayah === n);
                    const isCurrentActive = activeSurah?.number === selectedSurah?.number && activeAyahNum === n && isPlaying;
                    const isSelected = selectedAyah === n;
                    return (
                      <button
                        key={n}
                        onClick={() => {
                          setSelectedAyah(n);
                          currentRepeatRef.current = 0;
                          playAyah(selectedSurah, n, playMode === "kids" ? "kids" : "teacher");
                        }}
                       className={`relative py-2 px-1 rounded-xl text-xs font-bold transition-all flex flex-col items-center justify-center gap-0.5 active:scale-95 border ${
                          isCurrentActive
                            ? "bg-gradient-to-b from-emerald-500/25 to-teal-500/20 border-emerald-500/60 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/40 shadow-md shadow-emerald-500/15"
                            : isSelected
                            ? "bg-accent/20 border-accent/60 text-accent-foreground font-extrabold shadow-xs"
                            : "bg-card/80 dark:bg-card/40 border-border/50 hover:bg-card hover:border-amber-400/40 text-foreground"
                        }`}
                      >
                        {n === 0 || box?.label ? (
                          <span className="text-[10px] font-amiri leading-tight block truncate max-w-full px-0.5">
                            {box?.label || "البسملة"}
                          </span>
                        ) : (
                          <span className="font-amiri text-sm leading-none">﴿ {n} ﴾</span>
                        )}

                        {isCurrentActive ? (
                          <div className="flex items-center gap-[2px] h-2 mt-0.5">
                            {[0, 1, 2].map((i) => (
                              <span
                                key={i}
                               className="w-[2px] bg-emerald-600 dark:bg-emerald-400 rounded-full animate-wave"
                                style={{ animationDelay: `${i * 0.12}s`, height: "8px" }}
                              />
                            ))}
                          </div>
                        ) : (
                          <span className="text-[8px] text-muted-foreground/70">آية</span>
                        )}
                      </button>
                    );
                  });
                })()}
              </div>
            </div>

            {/* أدوات سريعة أسفل اللوحة: التحكم بالتظليل + تصدير التظليل + العلامة المرجعية + الإعدادات */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/40">
              <button
                onClick={() => persistHideShading(!hideShading)}
               className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-all active:scale-95 ${
                  hideShading
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
                    : "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                }`}
                title={hideShading ? "انقر لإظهار تظليل الآيات" : "انقر لإخفاء تظليل الآيات"}
              >
                {hideShading ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{hideShading ? "إظهار التظليل" : "إخفاء التظليل"}</span>
              </button>

              <button
                onClick={handleExportShading}
                className="flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-all active:scale-95"
                title="تنزيل ملف ZIP فيه المصحف المظلَّل: صفحات HTML + صور المصحف + التظليل"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير التظليل</span>
              </button>

              <button
                onClick={addCurrentBookmark}
               className="flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-all active:scale-95"
                title="حفظ موضع الآية الحالية في العلامات المرجعية"
              >
                <BookmarkIcon className="w-3.5 h-3.5" />
                <span>حفظ علامة</span>
              </button>

              <button
                onClick={() => safeNavigate("/settings")}
               className="py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border border-border/60 bg-foreground/5 hover:bg-foreground/10 text-muted-foreground transition-all active:scale-95"
                title="فتح إعدادات ألوان ونمط التظليل الكاملة"
              >
                <Palette className="w-3.5 h-3.5" />
                <span>الإعدادات</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {rangePlayerOpen && curSurah && (
        <AyahRangePlayer
          open={rangePlayerOpen}
          onClose={() => setRangePlayerOpen(false)}
          surahNumber={curSurah.number}
          pageSrcs={rangePageSrcs}
          initialAyah={selectedAyah > 0 ? selectedAyah : 1}
          speakerMode={playMode}
          onRangeChange={(r) => {
            setPlayRange(r);
            playRangeRef.current = r;
            saveReaderPrefs({ range: r });
          }}
          onBeforePlay={() => {
            audioRef.current?.pause();
            audioRef2.current?.pause();
            if (isSimultaneousPlaying) stopSimultaneous();
            setIsPlaying(false);
          }}
        />
      )}

      
      {isGridOpen && (
        <div className="absolute inset-0 z-[100] flex flex-col bg-background/95 backdrop-blur-md animate-fade-in p-4" dir="rtl">
          <div className="flex items-center justify-between mb-4 mt-8 max-w-7xl mx-auto w-full px-4">
            <h2 className="text-2xl font-bold font-amiri text-foreground flex items-center gap-2">
              <LayoutGrid className="w-6 h-6 text-accent" />
              الوصول المباشر للصفحات
            </h2>
            <button onClick={() => setIsGridOpen(false)} className="p-2 rounded-full bg-foreground/10 hover:bg-foreground/20 transition-all shadow-sm">
              <X className="w-6 h-6" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto pb-24 max-w-7xl mx-auto w-full px-4">
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-12 gap-3 place-content-start">
              {pages.map((p, idx) => {
                // رقم الصفحة في وسط أعلى الخلية، وأسماء سورها تحته — بدل نص طويل يُقصّ
                const pageNo = p.pageNumber || pageNumForKey(p.src);
                const numberLabel = Number.isFinite(pageNo) && pageNo !== Number.MAX_SAFE_INTEGER ? String(pageNo) : "•";
                const surahLabel = (p.surahs || []).map((s) => s.name).join(" • ") || "—";
                const isActive = isDesktop
                  ? (spreads[spreadIndexFor(currentPage)] ?? []).includes(idx)
                  : currentPage === idx;
                return (
                  <button
                    key={idx}
                    onClick={() => {
                      setIsGridOpen(false);
                      // If it's a left page and we're on desktop, jumping to it directly might make it a right page.
                      // That's fine, we just update currentPage.
                      goToPage(idx);
                    }}
                   className={`aspect-square min-w-0 overflow-hidden rounded-2xl px-1 pt-1.5 pb-1 font-bold flex flex-col items-center justify-start gap-1 text-center transition-all ${
                      isActive 
                        ? "bg-accent text-accent-foreground shadow-lg scale-105 border-2 border-accent/20 ring-4 ring-accent/30" 
                        : "bg-card/90 dark:bg-card/50 text-foreground/85 hover:bg-card dark:hover:bg-card/80 hover:text-accent border border-border/70 shadow-sm hover:scale-105 hover:shadow-md"
                    }`}
                    title={p.name}
                  >
                    {/* رقم الصفحة في وسط أعلى الخلية، وأسماء سورها تحته مقصوصة داخل الخلية بلا تجاوز */}
                    <span className="block w-full text-center text-base sm:text-lg font-black leading-none tabular-nums">{numberLabel}</span>
                    <span dir="rtl" className="block w-full max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-center text-[9px] sm:text-[10px] font-bold leading-tight opacity-70">{surahLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeDownloadSurah && (
        <SurahDownloadModal
          isOpen={!!activeDownloadSurah}
          onClose={() => setActiveDownloadSurah(null)}
          surahNumber={activeDownloadSurah.number}
          surahName={activeDownloadSurah.name}
          progressData={activeDownloadProgressData}
          onCancel={() => {
            const targetNum = activeDownloadSurah.number;
            const ctrl = downloadAbortMapRef.current.get(targetNum);
            if (ctrl) {
              ctrl.abort();
              downloadAbortMapRef.current.delete(targetNum);
            }
            clearSurahDownloadState(targetNum);
            setActiveDownloadProgressMap((prev) => {
              const next = { ...prev };
              delete next[targetNum];
              return next;
            });
            setActiveDownloadSurah(null);
          }}
          onRetry={() => {
            if (activeDownloadSurah) {
              void handleSurahDownload(activeDownloadSurah);
            }
          }}
        />
      )}

      <AppFooter />
    </div>
  );
}

export default React.memo(QuranReader);
