import { useState, useRef, useEffect, useCallback, useMemo, startTransition } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Play, Pause, Maximize2, Minimize2, X, Shuffle, Pencil, Check, Settings, SplitSquareHorizontal, SplitSquareVertical, Volume2, VolumeX, Menu, Eye, EyeOff, List, Lock, Baby, Bookmark as BookmarkIcon, Trash2, Plus, Wrench, Headphones, Download, Mic, Repeat, Palette, LayoutGrid, GripVertical, SkipForward, SkipBack, Sun, Moon, Layers, Search, Sparkles, ToggleRight, GraduationCap, Square, BookmarkCheck, RefreshCw } from "lucide-react";
import { getAudioPath as audioPath, getFallbackAudioUrl, getArchiveGatewayAudioUrl, reportHuggingFaceFailure, getSurahAudioBySpeaker, getTeacherAudioUrl, getKidsAudioUrl, getCustomAudioUrl } from "@/data/audioUrls";
import { supabase, hasValidSupabaseKey } from "@/lib/supabase";
import { getPageAyahBoxes, PAGE_IMAGE_SIZE, AyahBox, getSavedAyahCoordinates } from "@/data/ayahCoordinates";
import { partSequence, type PartStep } from "@/data/ayahParts";
import { getTheme, toggleTheme, setTheme } from "@/utils/theme";
import DayNightSwitch from "@/components/ui/DayNightSwitch";
import AppFooter from "@/components/AppFooter";
import AppNav from "@/components/AppNav";
import { getSavedTimings, getSurahTimings } from "@/data/ayahTimings";
import { getSurahServerUrl, getSavedLinks, getSurahLink, saveSurahLink, initDefaultLinks, syncLinksFromServer } from "@/data/surahLink";
import { getSurahSegments, SurahSegment, getOrderedSegments, createAlternatingSegments, saveSurahSegments } from "@/data/surahSegments";
import { getCustomPages, getAllPageImages, getPageOrder, getPageOrderSrcs, savePageOrder, normalizeImageKey, isBogusSrc, sanitizePageOrder, pageNumForKey } from "@/data/customPages";
import { getPageSurahRegions } from "@/data/surahRegions";
import { addReadingMinutes, addCoins, kidsEnabled as getKidsEnabled, getProgress, isPureMode, setAppMode, isGamesLocked } from "@/data/kidsProfile";
import { recordTodayActivity } from "@/data/kidsBadges";

import { getBookmarks, addBookmark, removeBookmark, Bookmark } from "@/data/bookmarks";
import { isKidsMode, setKidsLocked, hasKidsPin, unlockParentSession } from "@/data/kidsLock";
import ParentalGateModal from "@/components/ParentalGateModal";
import { toast } from "@/hooks/use-toast";
import { CODE_QURAN_PAGES } from "@/data/staticPages";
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
import { isAudioCachedOffline, resolvePlayableAudioUrl } from "@/data/offlineAudioCache";
import { downloadSurahOffline, type SurahDownloadProgress } from "@/data/offlineDownload";
import { useAudioContext } from "@/contexts/audioContext";
import SplitViewPanel from "@/components/SplitViewPanel";
import SurahDownloadModal from "@/components/SurahDownloadModal";
import AyahRangePlayer from "@/components/AyahRangePlayer";
import ReaderAudioHud from "@/components/ReaderAudioHud";
import { getReaderPrefs, saveReaderPrefs, type ReaderRange } from "@/data/readerPrefs";
import { updateMediaSession, setMediaPlaybackState, isBackgroundAudioEnabled } from "@/utils/backgroundAudio";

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
type PlayMode = "teacher" | "kids";

const STORAGE_KEY = "mushaf:lastPage";
const MUSHAF_LAST_SURAH = "mushaf:lastSurah";
const MUSHAF_LAST_TIME = "mushaf:lastTime";

interface SurahAudio { name: string; number: number; src: string; ayahCount: number; ayahs?: string[]; }
interface PageInfo { name: string; src: string; surahs: SurahAudio[]; pageNumber?: number; }

// صفحات المصحف المدمجة داخل الكود محلياً لضمان جاهزية فورية (0ms) بلا أي اتصال بسيرفر
const BASE_PAGES: PageInfo[] = CODE_QURAN_PAGES;

const SPEAKER_LABELS: Record<Speaker, string> = { teacher: "المعلم", kids: "الأطفال" };

// سرعات التلاوة المتاحة في الشريط العائم (دورة بنقرة)
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export default function QuranReader() {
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

  // تحديث محلي فوري عند التركيز بدون أي اتصال بسيرفر خارجي (0ms)
  useEffect(() => {
    const refresh = () => { 
      setCustomPageList(getCustomPages()); 
      getAllPageImages().then(imgs => {
        setCustomImgs(imgs);
      }).catch(() => {});
      setBookmarks(getBookmarks()); 
      setOrderVersion(v => v + 1);
      setPageDataReady(true);
    };
    refresh();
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
  
  // مسار الصورة المحلي المباشر من الكود / public/pages بدون اتصال بسيرفر
  const imgSrcFor = (src: string) => {
    if (customImgs[src] && customImgs[src].startsWith("data:")) return customImgs[src];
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
        const mins = Math.round((accumulatedSecs / 60) * 10) / 10;
        accumulatedSecs = 0;
        if (mins > 0) {
          const { justUnlocked } = addReadingMinutes(mins);
          // نقاط القراءة (المال): نجومتان لكل دقيقة — قليلة لكنها أكثر من نقاط الألعاب
          const stars = Math.max(1, Math.floor(mins / 5));
          addCoins(stars);
          // نقاط مجانية يومية: +5 نجوم مرة واحدة كل يوم عند قراءة/استماع 5 دقائق
          try {
            const bonusKey = `mushaf:readingFreeBonus:${new Date().toISOString().slice(0, 10)}`;
            if (!localStorage.getItem(bonusKey)) {
              localStorage.setItem(bonusKey, "1");
              addCoins(5);
              if (!silent) toast({ title: "+5 نقاط مجانية يومية للقراءة!" });
            }
          } catch { /* ignore */ }
          recordTodayActivity();
          if (justUnlocked) {
            toast({ title: "أحسنت! اكتمل وقت الاستماع وفتحت الألعاب" });
            if (!silent && getProfile().autoOpenGames !== false) {
              navigate("/games", { replace: true });
            }
          } else if (!silent) {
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
    const id = setInterval(accountPlayback, 4000);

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
    const allPages = Array.from(dedupeMap.values());

    return applyPageOrder(allPages);
  }, [orderVersion]);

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

  const [isDesktop, setIsDesktop] = useState(() => typeof window !== "undefined" ? window.innerWidth >= 1024 : false);
  // مقاس الجهاز قد يتغيّر (تدوير الهاتف أو تغيير حجم النافذة): نُحدّث الفاصل فوراً
  // حتى يتبدّل تنسيق صفحة/صفحتين ويُعاد قياس مساحة العرض بلا قصّ ولا تشويه.

  // قياس مساحة العرض لحساب مقاس الصفحة (أو الصفحتين) بدقة: بلا قصّ ولا تشويه
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const w = Math.max(0, el.clientWidth - padX);
      setStage({ w, h: Math.max(0, el.clientHeight - padY) });
      // الفاصل يُشتق من مساحة العرض الحقيقية نفسها (لا من حدث قد لا يصل)،
      // فيتبدّل تنسيق صفحة/صفحتين تلقائياً مع أي جهاز أو تدوير شاشة.
      setIsDesktop(w >= 1024);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("orientationchange", measure);
    document.addEventListener("fullscreenchange", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("orientationchange", measure);
      document.removeEventListener("fullscreenchange", measure);
    };
  }, [isDesktop]);
  const [controlsOpen, setControlsOpen] = useState(false);
  // طيّ شريط التشغيل السفلي لترك مساحة قراءة أكبر على الهواتف (الأزرار تبقى ظاهرة)
  const [dockCollapsed, setDockCollapsed] = useState(false);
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
  const [isPlaying, setIsPlaying] = useState(false);
  // === الآية النشطة + المتكلم + السورة النشطة (رسم التظليل من React state مباشرة) ===
  const [activeSurahNum, setActiveSurahNum] = useState(-1);
  const [activeAyahNum, setActiveAyahNum] = useState(-1);
  const [activeBoxIndex, setActiveBoxIndex] = useState(-1);
  const [playMode, _setPlayMode] = useState<PlayMode>("teacher");
  const [continuousPlay, _setContinuousPlay] = useState(true);
  const [repeatCount, _setRepeatCount] = useState(0);

  // === REFS that mirror state for use inside callbacks (avoids stale closures) ===
  const playModeRef = useRef<PlayMode>(playMode);
  const continuousPlayRef = useRef(continuousPlay);
  const repeatCountRef = useRef(repeatCount);
  const hideShadingRef = useRef(false);
  // سرعة التلاوة في مرجع ثابت: `load()` يعيد السرعة إلى 1 فندرّجها يدوياً
  const playbackSpeedRef = useRef<number>(getReaderPrefs().speed);

  // Wrapper setters that keep refs in sync
  const setPlayMode = useCallback((v: PlayMode | ((prev: PlayMode) => PlayMode)) => {
    _setPlayMode(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      playModeRef.current = next;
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
  const [activeSpeaker, setActiveSpeaker] = useState<Speaker>(() => getLocalShadingSettings().speaker as Speaker);
  const [shadingTheme, setShadingThemeState] = useState<ShadingTheme>(() => {
    const s = getLocalShadingSettings();
    return SHADING_THEMES.find(t => t.key === s.theme) || SHADING_THEMES[0];
  });

  // مزامنة التظليل من السيرفر عند التحميل والتركيز
  useEffect(() => {
    const syncShading = async () => {
      const synced = await syncShadingFromServer();
      setShadingSettings(synced);
      setHideShading(synced.hidden);
      setShadingOpacity(synced.opacity);
      setActiveSpeaker(synced.speaker as Speaker);
      const theme = SHADING_THEMES.find(t => t.key === synced.theme) || SHADING_THEMES[0];
      setShadingThemeState(theme);
    };
    syncShading();
    const handler = () => syncShading();
    window.addEventListener("mushaf:sync_complete", handler);
    window.addEventListener("focus", handler);
    return () => {
      window.removeEventListener("mushaf:sync_complete", handler);
      window.removeEventListener("focus", handler);
    };
  }, []);

  const persistHideShading = useCallback((v: boolean) => {
    hideShadingRef.current = v;
    setHideShading(v);
    if (v) { setActiveAyahNum(-1); setActiveSurahNum(-1); }
    saveShadingToServer({ hidden: v });
  }, []);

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
  const [navTab, setNavTab] = useState<"surahs" | "bookmarks" | "boxes">("surahs");
  const [boxSearchQuery, setBoxSearchQuery] = useState("");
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
    const out: { number: number; name: string; pageIdx: number; surahIdx: number }[] = [];
    pages.forEach((p, pi) => p.surahs.forEach((s, si) => {
      if (!seen.has(s.number)) {
        seen.add(s.number);
        out.push({ number: s.number, name: s.name, pageIdx: pi, surahIdx: si });
      }
    }));
    return out;
  }, [pages]);
  const jumpToSurah = (pageIdx: number, surahIdx: number) => {
    let display = pageIdx;
    if (customPageOrder.length > 0) { const d = customPageOrder.indexOf(pageIdx); if (d >= 0) display = d; }
    setCurrentPage(display);
    setSelectedSurahIdx(surahIdx);
    setSurahListOpen(false);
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
    const q = boxSearchQuery.trim().toLowerCase();
    return allMushafBoxes.filter(
      (item) =>
        item.displayLabel.toLowerCase().includes(q) ||
        item.surahName.toLowerCase().includes(q) ||
        item.pageName.toLowerCase().includes(q) ||
        String(item.box.ayah).includes(q)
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
    setCurrentPage(display);
    setSelectedAyah(item.box.ayah);
    const surah = pages[item.pageIdx]?.surahs.find((s) => s.number === item.box.surah);
    if (surah) {
      const sIdx = pages[item.pageIdx]?.surahs.findIndex((s) => s.number === surah.number);
      if (sIdx !== -1) setSelectedSurahIdx(sIdx);
      playAyah(surah, item.box.ayah, playModeRef.current === "kids" ? "kids" : "teacher");
    }
    setSurahListOpen(false);
    toast({
      title: item.displayLabel,
      description: `${item.surahName} — ${item.pageName}`,
    });
  };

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

  // Offline States
  const [offlineStatus, setOfflineStatus] = useState<Record<number, boolean>>({});
  const [downloadProgress, setDownloadProgress] = useState<Record<number, number>>({});
  const [isDownloading, setIsDownloading] = useState<Record<number, boolean>>({});
  const [downloadErrors, setDownloadErrors] = useState<Record<number, string>>({});
  const [activeDownloadSurah, setActiveDownloadSurah] = useState<{ number: number; name: string; src?: string } | null>(null);
  const [activeDownloadProgressData, setActiveDownloadProgressData] = useState<SurahDownloadProgress | undefined>(undefined);
  const downloadAbortRef = useRef<AbortController | null>(null);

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
    checkCurrentPageOffline();
  }, [actualPage, checkCurrentPageOffline]);

  // Listen to download progress
  useEffect(() => {
    if (!isTauri()) return;
    const unsub = listenToDownloadProgress((payload) => {
      const { surah_number, progress, status } = payload;
      const rounded = Math.round(progress);
      setDownloadProgress(prev => ({ ...prev, [surah_number]: rounded }));
      
      if (activeDownloadSurah?.number === surah_number) {
        setActiveDownloadProgressData({
          progress: rounded,
          status,
          receivedBytes: payload.downloaded_bytes,
          totalBytes: payload.total_bytes,
        });
      }

      if (status === "completed") {
        setIsDownloading(prev => ({ ...prev, [surah_number]: false }));
        setOfflineStatus(prev => ({ ...prev, [surah_number]: true }));
      } else if (status === "error") {
        setIsDownloading(prev => ({ ...prev, [surah_number]: false }));
      } else if (status === "downloading") {
        setIsDownloading(prev => ({ ...prev, [surah_number]: true }));
      }
    });
    return () => unsub();
  }, [activeDownloadSurah]);

  const handleSurahDownload = useCallback(async (surah: { number: number; name: string; src?: string }) => {
    setActiveDownloadSurah(surah);
    if (offlineStatus[surah.number]) {
      setActiveDownloadProgressData({ progress: 100, status: "completed" });
      return;
    }
    if (isDownloading[surah.number]) return;

    setIsDownloading(prev => ({ ...prev, [surah.number]: true }));
    setDownloadProgress(prev => ({ ...prev, [surah.number]: 0 }));
    setDownloadErrors(prev => ({ ...prev, [surah.number]: "" }));
    setActiveDownloadProgressData({ progress: 0, status: "downloading" });
    downloadAbortRef.current = new AbortController();

    try {
      await downloadSurahOffline(
        surah.number,
        surah.src,
        (progressInfo) => {
          setDownloadProgress(prev => ({ ...prev, [surah.number]: progressInfo.progress }));
          setActiveDownloadProgressData(progressInfo);
          if (progressInfo.status === "completed") {
            setIsDownloading(prev => ({ ...prev, [surah.number]: false }));
            setOfflineStatus(prev => ({ ...prev, [surah.number]: true }));
          }
        },
        downloadAbortRef.current.signal
      );
    } catch (error) {
      setIsDownloading(prev => ({ ...prev, [surah.number]: false }));
      const msg = error instanceof Error ? error.message : "تعذر تنزيل الصوت";
      setDownloadErrors(prev => ({ ...prev, [surah.number]: msg }));
      setActiveDownloadProgressData({ progress: 0, status: "error", error: msg });
    }
  }, [isDownloading, offlineStatus]);

  // كشف ذكي استباقي: هل تتوفر تلاوة وترديد للأطفال في هذه السورة فعلياً؟
  const hasKidsRecitation = useCallback((surahNum: number): boolean => {
    try {
      // 1. فحص استوديو الربط والتوقيتات المحفوظة
      const savedTimings = getSavedTimings()[surahNum];
      const link = getSurahLink(surahNum);
      if (savedTimings?.kidsAudioUrl || link?.kidsUrl) return true;
      if (savedTimings?.kids && savedTimings.kids.length > 0) return true;
      if (savedTimings?.kidsStart !== undefined) return true;
    } catch { /* ignore */ }

    // 2. فحص شرائح التظليل الصوتية
    const segs = audioSegments[surahNum];
    if (segs && segs.some(s => s.speaker === "kids")) return true;

    // 3. فحص التوقيتات المدمجة من قاعدة البيانات
    const tm = AYAH_TIMINGS[surahNum];
    if (tm?.kids && tm.kids.length > 0) return true;
    if (tm?.kidsStart !== undefined) return true;

    // 4. السور المدمج بها تسجيل أطفال افتراضياً في التطبيق (جزء عم 78-114 وسورة الفاتحة 1)
    if (surahNum === 1 || surahNum >= 78) return true;

    return false;
  }, [audioSegments]);

  const resolveAudioSrc = useCallback(async (surah: SurahAudio, speaker: Speaker = "teacher") => {
    try {
      // 1. الأولوية القصوى للتوقيتات وروابط الصوت المحددة في استوديو الربط /sync-audio
      const savedTimings = getSavedTimings()[surah.number];
      const link = getSurahLink(surah.number);

      let syncAudioUrl = "";
      if (speaker === "kids") {
        syncAudioUrl = savedTimings?.kidsAudioUrl || link?.kidsUrl || "";
      } else {
        syncAudioUrl = savedTimings?.teacherAudioUrl || link?.teacherUrl || link?.audioUrl || "";
      }

      // روابط blob: المحفوظة من جلسة سابقة ميتة بعد إعادة تحميل الصفحة،
      // فتجاهلها ليعود التشغيل إلى صوت السورة الافتراضي بدل الفشل الكامل.
      if (syncAudioUrl.startsWith("blob:")) syncAudioUrl = "";

      // إذا وُجد صوت مخصص تم ضبطه في /sync-audio، تشغيله فوراً أو من الذاكرة المحلية
      if (syncAudioUrl) {
        const resolved = await resolvePlayableAudioUrl(surah.number, syncAudioUrl, speaker);
        if (resolved) return resolved;
        return syncAudioUrl;
      }

      // 2. تلاوة الطفل ملف منفصل عن المعلم: لا يجوز أبداً إرجاع ملف المعلم لوضع الطفل
      //    وإلا يُشغّل «الطفل» بصوت المعلم من موضع خاطئ.
      //    إن لم يوجد صوت طفل مخصص، نستخدم الصوت الافتراضي للسورة (من archive.org)
      if (speaker === "kids") {
        const kidsCustom = getCustomAudioUrl(surah.number, "kids");
        if (kidsCustom) return kidsCustom;
      }

      const defaultUrl = audioPath(surah.number, speaker) || surah.src;
      const resolved = await resolvePlayableAudioUrl(surah.number, defaultUrl, speaker);
      if (resolved) return resolved;
      return defaultUrl;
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
  const segmentEndGuardRef = useRef(false); // prevent double-fire from stopAt + onEnded
  const isHandlingSegmentEndRef = useRef(false);
  const isSeekingRef = useRef(false);
  // ── أجزاء الآية الطويلة: طابور تشغيل «معلم ← طفل» داخل الآية الواحدة ──
  const partQueueRef = useRef<PartStep[]>([]);
  const partBoxIndexRef = useRef<number | undefined>(undefined);
  const expectedStartTimeRef = useRef(0);
  const currentAyahStartRef = useRef(0);
  const sourceWatchdogRef = useRef<number | null>(null); // يمنع تجمّد الصوت (والتظليل) عند مصدر لا يستجيب
  const trackAliveRef = useRef(0); // آخر نبضة لحلقة متابعة الصوت — لإعادة تشغيلها إن توقفت
  const internalPauseRef = useRef(false); // guards against external pause listener firing on internal pauses
  const autoFollowRef = useRef(false); // true عندما يتغيّر الصفحة بسبب متابعة التشغيل لسورة ممتدّة على صفحتين (يمنع إيقاف الصوت)

  // ── تنظيف عناصر الصوت عند الخروج من المصحف ──
  // عنصر <audio> لا يتوقف تلقائياً عند إزالة المكوّن، فقد يبقى مقطع من صفحة/سورة سابقة يعمل
  // في الخلفية أو يتشغّل مع مصدر آخر (قائمة التلاوات). لذلك نُسجّل العنصر الرئيسي في منسّق
  // الصوت المشترك ثم نُوقفه ونُفرّغ موضعه عند إلغاء التركيب.
  useEffect(() => {
    const a1 = audioRef.current;
    if (a1) registerAudio("mushaf", a1);
    return () => {
      [a1, audioRef2.current].forEach((a) => {
        if (!a) return;
        try {
          a.pause();
          a.currentTime = 0;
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
    const link = getSurahLink(segment.surah);const configuredUrl = segment.speaker === "kids"
    ? (link?.kidsUrl || audioPath(segment.surah, "kids"))
    : (link?.teacherUrl || link?.audioUrl || "");

    const rawAudioUrl = configuredUrl || audioPath(segment.surah, segment.speaker);
    
    let audioUrl = rawAudioUrl;
    try {
      audioUrl = await resolvePlayableAudioUrl(segment.surah, rawAudioUrl);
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
    const r = () => setIsDesktop(window.innerWidth >= 1024);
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

  // تهيئة الروابط الافتراضية للسور عند تحميل التطبيق
  useEffect(() => {
    initDefaultLinks();
    syncLinksFromServer().catch(() => {});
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
    setSelectedSurahIdx(0);
    setSelectedAyah(-1);
    stopAtRef.current = null;
    currentRepeatRef.current = 0;
    setEditingPageName(false);
    clearAllHighlights();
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
    
    resolveAudioSrc(surah).then(src => {
      a.src = src; a.load();
      setActiveSurah(surah);
      setSelectedSurahIdx(surahIdx);
      a.addEventListener("loadedmetadata", () => {
        if (savedTime > 0 && savedTime < a.duration) {
          a.currentTime = savedTime;
          lastSavedTimeRef.current = savedTime;
        }
      }, { once: true });
    });
  }, [currentPage, resolveAudioSrc, actualPage]);



  const getActualAyahCount = useCallback((surahNumber: number, fallback: number) => {
    const pageBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
    const surahBoxes = pageBoxes.filter(b => b.surah === surahNumber);
    if (surahBoxes.length === 0) return fallback;
    return Math.max(...surahBoxes.map(b => b.ayah));
  }, []);

  const playAyah = useCallback(async (surah: SurahAudio, ayahNum: number, forceSpeaker?: Speaker, boxIndex?: number, partStep?: PartStep) => {
    const a = audioRef.current; if (!a) return;
    // صوت واحد فقط: إغلاق مشغل المقطع «من ← إلى» قبل تشغيل القارئ الأساسي
    if (rangePlayerOpenRef.current) {
      rangePlayerOpenRef.current = false;
      setRangePlayerOpen(false);
    }
    let sp: Speaker = forceSpeaker ?? (playModeRef.current === "kids" ? "kids" : "teacher");
    // فحص ذكي: إذا كانت السورة خارج جزء عم ولا تملك تسجيل أطفال، التبديل تلقائياً لصوت المعلم
    if (sp === "kids" && !hasKidsRecitation(surah.number)) {
      toast({
        title: "تلاوة المعلم المعتمدة",
        description: `تلاوة وترديد الأطفال متاحة في جزء عم وسورة الفاتحة. تم تشغيل صوت المعلم لسورة ${surah.name}.`,
      });
      sp = "teacher";
      setPlayMode("teacher");
      playModeRef.current = "teacher";
    }
    currentSpeakerRef.current = sp;
    setActiveSpeaker(sp);

    const targetSrc = await resolveAudioSrc(surah, sp);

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

    const sameSrc = a.src === targetSrc || (a.src && a.src.endsWith(surah.src.split("/").pop() || surah.src));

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
      const allBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
      const tgtIdx = boxIndex !== undefined ? boxIndex : allBoxes.findIndex(b => b.surah === surah.number && b.ayah === ayahNum);
      if (tgtIdx >= 0) {
        let ownerActual = -1, acc = 0;
        for (let pi = 0; pi < pages.length; pi++) {
          const len = getPageAyahBoxes(pages[pi].src).length;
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

    const startPlayback = () => {
      currentSpeakerRef.current = sp;
      setActiveSpeaker(sp);

      const timings = getSurahTimings(surah.number);
      const segments = timings?.segments || [];

      let startT = 0;
      let nextT = a.duration || 1e9;
      let foundTimingInBox = false;

      const pageBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
      const surahBoxes = pageBoxes.filter(b => b.surah === surah.number);
      const box = boxIndex !== undefined ? pageBoxes[boxIndex] : surahBoxes.find(b => b.ayah === ayahNum);

      // ── أجزاء الآية الطويلة: إن كانت الآية مقسومة، يُشغَّل كل جزء على حدة ──
      if (!partStep && box && box.parts && box.parts.length > 1) {
        const steps = partSequence(box, { kids: true }).filter(s => s.speaker === sp);
        if (steps.length > 1) {
          partQueueRef.current = steps.slice(1);
          partBoxIndexRef.current = boxIndex;
          currentSpeakerRef.current = steps[0].speaker;
          setActiveSpeaker(steps[0].speaker);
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
          if (sp === "teacher" && box.audioStart !== undefined) {
            startT = box.audioStart;
            // إذا كان للطفل توقيت بداية محدد في الصندوق نفسه، يقف المعلم عنده بالضبط
            if (box.kidsStart !== undefined && box.kidsStart > box.audioStart) {
              nextT = box.kidsStart;
            } else if (box.audioEnd !== undefined && box.audioEnd > box.audioStart) {
              nextT = box.audioEnd;
            }
            foundTimingInBox = true;
          } else if (sp === "kids") {
            if (box.kidsStart !== undefined && box.kidsEnd !== undefined) {
              // توقيت الطفل الصريح من الصندوق نفسه
              startT = box.kidsStart;
              nextT = box.kidsEnd;
              foundTimingInBox = true;
            } else if (box.audioStart !== undefined && box.audioEnd !== undefined && (box.audioEnd - box.audioStart) > 2) {
              // إذا كان مسجلاً بالكامل على الصندوق (معلم ثم طفل)، يبدأ الطفل من النصف الثاني
              const span = box.audioEnd - box.audioStart;
              startT = box.audioStart + span * 0.48;
              nextT = box.audioEnd;
              foundTimingInBox = true;
            }
          }
        }
      }

      // ── وضع الطفل: توقيت الطفل فقط (kids[] ← إزاحة قسم الطفل ← توزيع على ملف الطفل) ──
      if (sp === "kids" && !foundTimingInBox) {
        const idxK = ayahNum > 0 ? ayahNum - 1 : 0;
        const kidList = timings?.kids || [];
        const teachList = timings?.teacher || [];
        const durK = a.duration && isFinite(a.duration) && a.duration > 0 ? a.duration : 0;

        if (kidList[idxK] !== undefined) {
          startT = kidList[idxK];
          nextT = kidList[idxK + 1] !== undefined
            ? kidList[idxK + 1]
            : (durK > 0 ? durK : kidList[idxK] + 10);
          foundTimingInBox = true;
        } else if (timings?.kidsStart !== undefined && teachList[idxK] !== undefined) {
          // ملف واحد يحوي قسم المعلم كاملاً ثم قسم الطفل كاملاً (مثل الفاتحة): نُزيح بمقدار بداية قسم الطفل
          const t0 = teachList[0] ?? 0;
          const curT = teachList[idxK] ?? 0;
          startT = timings.kidsStart + (curT - t0);
          const nextTeacher = teachList[idxK + 1];
          nextT = nextTeacher !== undefined ? (timings.kidsStart + (nextTeacher - t0)) : (durK > 0 ? durK : startT + 10);
          foundTimingInBox = true;
        } else if (teachList[idxK] !== undefined) {
          // ملف التلقين المشترك: المعلم يتلو أولاً ثم يردد الطفل ثانياً (الطفل يبدأ من النصف الثاني للآية)
          const tStart = teachList[idxK];
          const tNext = teachList[idxK + 1] !== undefined ? teachList[idxK + 1] : (durK > 0 ? durK : tStart + 12);
          startT = tStart + (tNext - tStart) * 0.48;
          nextT = tNext;
          foundTimingInBox = true;
        } else if (durK > 0) {
          // توزيع متساوٍ على مدة الملف (الطفل يأخذ النصف الثاني من مدة الآية)
          const total = surah.ayahCount || 1;
          const ayahDur = durK / total;
          startT = idxK * ayahDur + (ayahDur * 0.48);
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
      // سرعة التلاوة المحفوظة تُعاد على كل مصدر جديد (load() يصفرها إلى 1)
      a.playbackRate = playbackSpeedRef.current;
      try {
        a.preservesPitch = true;
      } catch {
        /* ignore */
      }
      // ضبط stopAtRef دائماً على نهاية المقطع (nextT) لضمان إيقاف أو انتقال الصوت فور انتهاء تلاوة المتحدث المختار
      // وبذلك لا يتسرب الصوت أبداً إلى المتحدث الآخر (عدم تشغيل الأطفال بعد المعلم، أو العكس)
      stopAtRef.current = nextT;
      isSeekingRef.current = true;
      expectedStartTimeRef.current = startT;
      a.currentTime = startT;
      highlightAyah(surah.number, ayahNum, sp, boxIndex);
      
      a.play().then(() => {
        setIsPlaying(true);
        setNeedsTap(false);
        updateMediaSession({
          title: `سورة ${surah.name} - آية ${ayahNum}`,
          artist: "القرآن الكريم",
          album: "المصحف المرتل برواية ورش",
          onPlay: () => { const aud = audioRef.current; if (aud) aud.play().catch(() => {}); },
          onPause: () => { const aud = audioRef.current; if (aud) aud.pause(); },
        });
        setMediaPlaybackState("playing");
        // ضمان إعادة تشغيل حلقة التتبع لكل مقطع جديد (تكرار/طفل/آية تالية)
        if (requestRef.current) cancelAnimationFrame(requestRef.current);
        requestRef.current = requestAnimationFrame(trackAudio);
      }).catch((err: unknown) => {
        setIsPlaying(false);
        // سياسة المتصفح: التشغيل التلقائي يحتاج لمسة أولى — نُظهر زر التشغيل نابضاً
        if ((err as { name?: string } | null)?.name === "NotAllowedError") {
          setNeedsTap(true);
          setHudOpen(true);
        }
        console.warn("تعذّر تشغيل الصوت:", err);
      });
    };

    // حارِس تعليق المصدر: بعض المصادر (HuggingFace) قد تبقى "قيد التحميل" بلا نهاية فلا يصل
    // حدث loadedmetadata، فيتجمّد الصوت ومعها التظليل. ننتقل تلقائياً للمصادر البديلة.
    if (sourceWatchdogRef.current) {
      window.clearTimeout(sourceWatchdogRef.current);
      sourceWatchdogRef.current = null;
    }
    const sourceChain = [targetSrc, getFallbackAudioUrl(surah.number), getArchiveGatewayAudioUrl(surah.number)]
      .filter((u, i, arr) => !!u && arr.indexOf(u) === i);
    let sourceIdx = Math.max(0, sourceChain.indexOf(targetSrc));

    const armWatchdog = () => {
      if (sourceWatchdogRef.current) window.clearTimeout(sourceWatchdogRef.current);
      sourceWatchdogRef.current = window.setTimeout(() => {
        const el = audioRef.current;
        if (!el || el.readyState >= 1) return; // وصلت البيانات — لا حاجة للبديل
        const nextIdx = sourceIdx + 1;
        if (nextIdx >= sourceChain.length) return; // لا بديل متبقٍ
        sourceIdx = nextIdx;
        const nextUrl = sourceChain[nextIdx];
        if (nextUrl.includes("archive.org")) reportHuggingFaceFailure();
        el.src = nextUrl;
        el.load();
        armWatchdog();
      }, 6000);
    };

    const clearWatchdog = () => {
      if (sourceWatchdogRef.current) {
        window.clearTimeout(sourceWatchdogRef.current);
        sourceWatchdogRef.current = null;
      }
    };

    if (!sameSrc) {
      a.src = targetSrc;
      a.load();
      a.addEventListener("loadedmetadata", startPlayback, { once: true });
      armWatchdog();
    } else {
      if (a.duration > 0) startPlayback();
      else {
        a.addEventListener("loadedmetadata", startPlayback, { once: true });
        // مصدر لم يجهز بعد (قد يكون تجمّد من نقرة سابقة) → حاول البديل
        if (a.readyState < 1) armWatchdog();
      }
    }

    // أوقف الحارِس متى ما بدأ التشغيل فعلياً
    if (sourceWatchdogRef.current) {
      const stopWatchdog = () => clearWatchdog();
      a.addEventListener("playing", stopWatchdog, { once: true });
      a.addEventListener("loadedmetadata", stopWatchdog, { once: true });
    }
  }, [actualPage, resolveAudioSrc, isShuffled, shuffledPageOrder, customPageOrder]);

  const advanceSurah = useCallback((sp: Speaker) => {
    if (!activeSurah) return;

    // 1) الانتقال للسورة التالية داخل نفس الصفحة
    const page = pages[actualPage];
    const surahIdx = page.surahs.findIndex(s => s.number === activeSurah.number);
    if (surahIdx >= 0 && surahIdx < page.surahs.length - 1) {
      const nextSurah = page.surahs[surahIdx + 1];
      setSelectedSurahIdx(surahIdx + 1);
      
      const pageBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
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

    const allBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
    const nextBoxes = allBoxes.filter(b => b.surah === nextSurah.number).sort((a, b) => a.ayah - b.ayah);
    const firstAyah = nextBoxes[0]?.ayah ?? 1;
    const firstBoxIndex = nextBoxes.length > 0 ? allBoxes.indexOf(nextBoxes[0]) : undefined;

    setSelectedAyah(firstAyah);
    // تأخير قصير حتى يُحدَّث src الصوت للصفحة الجديدة قبل التشغيل
    window.setTimeout(() => {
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

    const timings = getSavedTimings()[activeSurah.number];
    // كشف صوت الطفل من مصدرين: التوقيتات المحفوظة + صناديق المعايرة
    const boxHasKids = pages
      .flatMap(p => getPageAyahBoxes(p.src))
      .some(b => b.surah === activeSurah.number && b.ayah === currentAyahRef.current
        && b.kidsStart !== undefined && b.kidsEnd !== undefined);
    const hasKids = boxHasKids || timings?.segments?.some(s => s.speaker === "kids") || timings?.kidsStart !== undefined;

    const advanceToNextSegment = (sp: Speaker) => {
      const pageBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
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
  }, [activeSurah, playAyah, actualPage, advanceSurah, clearAllHighlights]);

  const trackAudio = useCallback(() => {
    trackAliveRef.current = performance.now();
    const a = audioRef.current;
    if (!a || !activeSurah) return;

    if (a.seeking) {
      if (!a.paused) requestRef.current = requestAnimationFrame(trackAudio);
      return;
    }
    if (isSeekingRef.current) {
      if (Math.abs(a.currentTime - expectedStartTimeRef.current) < 0.35 || a.currentTime >= expectedStartTimeRef.current) {
        isSeekingRef.current = false;
      } else {
        if (!a.paused) requestRef.current = requestAnimationFrame(trackAudio);
        return;
      }
    }

    if (stopAtRef.current !== null && a.currentTime >= stopAtRef.current - 0.05) {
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
          expectedStartTimeRef.current = currentAyahStartRef.current;
          a.currentTime = currentAyahStartRef.current;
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

    const pageBoxes = pages.flatMap(p => getPageAyahBoxes(p.src));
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
          if (kidList[idx] !== undefined) {
            kStart = kidList[idx];
            kEnd = kidList[idx + 1] !== undefined ? kidList[idx + 1] : (a.duration || kidList[idx] + 10);
          } else if (kTimings?.kidsStart !== undefined && teachList[idx] !== undefined) {
            kStart = teachList[idx] + kidsSectionOffset;
            kEnd = (teachList[idx + 1] !== undefined ? teachList[idx + 1] : (a.duration || (teachList[idx] + 10))) + kidsSectionOffset;
          } else if (a.duration && isFinite(a.duration) && a.duration > 0) {
            // لا توقيت للطفل: توزيع متساوٍ على مدة ملف الطفل ليبقى التظليل تابعاً للصوت
            const totalAyahs = activeSurah.ayahCount || 1;
            const ayahDur = a.duration / totalAyahs;
            kStart = idx * ayahDur;
            kEnd = Math.min(a.duration, (idx + 1) * ayahDur);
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
          if (currentAyahRef.current !== -1) {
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

    if (!a.paused) {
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
      // ⚡ لا حاجة لإحياء الحلقة والنافذة مخفية (لا أحد يرى التظليل)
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
  // ⚡ توفير الموارد: عندما تكون النافذة مخفية (شاشة مقفلة أثناء الاستماع) لا نحدّث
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


  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(() => getReaderPrefs().speed);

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
      // ⚡ لا نحدّث حالة الواجهة والنافذة مخفية (الاستماع والشاشة مقفلة)
      if (!document.hidden) setAudioTime(a.currentTime);
    };
    const onVis = () => {
      if (!document.hidden) setAudioTime(a.currentTime);
    };
    const onLoaded = () => setAudioDuration(a.duration || 0);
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
  }, [audioRef]);

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    playbackSpeedRef.current = speed;
    saveReaderPrefs({ speed });
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
      try {
        audioRef.current.preservesPitch = true;
      } catch {
        /* ignore */
      }
    }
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
    let i = 0;
    while (i < displayPageNumbers.length) {
      const n = displayPageNumbers[i];
      const n2 = displayPageNumbers[i + 1];
      const pairable =
        n !== Number.MAX_SAFE_INTEGER && n > 1 && n % 2 === 0 && n2 === n + 1;
      if (pairable) {
        out.push([i, i + 1]);
        i += 2;
      } else {
        out.push([i]);
        i += 1;
      }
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

  // 🛡️ ضمان ظهور الصفحة: كثير من المتصفحات تُكمل تحميل الصورة من الكاش قبل ربط onLoad،
  // فلا يُستدعى الحدث أبداً وتبقى الصفحة شفافة. نتحقّق من جاهزية كل صورة معروضة دورياً
  // هنا بدل الاعتماد على onLoad وحده.
  useEffect(() => {
    let stopped = false;
    const check = () => {
      if (stopped) return;
      const imgs = document.querySelectorAll<HTMLImageElement>("img.mushaf-page-img[data-page-src]");
      imgs.forEach((img) => {
        const key = img.dataset.pageSrc;
        if (key && img.complete && img.naturalWidth > 0) markLoaded(key);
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
  }, [markLoaded, visiblePages]);

  // ── مقاس الصفحة المعروضة: يُحسب من المساحة الحقيقية حتى تظهر الصفحتان معاً دائماً (حاسوب) ──
  const pageRatio = PAGE_IMAGE_SIZE.width / PAGE_IMAGE_SIZE.height;
  const pagesShown = Math.max(visiblePages.length, 1);
  const pageGap = isDesktop && pagesShown > 1 ? 12 : 0;
  const availWidth = Math.max(0, stage.w - pageGap * (pagesShown - 1));
  const fittedWidth = stage.w > 0 ? Math.min(availWidth / pagesShown, stage.h * pageRatio) : 0;
  const fittedHeight = fittedWidth > 0 ? fittedWidth / pageRatio : 0;

  const allBoxes = useMemo(() => pages.flatMap(p => getPageAyahBoxes(p.src)), [pages]);
  // بداية فهرس مربعات كل صفحة داخل القائمة الشاملة — يُحسب حسابياً لأن getPageAyahBoxes
  // تُنشئ كائنات جديدة في كل نداء فلا تصلح المقارنة بالهوية (indexOf) لمطابقة التظليل بالصوت.
  const pageBoxStart = useMemo(() => {
    const map = new Map<string, number>();
    let acc = 0;
    for (const p of pages) {
      map.set(p.src, acc);
      acc += getPageAyahBoxes(p.src).length;
    }
    return map;
  }, [pages]);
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
    const cur = currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1);
    if (cur < total) {
      currentRepeatRef.current = 0;
      playAyah(s, cur + 1, playModeRef.current === "kids" ? "kids" : "teacher");
    } else {
      advanceSurah(playModeRef.current === "kids" ? "kids" : "teacher");
    }
  }, [activeSurah, selectedSurah, currentPageSurahs, visiblePages, selectedAyah, playAyah, advanceSurah]);

  const playPrevAyah = useCallback(() => {
    const s = activeSurah || selectedSurah || currentPageSurahs[0];
    if (!s) return;
    const cur = currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1);
    if (cur > 1) {
      currentRepeatRef.current = 0;
      playAyah(s, cur - 1, playModeRef.current === "kids" ? "kids" : "teacher");
    }
  }, [activeSurah, selectedSurah, currentPageSurahs, selectedAyah, playAyah]);

  const handleSwitchSpeaker = useCallback((targetMode: "teacher" | "kids") => {
    if (isSimultaneousPlaying) { stopSimultaneous(); }
    const s = activeSurah || selectedSurah || currentPageSurahs[0];

    // فحص استباقي لمنع تشغيل تلاوة الأطفال لسور لا تملك تسجيلاً لهم (خارج جزء عم والفاتحة)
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
    setActiveSpeaker(targetMode);
    currentSpeakerRef.current = targetMode;
    saveShadingToServer({ speaker: targetMode }).catch(() => {});

    toast({
      title: targetMode === "teacher" ? "صوت المعلم وحده" : "صوت الطفل وحده",
      description: targetMode === "teacher"
        ? "تشغيل صوت الشيخ المعلم فقط مع التظليل الخاص به"
        : "تشغيل صوت الطفل فقط مع التظليل الخاص به",
    });

    if (!s) return;

    const curAyah = currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1);
    currentRepeatRef.current = 0;
    playAyah(s, curAyah, targetMode, currentBoxIndexRef.current >= 0 ? currentBoxIndexRef.current : undefined);
  }, [activeSurah, selectedSurah, currentPageSurahs, selectedAyah, playAyah, setPlayMode, isSimultaneousPlaying, stopSimultaneous, hasKidsRecitation]);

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
          : (selectedAyah > 0 ? selectedAyah : (surahBoxes[0]?.ayah ?? 1));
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

    const targetSrc = await resolveAudioSrc(surah);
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

  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] flex-col bg-background overflow-hidden select-none">
      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          stopSimultaneous();
          if (segmentEndGuardRef.current) {
            segmentEndGuardRef.current = false;
            return;
          }
          if (continuousPlayRef.current) {
            advanceSurah(playModeRef.current === "kids" ? "kids" : "teacher");
          } else {
            setIsPlaying(false);
          }
        }}
        onSeeked={() => {
          isSeekingRef.current = false;
        }}
        onError={() => {
          const audio = audioRef.current;
          if (!selectedSurah || !audio) return;
          const failedUrl = audio.currentSrc || audio.src;
          if (failedUrl.includes("huggingface.co")) reportHuggingFaceFailure();
          const fallbacks = [getFallbackAudioUrl(selectedSurah.number), getArchiveGatewayAudioUrl(selectedSurah.number)];
          const next = failedUrl.includes("huggingface.co")
            ? fallbacks[0]
            : failedUrl.includes("ia803201.us.archive.org")
              ? fallbacks[1]
              : undefined;
          if (!next) return;
          audio.src = next;
          audio.load();
          audio.play().catch(() => {});
        }}
      />
      {/* Second audio for simultaneous teacher+kids playback */}
      <audio 
        ref={audioRef2} 
        onPlay={() => setIsSimultaneousPlaying(true)}
        onPause={() => setIsSimultaneousPlaying(false)}
      />

      {/* Main content area: mushaf + optional split panel
          flex-1 + min-h-0 = يأخذ كل المساحة المتبقية بعد الشريط السفلي وحده،
          فلا تتداخل أزرار التحكم مع صفحة المصحف إطلاقاً. */}
      <div className="flex min-h-0 w-full flex-1" dir="rtl">
        {/* Mushaf pages area */}
        <div 
         className={`flex h-full transition-all duration-300 ${isSplitView ? 'w-[60%]' : 'w-full'}`}
          onTouchStart={handleTouchStart} 
          onTouchEnd={handleTouchEnd}
          onClick={() => {
            if (immersive) setHudOpen((v) => !v);
            if (ayahActionBox) setAyahActionBox(null);
          }}
        >
          {/* Single page wrapper — centered & hugging the page on desktop */}
          <div ref={stageRef} className={`flex h-full w-full justify-center ${isDesktop ? 'px-1.5 py-1' : ''}`}>
            {/* ظرف المجموعة: يُحرَّك كلياً عند قلب الصفحة (صفحة أو صفحتان معاً) */}
            <div
              key={turnKey}
              style={{ gap: `${pageGap}px` }}
             className={`mushaf-page-turn relative flex h-full justify-center ${turning ? (turnDir === 1 ? 'mushaf-page-turn--next' : 'mushaf-page-turn--prev') : ''} ${isDesktop ? 'rounded-lg overflow-hidden ring-1 ring-black/5' : 'w-full'}`}
            >
              {/* كعب الكتاب بين الصفحتين في الحاسوب */}
              {isDesktop && visiblePages.length > 1 && (
                <div
                  aria-hidden
                 className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-8 -translate-x-1/2 bg-gradient-to-r from-transparent via-black/25 to-transparent"
                />
              )}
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
            <div key={page.src} className="relative flex h-full min-w-0 items-center justify-center overflow-hidden bg-background">
              <div
               className={`relative ${isDesktop ? 'shadow-none' : 'shadow-xl'}`}
                style={
                  fittedWidth > 0
                    ? { width: `${fittedWidth}px`, height: `${fittedHeight}px` }
                    : { aspectRatio: `${PAGE_IMAGE_SIZE.width}/${PAGE_IMAGE_SIZE.height}`, height: '100%', maxWidth: '100%' }
                }
              >
                <img src={imgSrcFor(page.src)} alt={page.name}
                  data-page-src={page.src}
                  // نخفض أولوية بقية الصور فقط، مع تمرير الخاصية بحروف صغيرة لمنع تحذير React
                  {...(idx === 0 ? { fetchpriority: "high" } : {})}
                 className={`mushaf-page-img absolute inset-0 w-full h-full object-contain select-none transition-opacity duration-200 ${loadedImgs.has(page.src) ? "opacity-100" : "opacity-0"}`}
                  draggable={false} decoding="async" referrerPolicy="no-referrer"
                  ref={(el) => {
                    if (el && el.complete && el.naturalWidth > 0 && !loadedImgs.has(page.src)) {
                      markLoaded(page.src);
                    }
                  }}
                  onLoad={() => markLoaded(page.src)}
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
                  }} />
                {/* بلا شاشة تحميل: تُكشف الصفحة عند جاهزيتها فقط */}
                {loadedImgs.has(page.src) && !hideShading && (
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
                  {getPageAyahBoxes(page.src).map((box, i) => {
                    const globalBoxIdx = (pageBoxStart.get(page.src) ?? 0) + i;
                    const hasSpecificBox = activeBoxIndex >= 0;
                    const isBoxMatch = hasSpecificBox && activeBoxIndex === globalBoxIdx;
                    const isAyahMatch = activeSurahNum === box.surah && activeAyahNum === box.ayah;

                    // تزامن الشرائط المزدوجة: كل صندوق يحمل رقم الآية النشط يُظلَّل معاً
                    // (آية موزّعة على أكثر من سطر أو شريطين) فلا يحدث أي اختلاف بين اللوحات.
                    const isAct = isAyahMatch || isBoxMatch;

                    // التظليل اليدوي بالاختيار لا يظهر أبداً أثناء تشغيل الصوت (يمنع أي تداخل بين سورتين أو تظليلتين كلياً)
                    const isActionTarget = ayahActionBox?.surah.number === box.surah && ayahActionBox?.ayah === box.ayah;
                    const isSelected = (!isPlaying && activeAyahNum <= 0 && selectedSurah?.number === box.surah && selectedAyah === box.ayah) || isActionTarget;
                    if (!isAct && !isSelected) return null;
                    const currentColor = activeSpeaker === "kids"
                      ? (shadingSettings.kidsColor || "#0ea5e9")
                      : (shadingSettings.teacherColor || "#f59e0b");
                    const actStyle = getAyahShadingStyle(currentColor, shadingOpacity);
                    const selectedFill = isActionTarget ? hexToRgba("#f59e0b", 0.35) : hexToRgba(currentColor, 0.22);
                    const selectedStroke = isActionTarget ? "#f59e0b" : hexToRgba(currentColor, 0.65);
                    return (
                      <rect
                        key={`ayah-rect-${box.surah}-${box.ayah}-${globalBoxIdx >= 0 ? globalBoxIdx : i}`}
                        className={`ayah-highlight-smooth ${isAct ? "ayah-current" : ""} ${isSelected ? "ayah-selected" : ""} ${isActionTarget ? "animate-pulse" : ""}`}
                        x={box.x} y={box.y} width={box.width} height={box.height} rx="20" ry="16"
                        fill={isAct ? actStyle.fill : selectedFill}
                        stroke={isAct ? actStyle.stroke : selectedStroke}
                        strokeWidth={isAct ? 3.5 : isActionTarget ? 3.5 : 2.5}
                        opacity={isAct ? Math.min(1, shadingOpacity + 0.15) : shadingOpacity}
                        filter={isAct ? "url(#ayah-glow-filter)" : "none"}
                        style={{
                          "--ayah-glow": actStyle.glow,
                        } as React.CSSProperties}
                      />
                    );
                  })}
                </svg>
                )}

                <div className="absolute inset-0">
                  {getPageAyahBoxes(page.src).map((box, i) => {
                    const surah = page.surahs.find((s) => s.number === box.surah);
                    if (!surah) return null;
                    return (
                      <button
                        key={`${box.surah}-${box.ayah}-tap-${i}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const sIdx = currentPageSurahs.findIndex(s => s.number === surah.number);
                          if (sIdx !== -1) setSelectedSurahIdx(sIdx);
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
                          left: `${(box.x / PAGE_IMAGE_SIZE.width) * 100}%`, top: `${(box.y / PAGE_IMAGE_SIZE.height) * 100}%`,
                          width: `${(box.width / PAGE_IMAGE_SIZE.width) * 100}%`, height: `${(box.height / PAGE_IMAGE_SIZE.height) * 100}%`,
                        }}
                        aria-label={`${surah.name} - آية ${box.ayah}`}
                      />
                    );
                  })}
                </div>

                {/* ── نافذة إجراءات الآية المنبثقة: تشغيل من آية إلى آية، إيقاف، تعيين ── */}
                {ayahActionBox && ayahActionBox.pageSrc === page.src && (
                  <div
                    className="absolute z-50 pointer-events-auto transition-all duration-200 animate-scale-in"
                    style={{
                      left: `${Math.min(80, Math.max(20, ((ayahActionBox.box.x + ayahActionBox.box.width / 2) / PAGE_IMAGE_SIZE.width) * 100))}%`,
                      top: `${(ayahActionBox.box.y / PAGE_IMAGE_SIZE.height) > 0.32
                        ? ((ayahActionBox.box.y / PAGE_IMAGE_SIZE.height) * 100) - 1.5
                        : (((ayahActionBox.box.y + ayahActionBox.box.height) / PAGE_IMAGE_SIZE.height) * 100) + 1.5}%`,
                      transform: (ayahActionBox.box.y / PAGE_IMAGE_SIZE.height) > 0.32
                        ? "translate(-50%, -100%)"
                        : "translate(-50%, 0)",
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-col gap-2 p-2.5 rounded-2xl bg-stone-900/95 dark:bg-[#121815]/95 border border-amber-500/40 text-stone-100 shadow-2xl backdrop-blur-xl ring-1 ring-black/40 min-w-[270px] max-w-[340px] text-right" dir="rtl">
                      {/* رأس البطاقة: اسم السورة ورقم الآية */}
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                          <span className="font-amiri font-bold text-sm text-amber-300">
                            {ayahActionBox.surah.name} : الآية {ayahActionBox.ayah}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAyahActionBox(null)}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-stone-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                          title="إغلاق"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* الصف الأول: زر الإيقاف / التشغيل السريع + تشغيل من آية إلى آية */}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        {/* زر صغير للإيقاف أو التشغيل للآية */}
                        {isPlaying && (activeAyahNum === ayahActionBox.ayah || currentAyahRef.current === ayahActionBox.ayah) ? (
                          <button
                            type="button"
                            onClick={() => {
                              audioRef.current?.pause();
                              setIsPlaying(false);
                              toast({ title: "إيقاف التلاوة", description: `تم إيقاف تلاوة الآية ${ayahActionBox.ayah}` });
                            }}
                            className="flex-1 py-1.5 px-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer"
                            title="إيقاف تلاوة الآية الحالية"
                          >
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span>إيقاف للآية</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              currentRepeatRef.current = 0;
                              if (isSimultaneousPlaying) stopSimultaneous();
                              playAyah(ayahActionBox.surah, ayahActionBox.ayah, playModeRef.current === "kids" ? "kids" : "teacher", ayahActionBox.globalIdx);
                              setAyahActionBox(null);
                              // عند بدء العمل اجعل يعرض صفحة كاملة عبر طي المشغل
                              setDockCollapsed(true);
                            }}
                            className="flex-1 py-1.5 px-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 hover:brightness-110 text-xs font-black flex items-center justify-center gap-1.5 transition-all active:scale-95 shadow-md shadow-amber-500/20 cursor-pointer"
                            title="تشغيل هذه الآية"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>تشغيل الآية</span>
                          </button>
                        )}

                        {/* تشغيل من آية إلى آية */}
                        <button
                          type="button"
                          onClick={() => {
                            audioRef.current?.pause();
                            setIsPlaying(false);
                            const sIdx = currentPageSurahs.findIndex(s => s.number === ayahActionBox.surah.number);
                            if (sIdx !== -1) setSelectedSurahIdx(sIdx);
                            setSelectedAyah(ayahActionBox.ayah);
                            setActiveSurah(ayahActionBox.surah);
                            setRangePlayerOpen(true);
                            setAyahActionBox(null);
                          }}
                          className="flex-1 py-1.5 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 shadow-sm cursor-pointer"
                          title="تشغيل نطاق محدد من آية إلى آية"
                        >
                          <Layers className="w-3.5 h-3.5 text-amber-400" />
                          <span>من ← إلى</span>
                        </button>
                      </div>

                      {/* الصف الثاني: أزرار التعيين السريعة للمدى (تعيين كبداية أو كنهاية) */}
                      <div className="flex items-center gap-1.5 pt-0.5 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            const surahTotal = ayahActionBox.surah.ayahCount || 7;
                            const currentTo = playRange?.surah === ayahActionBox.surah.number
                              ? Math.max(ayahActionBox.ayah, playRange.to)
                              : Math.min(surahTotal, ayahActionBox.ayah + 3);
                            const newRng = { surah: ayahActionBox.surah.number, from: ayahActionBox.ayah, to: currentTo };
                            setPlayRange(newRng);
                            playRangeRef.current = newRng;
                            saveReaderPrefs({ range: newRng });
                            toast({
                              title: "تم تعيين بداية المدى",
                              description: `المدى: من آية ${ayahActionBox.ayah} إلى ${currentTo}`,
                            });
                            setAyahActionBox(null);
                          }}
                          className="flex-1 py-1.5 px-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-[11px] font-bold flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                          title="تعيين هذه الآية كبداية للمدى"
                        >
                          <BookmarkCheck className="w-3 h-3 text-sky-400" />
                          <span>تعيين كبداية</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const currentFrom = playRange?.surah === ayahActionBox.surah.number
                              ? Math.min(ayahActionBox.ayah, playRange.from)
                              : 1;
                            const newRng = { surah: ayahActionBox.surah.number, from: currentFrom, to: ayahActionBox.ayah };
                            setPlayRange(newRng);
                            playRangeRef.current = newRng;
                            saveReaderPrefs({ range: newRng });
                            toast({
                              title: "تم تعيين نهاية المدى",
                              description: `المدى: من آية ${currentFrom} إلى ${ayahActionBox.ayah}`,
                            });
                            setAyahActionBox(null);
                          }}
                          className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                          title="تعيين هذه الآية كنهاية للمدى"
                        >
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>تعيين كنهاية</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
            </div>
          </div>
        </div>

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

      {/* ── الشريط السفلي الموحّد (dock): قمرة تحكم عائمة وفاخرة بتصميم إسلامي حديث ── */}
      <div
        className={`absolute bottom-0 inset-x-0 z-40 px-2 sm:px-4 pt-1 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] pointer-events-none transition-all duration-300 ${immersive ? "hidden" : ""}`}
        dir="rtl"
      >
        <div className="mx-auto w-full max-w-3xl rounded-3xl border border-amber-500/30 bg-white/95 dark:bg-[#121815]/95 backdrop-blur-2xl shadow-2xl shadow-black/15 dark:shadow-black/60 overflow-hidden transition-all duration-300 pointer-events-auto">
          
          {/* ── القسم الأول: مشغل التلاوة الصوتي الأساسي ── */}
          {!controlsOpen && !rangePlayerOpen && !dockCollapsed && (
            <div className="p-2.5 sm:p-3 space-y-2.5 animate-slide-up-short">
              <div className="flex flex-col md:flex-row items-center justify-between gap-2.5">
                
                {/* 1. معلومات السورة والآية الحالية */}
                <div className="flex items-center gap-2.5 min-w-0 w-full md:w-auto justify-between md:justify-start">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border transition-all ${
                      activeSpeaker === "kids"
                        ? "bg-gradient-to-br from-sky-400/20 to-sky-600/30 border-sky-400/40 text-sky-600 dark:text-sky-300 shadow-sm"
                        : "bg-gradient-to-br from-amber-400/20 to-amber-600/30 border-amber-400/40 text-amber-600 dark:text-amber-300 shadow-sm"
                    }`}>
                      {isPlaying ? (
                        <div className="flex items-center gap-[2.5px] h-4">
                          {[0, 1, 2].map((i) => (
                            <span
                              key={i}
                              className={`w-[2.5px] rounded-full animate-wave ${activeSpeaker === "kids" ? "bg-sky-500" : "bg-amber-500"}`}
                              style={{ animationDelay: `${i * 0.15}s` }}
                            />
                          ))}
                        </div>
                      ) : (
                        <Headphones className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                      )}
                    </div>
                    
                    <div className="flex flex-col min-w-0 text-right">
                      <span className="font-amiri font-black text-sm sm:text-base text-stone-900 dark:text-stone-100 truncate">
                        {activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "القرآن الكريم"}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 truncate">
                          {currentBoxLabelRef.current || `﴿ الآية ${currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1)} ﴾`}
                        </span>

                        {/* زر صغير للإيقاف السريع للآية الحالية */}
                        {isPlaying && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              audioRef.current?.pause();
                              setIsPlaying(false);
                              toast({ title: "إيقاف التلاوة", description: "تم إيقاف تلاوة الآية الحالية" });
                            }}
                            className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[10px] font-bold flex items-center gap-1 hover:bg-rose-500/25 active:scale-95 transition-all cursor-pointer"
                            title="إيقاف تلاوة الآية الحالية"
                          >
                            <Square className="w-2.5 h-2.5 fill-current" />
                            <span>إيقاف للآية</span>
                          </button>
                        )}

                        {/* زر صغير للتعيين السريع للآية الحالية */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const targetSurah = activeSurah || selectedSurah || currentPageSurahs[0];
                            const curAyah = currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1);
                            if (targetSurah) {
                              const newRng = { surah: targetSurah.number, from: curAyah, to: Math.min(targetSurah.ayahCount || 7, curAyah + 3) };
                              setPlayRange(newRng);
                              playRangeRef.current = newRng;
                              saveReaderPrefs({ range: newRng });
                              toast({ title: "تم التعيين", description: `تم تعيين الآية ${curAyah} كبداية للمدى` });
                            }
                          }}
                          className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold flex items-center gap-1 hover:bg-amber-500/25 active:scale-95 transition-all cursor-pointer"
                          title="تعيين الآية الحالية كبداية للمدى"
                        >
                          <BookmarkCheck className="w-2.5 h-2.5" />
                          <span>تعيين</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* شارة حالة الصوت الحالية على الشاشات الصغيرة */}
                  <span className={`md:hidden text-[10px] font-black px-2.5 py-1 rounded-full border ${
                    playMode === "kids"
                      ? "bg-sky-500/15 border-sky-500/30 text-sky-600 dark:text-sky-300"
                      : "bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-300"
                  }`}>
                    {playMode === "kids" ? "الطفل وحده" : "المعلم وحده"}
                  </span>
                </div>

                {/* 2. اختيار المتحدث المباشر: المعلم وحده / الطفل وحده (تصميم مجزّأ فاخر) */}
                <div className="flex items-center p-1 rounded-2xl bg-stone-100 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 shrink-0 w-full md:w-auto justify-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSwitchSpeaker("teacher");
                    }}
                    className={`flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer active:scale-95 ${
                      playMode === "teacher"
                        ? "bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 shadow-md shadow-amber-500/25 ring-1 ring-amber-400"
                        : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-black/5 dark:hover:bg-white/5"
                    }`}
                    title="تشغيل صوت الشيخ المعلم وحده مع التوقيت والتظليل الخاص به"
                  >
                    <GraduationCap className="w-4 h-4" />
                    <span>المعلم وحده</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSwitchSpeaker("kids");
                    }}
                    className={`flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer active:scale-95 ${
                      playMode === "kids"
                        ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/25 ring-1 ring-sky-400"
                        : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-black/5 dark:hover:bg-white/5"
                    }`}
                    title={
                      hasKidsRecitation((activeSurah || selectedSurah || currentPageSurahs[0])?.number ?? 1)
                        ? "تشغيل صوت الطفل وحده مع التوقيت والتظليل الخاص به"
                        : "تلاوة وترديد الأطفال متاحة في سور جزء عم وسورة الفاتحة"
                    }
                  >
                    <Baby className="w-4 h-4" />
                    <span>الطفل وحده</span>
                    {!hasKidsRecitation((activeSurah || selectedSurah || currentPageSurahs[0])?.number ?? 1) && (
                      <span className="text-[9px] px-1 py-0.5 rounded-md bg-amber-500/15 text-amber-500 border border-amber-500/30">
                        جزء عم
                      </span>
                    )}
                  </button>
                </div>

                {/* 3. مجموعة أزرار التحكم بالتشغيل */}
                <div className="flex items-center gap-1.5 shrink-0 justify-center w-full md:w-auto">
                  {/* الآية السابقة */}
                  <button
                    type="button"
                    onClick={playPrevAyah}
                    aria-label="الآية السابقة"
                    title="الآية السابقة"
                    className="w-9 h-9 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 flex items-center justify-center transition-transform active:scale-90 cursor-pointer shadow-xs"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>

                  {/* زر التشغيل / الإيقاف المؤقت الرئيسي مع هالة متألقة */}
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                    className={`w-11 h-11 rounded-full flex items-center justify-center shadow-lg transition-all active:scale-90 cursor-pointer ${
                      isPlaying
                        ? (activeSpeaker === "kids"
                            ? "bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-sky-500/35 ring-2 ring-sky-300"
                            : "bg-gradient-to-br from-amber-400 to-amber-500 text-stone-950 shadow-amber-500/35 ring-2 ring-amber-300")
                        : (activeSpeaker === "kids"
                            ? "bg-sky-500 hover:bg-sky-400 text-white shadow-sky-500/25"
                            : "bg-amber-500 hover:bg-amber-400 text-stone-950 shadow-amber-500/25")
                    }`}
                  >
                    {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </button>

                  {/* الآية التالية */}
                  <button
                    type="button"
                    onClick={playNextAyah}
                    aria-label="الآية التالية"
                    title="الآية التالية"
                    className="w-9 h-9 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 flex items-center justify-center transition-transform active:scale-90 cursor-pointer shadow-xs"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>

                  {/* تكرار الآية */}
                  <button
                    type="button"
                    onClick={cycleRepeatCount}
                    className={`flex items-center gap-1 h-9 px-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      repeatCount > 0
                        ? "bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300"
                        : "bg-stone-100 dark:bg-stone-800/80 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                    }`}
                    title="تكرار الآية"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span className="text-[11px] font-black">{repeatCount === 0 ? "بدون" : repeatCount === 999 ? "دائم" : `${repeatCount}x`}</span>
                  </button>

                  {/* مشغل المقطع من آية إلى آية */}
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.pause();
                      setIsPlaying(false);
                      setRangePlayerOpen(true);
                    }}
                    className="flex items-center gap-1 h-9 px-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-xs font-bold transition-all cursor-pointer"
                    title="تشغيل نطاق محدد من آية إلى آية"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span className="text-[11px] font-black">من ← إلى</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── شريط تشغيل مصغر عند طي المشغل لعرض الصفحة كاملة بدون حجب ── */}
          {!controlsOpen && !rangePlayerOpen && dockCollapsed && (
            <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-stone-200/50 dark:border-stone-800/60 bg-stone-50/90 dark:bg-[#121815]/90 animate-fade-in text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-amiri font-bold text-amber-700 dark:text-amber-300 truncate text-sm">
                  {activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "القرآن الكريم"}
                </span>
                <span className="text-[11px] font-bold text-stone-600 dark:text-stone-400 truncate">
                  {currentBoxLabelRef.current || `﴿ آية ${currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1)} ﴾`}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* زر صغير للإيقاف عند التشغيل */}
                {isPlaying && (
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.pause();
                      setIsPlaying(false);
                      toast({ title: "إيقاف التلاوة", description: "تم إيقاف تلاوة الآية الحالية" });
                    }}
                    className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[10px] font-bold flex items-center gap-1 hover:bg-rose-500/25 active:scale-95 transition-all cursor-pointer"
                    title="إيقاف تلاوة الآية الحالية"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>إيقاف</span>
                  </button>
                )}

                {/* زر صغير للتعيين */}
                <button
                  type="button"
                  onClick={() => {
                    const targetSurah = activeSurah || selectedSurah || currentPageSurahs[0];
                    const curAyah = currentAyahRef.current > 0 ? currentAyahRef.current : (selectedAyah > 0 ? selectedAyah : 1);
                    if (targetSurah) {
                      const newRng = { surah: targetSurah.number, from: curAyah, to: Math.min(targetSurah.ayahCount || 7, curAyah + 3) };
                      setPlayRange(newRng);
                      playRangeRef.current = newRng;
                      saveReaderPrefs({ range: newRng });
                      toast({ title: "تم التعيين", description: `تم تعيين الآية ${curAyah} كبداية للمدى` });
                    }
                  }}
                  className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold flex items-center gap-1 hover:bg-amber-500/25 active:scale-95 transition-all cursor-pointer"
                  title="تعيين الآية الحالية كبداية للمدى"
                >
                  <BookmarkCheck className="w-2.5 h-2.5" />
                  <span>تعيين</span>
                </button>

                {/* زر التشغيل / الإيقاف المصغر */}
                <button
                  type="button"
                  onClick={togglePlayPause}
                  className="w-7 h-7 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center hover:bg-amber-400 active:scale-90 transition-all cursor-pointer shadow-sm"
                  title={isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
                </button>

                {/* زر من - إلى المصغر */}
                <button
                  type="button"
                  onClick={() => {
                    audioRef.current?.pause();
                    setIsPlaying(false);
                    setRangePlayerOpen(true);
                  }}
                  className="px-2 py-1 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-bold hover:bg-amber-500/20 active:scale-95 transition-all cursor-pointer"
                  title="مشغل المدى من آية إلى آية"
                >
                  <Layers className="w-3 h-3 inline-block ml-0.5" />
                  <span>من ← إلى</span>
                </button>
              </div>
            </div>
          )}

          {/* ── القسم الثاني: شريط الأدوات المساعد المدمج (Toolbar) ── */}
          {!controlsOpen && (
            <div className={`px-2.5 sm:px-4 py-2 flex items-center justify-between gap-1.5 ${
              !dockCollapsed && !rangePlayerOpen ? "border-t border-stone-200/60 dark:border-stone-800/80 bg-stone-50/70 dark:bg-stone-900/60" : ""
            }`}>
              
              {/* زر الرجوع */}
              <button
                type="button"
                onClick={() => safeNavigate("/audio")}
                title="رجوع إلى قائمة السور والتلاوات"
                aria-label="رجوع"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-stone-700 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 transition-all text-xs font-bold cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span className="hidden sm:inline">رجوع</span>
              </button>

              <div className="flex items-center gap-1 sm:gap-2">
                {/* زر الوضع الليلي والنهاري — مع معالجة التباين وإصلاح الدائرة الصفراء */}
                <button
                  type="button"
                  onClick={() => {
                    const next = toggleTheme();
                    setIsDarkMode(next === "dark");
                    toast({ title: next === "dark" ? "تم تفعيل الوضع الليلي" : "تم تفعيل الوضع النهاري" });
                  }}
                  title={isDarkMode ? "التبديل إلى الوضع النهاري" : "التبديل إلى الوضع الليلي"}
                  aria-label={isDarkMode ? "الوضع النهاري" : "الوضع الليلي"}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all cursor-pointer ${
                    isDarkMode
                      ? "bg-amber-400 text-stone-950 border-amber-500 shadow-sm shadow-amber-400/25"
                      : "bg-stone-100 text-indigo-700 border-stone-300/80 hover:bg-stone-200"
                  }`}
                >
                  {isDarkMode ? <Sun className="w-4 h-4 fill-stone-950 text-stone-950" /> : <Moon className="w-4 h-4 fill-indigo-700 text-indigo-700" />}
                </button>

                {/* زر الوصول السريع والفهرس */}
                <button
                  type="button"
                  onClick={() => setIsGridOpen(true)}
                  title="فهرس السور والصفحات"
                  aria-label="فهرس السور والصفحات"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all cursor-pointer ${
                    isGridOpen
                      ? "bg-amber-500 text-stone-950 border-amber-600 shadow-sm"
                      : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700"
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>

                {/* زر ألعاب الأطفال (إذا كان ركن الأطفال متاحاً) */}
                {kidsMode && !isPureMode() && (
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
                    aria-label="ألعاب الأبطال"
                    className="w-9 h-9 rounded-xl flex items-center justify-center bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 transition-all cursor-pointer"
                  >
                    <Baby className="w-4 h-4" />
                  </button>
                )}

                {/* زر قفل ركن الأطفال أو الدخول له */}
                {kidsMode ? (
                  <button
                    type="button"
                    onClick={requestExitKids}
                    title="خروج من وضع الأطفال (يتطلب رمز ولي الأمر)"
                    aria-label="خروج من وضع الأطفال"
                    className="w-9 h-9 rounded-xl flex items-center justify-center bg-amber-500/20 border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/30 transition-all cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                  </button>
                ) : kidsCorner && !isPureMode() ? (
                  <button
                    type="button"
                    onClick={enterKids}
                    title="دخول ركن الأطفال"
                    aria-label="دخول ركن الأطفال"
                    className="w-9 h-9 rounded-xl flex items-center justify-center bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700 transition-all cursor-pointer"
                  >
                    <Baby className="w-4 h-4" />
                  </button>
                ) : !kidsMode ? (
                  <button
                    type="button"
                    onClick={openSettings}
                    title="الإعدادات العامة"
                    aria-label="الإعدادات العامة"
                    className="w-9 h-9 rounded-xl flex items-center justify-center bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700 transition-all cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                ) : null}

                {/* زر ملء الشاشة */}
                <button
                  type="button"
                  onClick={() => setImmersive(true)}
                  title="وضع القراءة ملء الشاشة"
                  aria-label="ملء الشاشة"
                  className="w-9 h-9 rounded-xl flex items-center justify-center bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700 transition-all cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>

                {/* زر طي / إظهار المشغل */}
                {!rangePlayerOpen && (
                  <button
                    type="button"
                    onClick={() => setDockCollapsed((v) => !v)}
                    title={dockCollapsed ? "إظهار شريط المشغل" : "طي شريط المشغل"}
                    aria-label={dockCollapsed ? "إظهار شريط المشغل" : "طي شريط المشغل"}
                    className={`flex items-center gap-1 h-9 px-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      dockCollapsed
                        ? "bg-amber-500 text-stone-950 border-amber-600 shadow-sm"
                        : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700"
                    }`}
                  >
                    {dockCollapsed ? (
                      <>
                        <ChevronUp className="w-4 h-4" />
                        <span className="hidden sm:inline">إظهار</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-4 h-4" />
                        <span className="hidden sm:inline">طي</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* الشريط العائم للتحكم الصوتي داخل وضع القراءة الغامر */}
      {immersive && (
        <ReaderAudioHud
          visible={hudOpen}
          isPlaying={isPlaying}
          needsTap={needsTap}
          surahLabel={activeSurah?.name || selectedSurah?.name || currentPageSurahs[0]?.name || "المصحف"}
          ayahLabel={currentAyahRef.current > 0 ? `الآية ${currentAyahRef.current}` : ""}
          repeatLabel={repeatCount === 0 ? "بدون تكرار" : repeatCount === 999 ? "∞" : `تكرار ${repeatCount}×`}
          speed={playbackSpeed}
          shadingHidden={hideShading}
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
        <div className="absolute inset-0 z-[55] flex items-end justify-center bg-black/60 backdrop-blur-sm animate-fade-in" onClick={() => setSurahListOpen(false)}>
          <div className="w-full max-w-md max-h-[78dvh] overflow-y-auto rounded-t-3xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl border-t border-white/40 dark:border-white/10 bg-white/95 dark:bg-[#121915]/95 backdrop-blur-2xl text-foreground"
            onClick={e => e.stopPropagation()} dir="rtl">
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex gap-1 bg-foreground/5 dark:bg-white/5 rounded-xl p-1">
                <button onClick={() => setNavTab("surahs")} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${navTab === "surahs" ? "bg-amber-400 text-black shadow-sm" : "text-foreground/70 dark:text-stone-300"}`}><List className="w-3.5 h-3.5" /> السور</button>
                <button onClick={() => setNavTab("boxes")} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${navTab === "boxes" ? "bg-amber-400 text-black shadow-sm" : "text-foreground/70 dark:text-stone-300"}`}><Layers className="w-3.5 h-3.5" /> نظام المربعات</button>
                <button onClick={() => setNavTab("bookmarks")} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${navTab === "bookmarks" ? "bg-amber-400 text-black shadow-sm" : "text-foreground/70 dark:text-stone-300"}`}><BookmarkIcon className="w-3.5 h-3.5" /> العلامات</button>
              </div>
              <button onClick={() => setSurahListOpen(false)} aria-label="إغلاق" className="w-8 h-8 rounded-full bg-foreground/10 hover:bg-foreground/20 text-foreground flex items-center justify-center transition-colors"><X className="w-4 h-4" /></button>
            </div>

            {navTab === "boxes" ? (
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
                  <div className="space-y-1.5 max-h-[50vh] overflow-y-auto pr-0.5 custom-scrollbar">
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
              <div className="grid grid-cols-2 gap-2 max-h-[55vh] overflow-y-auto pr-0.5 custom-scrollbar">
                {allSurahsList.map((s, i) => {
                  const bCount = surahBoxMap[s.number]?.count || 0;
                  return (
                    <button key={`${s.number}-${i}`} onClick={() => jumpToSurah(s.pageIdx, s.surahIdx)}
                     className="p-2.5 rounded-xl bg-foreground/5 hover:bg-amber-200/70 dark:hover:bg-amber-950/50 text-right font-bold text-sm flex items-center justify-between gap-2 active:scale-[0.98] transition-all border border-transparent hover:border-amber-500/30">
                      <div className="flex flex-col min-w-0">
                        <span className="truncate">{s.name}</span>
                        {bCount > 0 && (
                          <span className="text-[9px] text-amber-600 dark:text-amber-400 font-sans font-medium flex items-center gap-1">
                            <Layers className="w-2.5 h-2.5" /> {bCount} مربع
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-muted-foreground shrink-0">{s.number}</span>
                    </button>
                  );
                })}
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
                          <img src={imgSrcFor(page.src)} alt="" className="w-full h-full object-cover" loading="lazy" />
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
                        <button onClick={() => { const a = audioRef.current; if (a) { a.src = surah?.src || ''; a.currentTime = seg.start; a.play().catch(() => {}); setIsPlaying(true); setActiveSurah(surah); } }} className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center active:scale-90"><Play className="w-4 h-4 text-accent" /></button>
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
                    {isDownloading[selectedSurah.number] ? (
                      <button
                        onClick={() => {
                          setActiveDownloadSurah({ number: selectedSurah.number, name: selectedSurah.name, src: selectedSurah.src });
                        }}
                       className="text-[10px] bg-amber-100/10 hover:bg-amber-100/20 text-amber-500 border border-amber-500/20 font-bold px-2.5 py-1 rounded-full animate-pulse flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="انقر لعرض تفاصيل التحميل الدقيقة"
                      >
                        <Download className="w-3 h-3 animate-pulse" />
                        <span>جاري التحميل {downloadProgress[selectedSurah.number] || 0}%</span>
                      </button>
                    ) : offlineStatus[selectedSurah.number] ? (
                      <button
                        onClick={() => {
                          setActiveDownloadSurah({ number: selectedSurah.number, name: selectedSurah.name, src: selectedSurah.src });
                          setActiveDownloadProgressData({ progress: 100, status: "completed" });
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
                        <Download className="w-3 h-3" /> {downloadErrors[selectedSurah.number] ? "إعادة المحاولة" : "تحميل أوفلاين"}
                      </button>
                    )}
                    {downloadErrors[selectedSurah.number] && !isDownloading[selectedSurah.number] && (
                      <p role="alert" className="mt-1 max-w-48 text-[10px] text-red-500">تعذر حفظ الصوت دون اتصال: {downloadErrors[selectedSurah.number]}</p>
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

            {/* أدوات سريعة أسفل اللوحة: التحكم بالتظليل + العلامة المرجعية + الإعدادات */}
            <div className="flex items-center gap-2 pt-2 border-t border-border/40">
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
          speakerMode={"teacher"}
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
                let displayName = p.name;
                if (p.name.includes("صفحة")) {
                  displayName = p.name.replace("صفحة", "").trim();
                } else if (p.name.includes("الفاتحة")) {
                  displayName = "1";
                } else if (/افتراضي/.test(p.name)) {
                  displayName = "افتراضي";
                }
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
                   className={`aspect-square min-w-0 overflow-hidden whitespace-nowrap text-ellipsis rounded-2xl px-1 font-bold text-base sm:text-xl flex items-center justify-center transition-all ${
                      isActive 
                        ? "bg-accent text-accent-foreground shadow-lg scale-105 border-2 border-accent/20 ring-4 ring-accent/30" 
                        : "bg-card/90 dark:bg-card/50 text-foreground/85 hover:bg-card dark:hover:bg-card/80 hover:text-accent border border-border/70 shadow-sm hover:scale-105 hover:shadow-md"
                    }`}
                    title={p.name}
                  >
                    {displayName}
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
            downloadAbortRef.current?.abort();
            setIsDownloading(prev => ({ ...prev, [activeDownloadSurah.number]: false }));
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
