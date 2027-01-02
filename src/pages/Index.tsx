import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AppFooter from "@/components/AppFooter";
import PointsDisplay from "@/components/PointsDisplay";
import SurahList from "@/components/SurahList";
import SearchBar from "@/components/SearchBar";
import CustomPlayer, { CustomPlayerHandle } from "@/components/CustomPlayer";
import ParentalGateModal from "@/components/ParentalGateModal";
import AppNav from "@/components/AppNav";
import { isTauriRuntime } from "@/utils/tauriUtils";
import { useSurahData, SurahItem } from "@/hooks/useSurahData";
import { useProgress } from "@/hooks/useProgress";
import { useTVNavigation } from "@/hooks/useTVNavigation";
import { useAudioContext } from "@/contexts/audioContext";

import { Shuffle, ListOrdered, Settings, Gamepad2, Lock, Maximize2, Minimize2, Star, Building2, Landmark, RefreshCw, Play, ArrowLeftRight, ArrowLeft, X, SlidersHorizontal, Plus, Trash2, ArrowUp, ArrowDown, Repeat, ListMusic, ChevronDown } from "lucide-react";
import { isKidsMode, setKidsLocked, hasKidsPin, unlockParentSession } from "@/data/kidsLock";
import { isTimeAllowed } from "@/data/kidsSchedule";
import { kidsEnabled as getKidsEnabled, addReadingMinutes, addCoins, setAppMode, getProgress, getProfile, isPureMode, setKidsHidden, kidsHidden } from "@/data/kidsProfile";

import { checkAndUnlockBadges, recordTodayActivity } from "@/data/kidsBadges";
import { awardReadingStars } from "@/data/readingStars";
import { toast } from "@/hooks/use-toast";
import { captureEvent } from "@/utils/posthog";

const LAST_SURAH_KEY = "audio:lastSurah";
const LAST_TIME_KEY = "audio:lastTime";

/** موضع الاستماع لكل سورة على حدة — يستأنف الطفل من حيث توقف عند العودة للسورة */
const timeKeyFor = (n: number) => `audio:lastTime:v2:${n}`;

/** Fisher-Yates shuffle */
function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const Index = () => {
  const navigate = useNavigate();
  const { surahs, loading, error, retry } = useSurahData();
  const { points, recordAyah } = useProgress();
  const {
    currentTrack,
    setCurrentTrack,
    setPlayNextHandler,
    setPlayPrevHandler,
    globalAudioRef,
    autoNext,
    setAutoNext,
    surahRepeat,
    setSurahRepeat,
    sectionRepeat,
    setSectionRepeat,
    sectionRepeatCount,
    setSectionRepeatCount,
  } = useAudioContext();
  
  const [search, setSearch] = useState("");
  const lastSavedRef = useRef(0);
  const [isShuffled, setIsShuffled] = useState(false);
  const [shuffledSurahs, setShuffledSurahs] = useState<SurahItem[]>([]);
  // ترتيب قائمة السور ومسار التشغيل المتسلسل
  const [sortMode, setSortMode] = useState<"mushaf" | "yas" | "reverse">(() => {
    try {
      const saved = localStorage.getItem("audio:sortMode");
      if (saved === "nas") return "reverse";
      return saved === "yas" || saved === "reverse" ? saved : "mushaf";
    } catch {
      return "mushaf";
    }
  });
  const changeSortMode = (m: "mushaf" | "yas" | "reverse") => {
    setSortMode(m);
    try { localStorage.setItem("audio:sortMode", m); } catch { /* ignore */ }
  };
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  // لوحة التصنيف والترتيب: مطويّة على الهاتف لتوسيع مساحة قائمة السور
  const [filtersOpen, setFiltersOpen] = useState(false);

  // منظم التشغيل المرن: كل السور | من سورة إلى سورة (ويتوقف) | ترتيب مخصص حسب الرغبة
  const [playPlanMode, setPlayPlanMode] = useState<"all" | "range" | "custom">(() => {
    try {
      const saved = localStorage.getItem("audio:playPlanMode");
      return saved === "range" || saved === "custom" ? saved : "all";
    } catch {
      return "all";
    }
  });
  const [rangeFrom, setRangeFrom] = useState<number>(() => {
    try {
      const n = parseInt(localStorage.getItem("audio:rangeFrom") || "78", 10);
      return Number.isFinite(n) && n >= 1 && n <= 114 ? n : 78;
    } catch { return 78; }
  });
  const [rangeTo, setRangeTo] = useState<number>(() => {
    try {
      const n = parseInt(localStorage.getItem("audio:rangeTo") || "114", 10);
      return Number.isFinite(n) && n >= 1 && n <= 114 ? n : 114;
    } catch { return 114; }
  });
  const [customQueueIds, setCustomQueueIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem("audio:customQueue:v1");
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.filter((n) => typeof n === "number" && n > 0);
      }
    } catch { /* ignore */ }
    return [1, 114, 113];
  });
  const [customPickSurah, setCustomPickSurah] = useState<number>(1);
  const [plannerOpen, setPlannerOpen] = useState(false);

  useEffect(() => {
    try { localStorage.setItem("audio:playPlanMode", playPlanMode); } catch { /* ignore */ }
  }, [playPlanMode]);
  useEffect(() => {
    try { localStorage.setItem("audio:rangeFrom", String(rangeFrom)); } catch { /* ignore */ }
  }, [rangeFrom]);
  useEffect(() => {
    try { localStorage.setItem("audio:rangeTo", String(rangeTo)); } catch { /* ignore */ }
  }, [rangeTo]);
  useEffect(() => {
    try { localStorage.setItem("audio:customQueue:v1", JSON.stringify(customQueueIds)); } catch { /* ignore */ }
  }, [customQueueIds]);

  // ركن الأطفال
  const [kidsMode, setKidsMode] = useState(isKidsMode);
  const [pinAction, setPinAction] = useState<null | "enter" | "settings" | "exit_kids" | "exit_kids">(null);
  useEffect(() => { const h = () => setKidsMode(isKidsMode()); window.addEventListener("mushaf:kidsmode", h); return () => window.removeEventListener("mushaf:kidsmode", h); }, []);

  const [playExpired, setPlayExpired] = useState(() => getProgress().playExpired);
  // حالة ظهور ركن الأطفال (تتفاعل فوراً مع زر الاسترجاع)
  const [kidsOn, setKidsOn] = useState(() => getKidsEnabled());
  useEffect(() => {
    const h = () => setKidsOn(getKidsEnabled());
    h();
    window.addEventListener("mushaf:appmode", h);
    window.addEventListener("mushaf:coins", h);
    window.addEventListener("mushaf:activeprofile", h);
    window.addEventListener("focus", h);
    return () => {
      window.removeEventListener("mushaf:appmode", h);
      window.removeEventListener("mushaf:coins", h);
      window.removeEventListener("mushaf:activeprofile", h);
      window.removeEventListener("focus", h);
    };
  }, []);
  // زر استرجاع ركن الأطفال بضغطة واحدة (بدون الحاجة للإعدادات)
  const restoreKids = () => {
    setKidsHidden(false);
    setKidsOn(getKidsEnabled());
    window.dispatchEvent(new Event("mushaf:appmode"));
    toast({ title: "عاد ركن الأطفال والألعاب" });
  };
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
  // موضع شريط التنقل (داخل الإطار / أسفل الشاشة / أعلى الشاشة)
  const [navPosition, setNavPosition] = useState<"inside" | "top" | "bottom">(() => {
    return (localStorage.getItem("mushaf:navPosition") as "inside" | "top" | "bottom") || "inside";
  });

  const cycleNavPosition = () => {
    setNavPosition((prev) => {
      const next = prev === "inside" ? "bottom" : prev === "bottom" ? "top" : "inside";
      localStorage.setItem("mushaf:navPosition", next);
      const names = {
        inside: "داخل الإطار (يحرر لافتة العنوان)",
        bottom: "أسفل الشاشة (شريط عائم)",
        top: "أعلى الشاشة (كلاسيكي)",
      };
      toast({ title: `تم تغيير موضع الشريط إلى: ${names[next]}` });
      return next;
    });
  };
  // ── الإعدادات: محميّة برمز ولي الأمر فقط في وضع الأطفال ──
  const openSettings = () => { if (isKidsMode() && hasKidsPin()) setPinAction("settings"); else navigate("/settings"); };

  // تتبّع دقائق الاستماع والدراسة الفعالة وحفظها في الإحصائيات والأوسمة
  useEffect(() => {
    let accumulatedSecs = 0;
    const flushMinutes = () => {
      if (accumulatedSecs >= 5) {
        const elapsed = accumulatedSecs;
        const mins = Math.round((elapsed / 60) * 10) / 10;
        accumulatedSecs = 0;
        if (mins > 0) {
          const { justUnlocked } = addReadingMinutes(mins);
          recordTodayActivity();
          checkAndUnlockBadges();
          // نقاط القراءة: تُحسب بدقة حسب الثواني الفعلية بلا فقدان أي جزء
          const stars = awardReadingStars(elapsed);
          if (justUnlocked) {
            toast({ title: "أحسنت! اكتمل وقت الاستماع وفتحت الألعاب" });
            // يفتح الألعاب مباشرة عندما يتوفر الوقت — إلا إذا اختار وليّ الأمر إيقاف الفتح التلقائي
            if (getProfile().autoOpenGames !== false) navigate("/games", { replace: true });
          } else if (stars > 0) {
            toast({ title: `+${stars} نجمة من القراءة`, description: "واصل الاستماع لتربح المزيد" });
          }
        }
      }
    };

    const handleExit = () => flushMinutes();
    window.addEventListener("beforeunload", handleExit);
    window.addEventListener("mushaf:flush_time", handleExit);

    // نحتسب الزمن من ساعة الصوت نفسها (currentTime) لا من عدّاد مؤقّت:
    // المتصفح يخفض تردّد setInterval في الخلفية فكانت دقائق الاستماع تضيع.
    let lastMedia: number | null = null;
    const accountPlayback = () => {
      const a = globalAudioRef?.current;
      if (!a || !isFinite(a.currentTime)) return;
      const t = a.currentTime;
      const prev = lastMedia;
      lastMedia = t;
      if (a.paused || a.ended || prev === null) return;
      const delta = t - prev;
      // قفزات السحب أو تبديل السورة ليست استماعاً
      if (delta <= 0 || delta > 90) return;
      accumulatedSecs += delta;
      if (accumulatedSecs >= 30) flushMinutes();
    };

    // timeupdate يصل أثناء التشغيل الفعلي، والفحص الدوري احتياط لضمان عدم ضياع الوقت
    document.addEventListener("timeupdate", accountPlayback, true);
    const id = setInterval(accountPlayback, 5000);

    return () => {
      clearInterval(id);
      document.removeEventListener("timeupdate", accountPlayback, true);
      flushMinutes();
      window.removeEventListener("beforeunload", handleExit);
      window.removeEventListener("mushaf:flush_time", handleExit);
    };
  }, [navigate, globalAudioRef]);

  useEffect(() => {
    const handleBadgeUnlocked = (e: any) => {
      const badges = e.detail;
      if (Array.isArray(badges) && badges.length > 0) {
        badges.forEach((b: any) => {
          toast({
            title: `مبارك! وسام جديد: ${b.title}`,
            description: `حصلت على ${b.rewardCoins} نجمة إضافية!`,
          });
        });
      }
    };
    window.addEventListener("mushaf:badge_unlocked", handleBadgeUnlocked);

    return () => {
      window.removeEventListener("mushaf:badge_unlocked", handleBadgeUnlocked);
    };
  }, []);

  // Unified Playlist State
  const [combinedSurahs, setCombinedSurahs] = useState<SurahItem[]>(() => surahs);

  useEffect(() => {
    if (loading || surahs.length === 0) return;
    
    const objectUrls: string[] = [];
    let isMounted = true;
    
    const loadUnifiedList = async () => {
      try {
        const { getAllCustomAudios } = await import("@/data/customAudioStore");
        const { syncPlaylist } = await import("@/data/playlistStore");
        
        const customAudios = await getAllCustomAudios();
        const config = await syncPlaylist(surahs, customAudios.map((audio) => ({ id: audio.id })));
        
        if (!isMounted) return;
        
        const customMap = new Map(customAudios.map(a => [a.id, a]));
        const builtinMap = new Map(surahs.map(s => [s.number, s]));
        
        const mapped: SurahItem[] = [];
        
        for (const c of config) {
          if (c.isHidden) continue;
          
          if (c.type === 'custom') {
            const ca = customMap.get(c.originalId as string);
            if (ca) {
              const url = URL.createObjectURL(ca.blob);
              objectUrls.push(url);
              mapped.push({
                number: 1000 + mapped.length, // unique high number
                name: c.customName || ca.title,
                englishName: "Custom Audio",
                englishNameTranslation: "",
                numberOfAyahs: 0,
                revelationType: "custom",
                audioSrc: url,
              });
            }
          } else {
            const s = builtinMap.get(Number(c.originalId));
            if (s) {
              mapped.push({
                ...s,
                name: c.customName || s.name,
              });
            }
          }
        }
        
        setCombinedSurahs(mapped);
      } catch (err) {
        console.error("Failed to load unified playlist:", err);
      }
    };
    
    loadUnifiedList();
    
    return () => {
      isMounted = false;
      objectUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [surahs, loading]);

  // Restore last played surah once data arrives on initial load only
  const hasRestoredOnce = useRef(false);

  useEffect(() => {
    if (hasRestoredOnce.current) return;
    if (surahs.length === 0) return;
    
    // Mark as restored so it never re-triggers when currentTrack becomes null (e.g. closing player)
    hasRestoredOnce.current = true;

    if (currentTrack) return;

    const savedNum = parseInt(localStorage.getItem(LAST_SURAH_KEY) || "0", 10);
    if (!savedNum) return;
    const found = surahs.find((s) => s.number === savedNum);
    if (found) {
      // موضع الاستماع الخاص بهذه السورة (مع توافق قديم للمفتاح العام)
      const t = parseFloat(
        localStorage.getItem(timeKeyFor(savedNum)) || localStorage.getItem(LAST_TIME_KEY) || "0"
      );
      setCurrentTrack({
        surahNumber: found.number,
        surahName: found.name,
        audioSrc: found.audioSrc,
        isCustom: found.revelationType === "custom",
        initialTime: isNaN(t) ? 0 : t,
        source: "audio-list"
      });
    }
  }, [surahs, currentTrack, setCurrentTrack]);

  const [filterCategory, setFilterCategory] = useState<"all" | "juz_amma" | "meccan" | "medinan">("all");

  // ترتيب القائمة: المصحفي، أو بدءاً من يس إلى الناس، أو عكسياً من الناس إلى الفاتحة
  const sortedSurahs = useMemo(() => {
    const base = combinedSurahs.length > 0 ? combinedSurahs : surahs;
    const copy = [...base];
    if (sortMode === "yas") {
      // من يس إلى الناس، ثم ما قبلها من الفاتحة إلى سبأ
      copy.sort((a, b) => {
        const rank = (n: number) => (n >= 36 && n <= 114 ? n - 1000 : n);
        return rank(a.number) - rank(b.number);
      });
    } else if (sortMode === "reverse") {
      copy.sort((a, b) => b.number - a.number);
    }
    return copy;
  }, [combinedSurahs, surahs, sortMode]);

  const displaySurahs = useMemo(() => {
    let base = isShuffled ? shuffledSurahs : sortedSurahs;
    const q = search.trim().replace(/^سورة\s*/, "").trim();
    if (q) {
      // تحويل الأرقام العربية/الفارسية إلى أرقام لاتينية حتى يُبحث برقم السورة بأي شكل
      const toLatinDigits = (t: string) =>
        t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
          .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
      const digits = toLatinDigits(q);
      const isNumberQuery = /^\d+$/.test(digits);
      const nameQuery = q;
      base = base.filter((s) => {
        if (isNumberQuery) {
          // مطابقة الأسماء/الأرقام التي تحتوي على الرقم المدخل (مثل 5 → 5، 15، 25، 45، 55)
          // باستخدام الأرقام الجزائرية (0123456789)
          return String(s.number).includes(digits);
        }
        return s.name.includes(nameQuery) || s.name.includes(q);
      });
    }
    if (filterCategory === "juz_amma") {
      base = base.filter((s) => s.number >= 78 || s.revelationType === "custom");
    } else if (filterCategory === "meccan") {
      base = base.filter((s) => s.revelationType === "Meccan" || s.type === "مكية");
    } else if (filterCategory === "medinan") {
      base = base.filter((s) => s.revelationType === "Medinan" || s.type === "مدنية");
    }
    return base;
  }, [sortedSurahs, shuffledSurahs, isShuffled, search, surahs, filterCategory]);

  const handleShuffle = useCallback(() => {
    if (isShuffled) {
      setIsShuffled(false);
      setShuffledSurahs([]);
    } else {
      setShuffledSurahs(shuffleArray(combinedSurahs));
      setIsShuffled(true);
    }
  }, [isShuffled, combinedSurahs]);

  /**
   * يحفظ موضع الاستماع الحالي للسورة فوراً في التخزين المحلي.
   * يُستدعى قبل الانتقال لسورة أخرى حتى لا يضيع آخر موضع (كان الطفل يعود لبداية السورة).
   */
  const persistPosition = useCallback((n: number, audio: HTMLAudioElement | null) => {
    if (!audio || !n) return;
    const t = audio.currentTime;
    if (!isFinite(t) || t <= 0) return;
    try {
      localStorage.setItem(timeKeyFor(n), String(t));
      localStorage.setItem(LAST_TIME_KEY, String(t));
    } catch { /* ignore */ }
  }, []);

  const handleSelect = useCallback((surah: SurahItem, forceRestart = false) => {
    // احفظ موضع السورة التي كانت تعمل قبل تبديل السورة — هذا ما كان يفقده التطبيق
    if (currentTrack) {
      persistPosition(currentTrack.surahNumber, globalAudioRef?.current ?? null);
    }
    // استئناف ذكي: العودة لسورة سابقة تُكمل من حيث توقفت، وتكرار نفس السورة يبدأها من جديد
    const isSameSurah = currentTrack?.surahNumber === surah.number;
    let initialTime = 0;
    if (!isSameSurah && !forceRestart) {
      try {
        const t = parseFloat(localStorage.getItem(timeKeyFor(surah.number)) || "0");
        initialTime = isNaN(t) ? 0 : Math.max(0, t);
      } catch {
        initialTime = 0;
      }
    }
    setCurrentTrack({
      surahNumber: surah.number,
      surahName: surah.name,
      audioSrc: surah.audioSrc,
      isCustom: surah.revelationType === "custom",
      initialTime,
      source: "audio-list"
    });
    try { localStorage.setItem(LAST_SURAH_KEY, String(surah.number)); } catch { /* ignore */ }
    recordAyah(surah.number, 1);

    // قلب الرحلة: بدء الاستماع إلى سورة (يُبنى عليه مسار التحويل والاحتفاظ)
    captureEvent("surah_play_started", {
      surah_number: surah.number,
      surah_name: surah.name,
      surah_source: surah.revelationType === "custom" ? "custom" : "recitation",
    });
  }, [currentTrack, persistPosition, globalAudioRef, setCurrentTrack, recordAyah]);

  useEffect(() => {
    if (currentTrack === null) {
      localStorage.removeItem(LAST_SURAH_KEY);
      localStorage.removeItem(LAST_TIME_KEY);
    }
  }, [currentTrack]);

  // فتح سورة بعينها من بطاقة «تعلّم اليوم» أو من رابط: /audio?surah=78
  const location = useLocation();
  const autoOpenRef = useRef("");
  useEffect(() => {
    if (loading || surahs.length === 0) return;
    if (!location.search || autoOpenRef.current === location.search) return;
    const wanted = Number(new URLSearchParams(location.search).get("surah"));
    if (!Number.isFinite(wanted) || wanted <= 0) return;
    autoOpenRef.current = location.search;
    const target = surahs.find((s) => s.number === wanted);
    if (target) handleSelect(target);
    navigate("/audio", { replace: true });
  }, [loading, surahs, location.search, handleSelect, navigate]);

  // Listen to time updates from global audio element — حفظ الموضع لكل سورة على حدة
  useEffect(() => {
    const n = currentTrack?.surahNumber;
    if (!n) return;

    let attachedAudio: HTMLAudioElement | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;

    const handleTimeUpdate = () => {
      const audio = globalAudioRef?.current;
      if (!audio) return;
      const t = audio.currentTime;
      if (Math.abs(t - lastSavedRef.current) >= 2) {
        lastSavedRef.current = t;
        try {
          localStorage.setItem(timeKeyFor(n), String(t));
          localStorage.setItem(LAST_TIME_KEY, String(t)); // توافق قديم
        } catch { /* ignore */ }
      }
    };

    // عنصر الصوت قد لا يكون جاهزاً في أول لحظة — نعيد المحاولة بدل تفويت المستمع نهائياً
    const attach = () => {
      const audio = globalAudioRef?.current;
      if (!audio) {
        if (tries++ < 20) retryTimer = setTimeout(attach, 250);
        return;
      }
      attachedAudio = audio;
      lastSavedRef.current = audio.currentTime || 0;
      audio.addEventListener("timeupdate", handleTimeUpdate);
    };
    attach();

    // احفظ الموضع عند مغادرة الصفحة أو إخفائها
    const saveNow = () => persistPosition(n, globalAudioRef?.current ?? null);
    window.addEventListener("pagehide", saveNow);
    document.addEventListener("visibilitychange", saveNow);

    return () => {
      if (retryTimer) clearTimeout(retryTimer);
      if (attachedAudio) attachedAudio.removeEventListener("timeupdate", handleTimeUpdate);
      window.removeEventListener("pagehide", saveNow);
      document.removeEventListener("visibilitychange", saveNow);
      // حفظ أخير عند تبديل السورة أو إغلاق المشغل
      saveNow();
    };
  }, [globalAudioRef, currentTrack?.surahNumber, persistPosition]);

  // بناء قائمة التشغيل الفعلية حسب النمط المختار: (الكل / من-إلى / ترتيب مخصص)
  const rangeQueue = useMemo(() => {
    const base = combinedSurahs.filter((s) => s.number >= 1 && s.number <= 114);
    const minN = Math.min(rangeFrom, rangeTo);
    const maxN = Math.max(rangeFrom, rangeTo);
    const slice = base.filter((s) => s.number >= minN && s.number <= maxN);
    slice.sort((a, b) => (rangeFrom <= rangeTo ? a.number - b.number : b.number - a.number));
    return slice;
  }, [combinedSurahs, rangeFrom, rangeTo]);

  const customQueueSurahs = useMemo(() => {
    const byNum = new Map(combinedSurahs.map((s) => [s.number, s]));
    return customQueueIds.map((num) => byNum.get(num)).filter((s): s is SurahItem => Boolean(s));
  }, [combinedSurahs, customQueueIds]);

  const activeSurahList = useMemo(() => {
    if (playPlanMode === "range" && rangeQueue.length > 0) return rangeQueue;
    if (playPlanMode === "custom" && customQueueSurahs.length > 0) return customQueueSurahs;
    return isShuffled ? shuffledSurahs : sortedSurahs;
  }, [playPlanMode, rangeQueue, customQueueSurahs, isShuffled, shuffledSurahs, sortedSurahs]);

  // مسار التشغيل المتسلسل: من أول سورة في القائمة إلى آخرها
  const playRoute = useMemo(() => {
    if (activeSurahList.length === 0) return null;
    return {
      from: activeSurahList[0]?.name || "",
      to: activeSurahList[activeSurahList.length - 1]?.name || "",
      count: activeSurahList.length,
    };
  }, [activeSurahList]);

  const moveCustomQueue = useCallback((idx: number, delta: -1 | 1) => {
    setCustomQueueIds((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  }, []);

  const toggleCustomQueueSurah = useCallback((surahNumber: number) => {
    setCustomQueueIds((prev) =>
      prev.includes(surahNumber) ? prev.filter((n) => n !== surahNumber) : [...prev, surahNumber]
    );
  }, []);

  const startPlannedPlayback = useCallback(() => {
    const queue =
      playPlanMode === "range"
        ? rangeQueue
        : playPlanMode === "custom"
          ? customQueueSurahs
          : activeSurahList;
    if (queue.length === 0) {
      toast({ title: "اختر سورة واحدة على الأقل للتشغيل", variant: "destructive" });
      return;
    }
    setAutoNext(true);
    setSectionRepeatCount(1);
    setSurahRepeat(surahRepeat);
    handleSelect(queue[0], true);
  }, [playPlanMode, rangeQueue, customQueueSurahs, activeSurahList, setAutoNext, setSectionRepeatCount, setSurahRepeat, surahRepeat]);

  /** قلب اتجاه مسار التشغيل: مصحف ↔ عكسي، يس↔الناس */
  const flipPlayRoute = () => {
    if (playPlanMode === "range") {
      setRangeFrom(rangeTo);
      setRangeTo(rangeFrom);
      return;
    }
    if (playPlanMode === "custom") {
      setCustomQueueIds((prev) => [...prev].reverse());
      return;
    }
    if (sortMode === "mushaf") changeSortMode("reverse");
    else if (sortMode === "reverse") changeSortMode("mushaf");
    else changeSortMode("reverse");
  };

  const handlePlayNext = useCallback(() => {
    if (!currentTrack || activeSurahList.length === 0) return;
    const idx = activeSurahList.findIndex(s => s.number === currentTrack.surahNumber);
    const next = idx >= 0 ? activeSurahList[idx + 1] : activeSurahList[0];
    if (next) {
      handleSelect(next, playPlanMode !== "all");
      return;
    }

    // وصلنا لنهاية النطاق أو القائمة: تحقّق من تكرار الجزء/المقطع أو التوقف التلقائي
    const shouldRepeatSection =
      sectionRepeat === 0 || sectionRepeatCount < sectionRepeat;

    if (shouldRepeatSection && activeSurahList[0]) {
      if (sectionRepeat > 1) {
        setSectionRepeatCount((c) => c + 1);
      }
      handleSelect(activeSurahList[0], true);
      return;
    }

    if (playPlanMode !== "all" || sectionRepeat > 1) {
      setSectionRepeatCount(1);
      const audio = globalAudioRef?.current;
      if (audio) {
        try { audio.pause(); } catch { /* ignore */ }
      }
      toast({
        title: "اكتمل المقطع المحدد وتوقف التشغيل",
        description: `تم إنهاء ${playRoute?.count || activeSurahList.length} سورة بنجاح.`,
      });
    }
  }, [currentTrack, activeSurahList, playPlanMode, sectionRepeat, sectionRepeatCount, setSectionRepeatCount, globalAudioRef, playRoute]);

  const handlePlayPrev = useCallback(() => {
    if (!currentTrack || activeSurahList.length === 0) return;
    const idx = activeSurahList.findIndex(s => s.number === currentTrack.surahNumber);
    const prev = idx > 0 ? activeSurahList[idx - 1] : undefined;
    if (prev) {
      handleSelect(prev, playPlanMode !== "all");
    }
  }, [currentTrack, activeSurahList, playPlanMode]);

  useEffect(() => {
    setPlayNextHandler(handlePlayNext);
    setPlayPrevHandler(handlePlayPrev);
  }, [handlePlayNext, handlePlayPrev, setPlayNextHandler, setPlayPrevHandler]);

  // دعم جهاز التحكم عن بُعد والتلفاز الذكي (Android TV Remote & D-pad Navigation)
  const toggleGlobalPlayPause = useCallback(() => {
    const audio = globalAudioRef?.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  }, [globalAudioRef]);

  // سطح المكتب: استقبال أوامر شريط النظام وويدجت الشريط (تشغيل/التالي/تنقل)
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let disposed = false;
    const unsubs: Array<() => void> = [];
    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const un1 = await listen("tray:toggle-playback", () => toggleGlobalPlayPause());
        const un2 = await listen("tray:next-track", () => handlePlayNext());
        const un3 = await listen<string>("tray:navigate", (event) => {
          if (event.payload === "mushaf") navigate("/mushaf");
          else if (event.payload === "games") navigate("/games");
        });
        if (disposed) {
          un1(); un2(); un3();
        } else {
          unsubs.push(un1, un2, un3);
        }
      } catch {
        /* الأحداث غير متاحة خارج Tauri */
      }
    })();
    return () => {
      disposed = true;
      unsubs.forEach((un) => { try { un(); } catch { /* ignore */ } });
    };
  }, [toggleGlobalPlayPause, handlePlayNext, navigate]);

  const closeCurrentTrack = useCallback(() => {
    const audio = globalAudioRef?.current;
    if (audio) { try { audio.pause(); audio.currentTime = 0; } catch { /* ignore */ } }
    setCurrentTrack(null);
  }, [globalAudioRef, setCurrentTrack]);

  useTVNavigation({
    onPlayPause: toggleGlobalPlayPause,
    onNext: handlePlayNext,
    onPrev: handlePlayPrev,
    onBack: () => {
      if (currentTrack) closeCurrentTrack();
    },
  });

  return (
    <div className="quran-kids-page">
      {/* شريط التنقل في الموضع العلوي (إن اختاره المستخدم) */}
      {navPosition === "top" && (
        <div className="fixed top-1 left-0 right-0 z-40 px-2 pointer-events-none">
          <AppNav
            transparentBg={true}
            className="scale-90 sm:scale-95 origin-top pointer-events-auto"
            hideBottomNav={!!currentTrack}
            position={navPosition}
            onCyclePosition={cycleNavPosition}
          />
        </div>
      )}

      {/* شريط التنقل في الموضع السفلي (إن اختاره المستخدم) */}
      {navPosition === "bottom" && (
        <div className={`fixed ${currentTrack ? "bottom-24" : "bottom-3"} left-0 right-0 z-40 px-2 pointer-events-none transition-all duration-300`}>
          <AppNav
            transparentBg={true}
            className="scale-90 sm:scale-95 origin-bottom pointer-events-auto shadow-2xl"
            hideBottomNav={true}
            position={navPosition}
            onCyclePosition={cycleNavPosition}
          />
        </div>
      )}

      <div className="quran-kids-frame">
        {/* الصورة الخلفية لإطار تعليم القرآن للأطفال - تتبدل تلقائياً للهاتف */}
        <picture>
          <source
            media="(max-width: 768px), (max-aspect-ratio: 1.15/1)"
            srcSet="/mobile-home-bg.jpg"
          />
          <img
            src="/quran-kids-frame.jpg"
            alt="تعليم القرآن للأطفال - القرآن الكريم"
            className="quran-kids-frame-bg"
          />
        </picture>

        {/* طبقة بيضاء شفافة فوق الخلفية مباشرة */}
        <div className="quran-kids-overlay" />

        {/* المكان الأبيض الشفاف المخصص لقائمة السور */}
        <div className={`quran-kids-white-area ${isMobileExpanded ? "expanded-mode" : ""}`}>
          {/* ═══════════════════════════════════════════════════════════════
              التاج العلوي الأندلسي المقوّس (Curved Islamic Arch Canopy)
              شريط علوي منحني دائري غير مستقيم يجمع التنقل والبحث والأدوات
              ═══════════════════════════════════════════════════════════════ */}
          <div className={`relative shrink-0 z-20 bg-gradient-to-b from-white/95 via-amber-50/65 to-white/90 dark:from-stone-900/95 dark:to-stone-900/85 backdrop-blur-xl border-b-2 border-amber-400/35 shadow-[0_12px_28px_rgba(212,175,55,0.12)] rounded-b-[32px] sm:rounded-b-[40px] px-2 sm:px-4 pt-1 sm:pt-2.5 pb-3 sm:pb-3.5 space-y-2 sm:space-y-2.5 ${plannerOpen ? "max-h-full min-h-0 overflow-y-auto overscroll-contain [touch-action:pan-y] [-webkit-overflow-scrolling:touch]" : ""}`}>
            {/* شريط التنقل الذكي داخل التاج المقوّس */}
            {navPosition === "inside" && (
              <div className="w-full">
                <AppNav
                  transparentBg={true}
                  className="w-full scale-95 sm:scale-100 origin-top"
                  hideBottomNav={!!currentTrack}
                  position={navPosition}
                  onCyclePosition={cycleNavPosition}
                />
              </div>
            )}

            {/* شريط أدوات قائمة السور الدائري: بحث كبسولي + زر عشوائي دائري + زر التوسيع للهاتف + نجوم */}
            <div className="flex items-center gap-2 pt-0.5">
              <div className="flex-1 min-w-0" data-color-target="cyan-search" data-tour="home-search">
                <SearchBar value={search} onChange={setSearch} />
              </div>
              <button
                onClick={handleShuffle}
                data-color-target="yellow-shuffle"
                data-tour="home-shuffle"
                className={`shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all duration-300 border ${
                  isShuffled
                    ? "bg-amber-500 text-white border-amber-600 shadow-md scale-105"
                    : "bg-amber-400 hover:bg-amber-500 text-amber-950 border-amber-500/70 shadow-sm hover:shadow active:scale-95"
                }`}
                title={isShuffled ? "العودة للترتيب الأصلي" : "ترتيب عشوائي"}
                aria-label={isShuffled ? "العودة للترتيب الأصلي" : "ترتيب عشوائي"}
              >
                {isShuffled ? (
                  <ListOrdered className="w-5 h-5 text-white" />
                ) : (
                  <Shuffle className="w-5 h-5 text-amber-950 font-black" />
                )}
              </button>
              <button
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                className={`sm:hidden shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 border shadow-xs active:scale-95 ${
                  filtersOpen
                    ? "bg-amber-500 text-white border-amber-600"
                    : "bg-white/90 hover:bg-amber-100 text-amber-900 border-amber-400/50"
                }`}
                title="تصنيف وترتيب السور"
                aria-label="تصنيف وترتيب السور"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                onClick={() => setIsMobileExpanded(!isMobileExpanded)}
                className="sm:hidden shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 border bg-white/90 hover:bg-amber-100 text-amber-900 border-amber-400/50 shadow-xs active:scale-95"
                title={isMobileExpanded ? "العودة للوضع المؤطر الفني" : "توسيع عرض السور للهاتف"}
                aria-label={isMobileExpanded ? "العودة للوضع المؤطر الفني" : "توسيع عرض السور للهاتف"}
              >
                {isMobileExpanded ? (
                  <Minimize2 className="w-4 h-4 text-amber-800" />
                ) : (
                  <Maximize2 className="w-4 h-4 text-amber-800" />
                )}
              </button>
              {kidsOn && !isPureMode() && (
                <div className="shrink-0 hidden sm:block" data-color-target="yellow-stars">
                  <PointsDisplay points={points} />
                </div>
              )}
            </div>

            {/* أزرار تصنيف السور كبسولية دائرية سريعة */}
            {/* لوحة التصنيف والترتيب — مطويّة على الهاتف لتوسيع مساحة السور */}
            <div className={`${filtersOpen ? "block" : "hidden"} sm:block space-y-2 rounded-2xl sm:rounded-none border border-amber-400/25 sm:border-0 bg-amber-50/70 dark:bg-stone-800/40 sm:bg-transparent p-2 sm:p-0`}>
            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center sm:gap-1.5 sm:flex-wrap no-scrollbar">
              <button
                onClick={() => setFilterCategory("all")}
                data-color-target="yellow-filter"
                className={`inline-flex items-center justify-center gap-1 min-h-[40px] sm:min-h-0 sm:h-8 px-2.5 sm:px-3 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-bold transition-all duration-300 border text-center whitespace-nowrap ${
                  filterCategory === "all"
                    ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 border-amber-600 shadow-sm"
                    : "bg-white/90 dark:bg-stone-800/90 text-stone-700 dark:text-stone-300 border-amber-400/25 hover:border-amber-400"
                }`}
              >
                الكل
              </button>
              <button
                onClick={() => setFilterCategory("juz_amma")}
                data-color-target="gold-filter"
                className={`inline-flex items-center justify-center gap-1 min-h-[40px] sm:min-h-0 sm:h-8 px-2.5 sm:px-3 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-bold transition-all duration-300 border text-center whitespace-nowrap ${
                  filterCategory === "juz_amma"
                    ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 border-amber-600 shadow-sm"
                    : "bg-white/90 dark:bg-stone-800/90 text-stone-700 dark:text-stone-300 border-amber-400/25 hover:border-amber-400"
                }`}
              >
                <Star className="w-3 h-3 shrink-0" />
                <span className="truncate">جزء عمّ<span className="hidden sm:inline"> (قصار السور)</span></span>
              </button>
              <button
                onClick={() => setFilterCategory("meccan")}
                data-color-target="green-meccan"
                className={`inline-flex items-center justify-center gap-1 min-h-[40px] sm:min-h-0 sm:h-8 px-2.5 sm:px-3 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-bold transition-all duration-300 border text-center whitespace-nowrap ${
                  filterCategory === "meccan"
                    ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 border-amber-600 shadow-sm"
                    : "bg-white/90 dark:bg-stone-800/90 text-stone-700 dark:text-stone-300 border-amber-400/25 hover:border-amber-400"
                }`}
              >
                <Building2 className="w-3 h-3 shrink-0" /> مكية
              </button>
              <button
                onClick={() => setFilterCategory("medinan")}
                data-color-target="blue-medinan"
                className={`inline-flex items-center justify-center gap-1 min-h-[40px] sm:min-h-0 sm:h-8 px-2.5 sm:px-3 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-bold transition-all duration-300 border text-center whitespace-nowrap ${
                  filterCategory === "medinan"
                    ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 border-amber-600 shadow-sm"
                    : "bg-white/90 dark:bg-stone-800/90 text-stone-700 dark:text-stone-300 border-amber-400/25 hover:border-amber-400"
                }`}
              >
                <Landmark className="w-3 h-3 shrink-0" /> مدنية
              </button>
            </div>

            {/* ترتيب قائمة السور ومسار التشغيل المتسلسل */}
            <div className="flex flex-wrap items-center gap-1">
              <span className="shrink-0 inline-flex items-center gap-1 px-1 text-[10px] font-black text-amber-950/70 dark:text-amber-200/70">
                <ListOrdered className="w-3 h-3" /> الترتيب:
              </span>
              {([
                { id: "mushaf", label: "المصحف", sub: "1 ← 114", title: "ترتيب المصحف: الفاتحة ← الناس" },
                { id: "yas", label: "يس ← الناس", sub: "", title: "من يس إلى الناس" },
                { id: "reverse", label: "عكسي", sub: "114 ← 1", title: "عكسي: الناس ← الفاتحة" },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  onClick={() => changeSortMode(item.id)}
                  title={item.title}
                  className={`inline-flex items-center justify-center gap-1 shrink-0 min-h-[34px] sm:min-h-0 sm:h-7 px-2.5 rounded-full text-[10px] font-bold transition-all duration-300 border whitespace-nowrap ${
                    sortMode === item.id
                      ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 border-amber-600 shadow-sm"
                      : "bg-white/90 dark:bg-stone-800/90 text-stone-700 dark:text-stone-300 border-amber-400/25 hover:border-amber-400"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.sub && <span className="font-mono opacity-80">{item.sub}</span>}
                </button>
              ))}
            </div>

            </div>

            {/* شريط مسار التشغيل — تصميم جديد في صفّ واحد مضغوط */}
            {playRoute && (
              <div className="space-y-2">
                <div className="rounded-2xl border border-amber-500/25 bg-white/85 dark:bg-stone-900/85 px-2 py-2 shadow-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-stone-950 shadow-sm ${
                        isShuffled && playPlanMode === "all"
                          ? "bg-gradient-to-br from-sky-300 to-sky-500"
                          : "bg-gradient-to-br from-amber-300 to-amber-500"
                      }`}
                    >
                      {isShuffled && playPlanMode === "all" ? <Shuffle className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1 text-[9px] font-black text-stone-500 dark:text-stone-400">
                        <span className="whitespace-nowrap">{playPlanMode === "range" ? "من ← إلى" : playPlanMode === "custom" ? "ترتيب مخصّص" : "مسار التشغيل"}</span>
                        {playPlanMode !== "all" && (
                          <span className="px-1.5 py-px rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            <span className="whitespace-nowrap">{playRoute.count} سورة ثم يتوقف</span>
                          </span>
                        )}
                        {(surahRepeat !== 1 || sectionRepeat !== 1) && (
                          <span className="px-1.5 py-px rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300">
                            <span className="whitespace-nowrap">×{surahRepeat === 0 ? "∞" : surahRepeat} · ×{sectionRepeat === 0 ? "∞" : sectionRepeat}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex min-w-0 items-center gap-1 text-[11px] font-black text-stone-900 dark:text-stone-50 sm:text-xs">
                        {isShuffled && playPlanMode === "all" ? (
                          <span className="truncate">عشوائي — بلا مسار ثابت</span>
                        ) : (
                          <>
                            <span className="truncate">{playRoute.from}</span>
                            <ArrowLeft className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                            <span className="truncate">{playRoute.to}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={flipPlayRoute}
                      disabled={isShuffled && playPlanMode === "all"}
                      title="اعكس اتجاه مسار التشغيل"
                      className="w-9 sm:w-auto sm:px-2.5 h-9 rounded-xl shrink-0 inline-flex items-center justify-center gap-1 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                      <span className="hidden sm:inline text-[10px] font-black">عكس</span>
                    </button>
                    <button
                      onClick={() => setPlannerOpen((v) => !v)}
                      className={`h-9 px-2.5 rounded-xl shrink-0 inline-flex items-center justify-center gap-1.5 text-[10px] font-black border transition-all active:scale-95 whitespace-nowrap ${
                        plannerOpen || playPlanMode !== "all" || surahRepeat !== 1 || sectionRepeat !== 1
                          ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 border-amber-600 shadow-sm"
                          : "bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-amber-500/30 hover:bg-amber-50"
                      }`}
                      title="تحديد من-إلى، ترتيب مخصص للسور، وعدد مرات التكرار"
                    >
                      <ListMusic className="w-3.5 h-3.5 shrink-0" />
                      <span className="sm:hidden">ضبط</span>
                      <span className="hidden sm:inline">من-إلى والتكرار</span>
                    </button>
                  </div>
                </div>

                {/* لوحة منظّم التشغيل */}
                {plannerOpen && (
                  <div className="flex flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-white/95 shadow-lg animate-fade-in dark:bg-stone-900/95">
                    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/15 bg-gradient-to-l from-amber-500/12 to-transparent px-3 py-2">
                      <span className="text-[11px] font-black text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5">
                        <ListMusic className="w-3.5 h-3.5 text-amber-500" /> منظّم التشغيل
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 whitespace-nowrap">
                          {playPlanMode === "range" ? `${rangeQueue.length} سورة` : playPlanMode === "custom" ? `${customQueueSurahs.length} سور` : "بالترتيب"}
                          {" · "}×{surahRepeat === 0 ? "∞" : surahRepeat}/×{sectionRepeat === 0 ? "∞" : sectionRepeat}
                        </span>
                        <button
                          onClick={() => setPlannerOpen(false)}
                          title="إغلاق"
                          className="w-6 h-6 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 inline-flex items-center justify-center transition-all active:scale-90"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5 p-2.5 pb-2 sm:p-3">
                    {/* أوضاع التشغيل */}
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-950/70 border border-border/60">
                      {[
                        { id: "all", label: "كل السور", short: "الكل" },
                        { id: "range", label: "من سورة ← إلى سورة", short: "من ← إلى" },
                        { id: "custom", label: "ترتيب مخصص", short: "مخصص" },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPlayPlanMode(tab.id as "all" | "range" | "custom")}
                          className={`px-1 py-1.5 rounded-lg text-[10px] sm:text-[11px] font-black transition-all text-center truncate ${
                            playPlanMode === tab.id
                              ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 shadow-sm"
                              : "text-stone-600 dark:text-stone-300 hover:bg-white/70 dark:hover:bg-stone-800/70"
                          }`}
                        >
                          <span className="sm:hidden">{tab.short}</span>
                          <span className="hidden sm:inline">{tab.label}</span>
                        </button>
                      ))}
                    </div>

                    {/* وضع من سورة إلى سورة (ويتوقف) */}
                    {playPlanMode === "range" && (
                      <div className="space-y-2 p-2.5 rounded-xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/25">
                        {/* اختصارات سريعة للنطاقات الشائعة */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-black text-amber-800 dark:text-amber-300 ml-1">اختصار سريع:</span>
                          {[
                            { label: "جزء عمّ (78←114)", from: 78, to: 114 },
                            { label: "آخر 10 سور", from: 105, to: 114 },
                            { label: "المعوّذات", from: 112, to: 114 },
                            { label: "الفاتحة ← البقرة", from: 1, to: 2 },
                          ].map((preset) => {
                            const active = rangeFrom === preset.from && rangeTo === preset.to;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  setRangeFrom(preset.from);
                                  setRangeTo(preset.to);
                                }}
                                className={`px-2.5 py-1 rounded-full text-[10px] font-black border transition-all ${
                                  active
                                    ? "bg-amber-500 text-white border-amber-600"
                                    : "bg-white/80 dark:bg-stone-800/80 text-stone-700 dark:text-stone-300 border-amber-500/25 hover:border-amber-500/60"
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <div className="rounded-lg bg-white dark:bg-stone-800/90 border border-border/80 px-2.5 py-1.5 space-y-0.5">
                            <span className="block text-[10px] font-black text-amber-700 dark:text-amber-300">
                              البداية — من سورة:
                            </span>
                            <div className="relative">
                              <select
                                value={rangeFrom}
                                onChange={(e) => setRangeFrom(Number(e.target.value))}
                                className="w-full appearance-none bg-transparent pl-6 pr-1 py-0.5 text-xs sm:text-sm font-black text-foreground outline-none cursor-pointer"
                              >
                                {surahs.filter((s) => s.number >= 1 && s.number <= 114).map((s) => (
                                  <option key={s.number} value={s.number} className="bg-white dark:bg-stone-900 text-foreground">
                                    {s.number}. سورة {s.name}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="w-4 h-4 text-amber-500 absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setRangeFrom(rangeTo);
                              setRangeTo(rangeFrom);
                            }}
                            title="تبديل البداية والنهاية"
                            className="mx-auto w-9 h-9 rounded-full bg-white dark:bg-stone-800 border border-amber-500/35 text-amber-600 dark:text-amber-300 flex items-center justify-center shadow-xs hover:bg-amber-50 dark:hover:bg-stone-700 active:scale-95 transition-all"
                          >
                            <ArrowLeftRight className="w-4 h-4" />
                          </button>

                          <div className="rounded-lg bg-white dark:bg-stone-800/90 border border-border/80 px-2.5 py-1.5 space-y-0.5">
                            <span className="block text-[10px] font-black text-emerald-700 dark:text-emerald-300">
                              النهاية — إلى سورة (ويتوقف):
                            </span>
                            <div className="relative">
                              <select
                                value={rangeTo}
                                onChange={(e) => setRangeTo(Number(e.target.value))}
                                className="w-full appearance-none bg-transparent pl-6 pr-1 py-0.5 text-xs sm:text-sm font-black text-foreground outline-none cursor-pointer"
                              >
                                {surahs.filter((s) => s.number >= 1 && s.number <= 114).map((s) => (
                                  <option key={s.number} value={s.number} className="bg-white dark:bg-stone-900 text-foreground">
                                    {s.number}. سورة {s.name}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="w-4 h-4 text-emerald-500 absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                          </div>
                        </div>

                        <p className="text-[11px] font-bold text-center text-stone-600 dark:text-stone-300">
                          سيتم تشغيل <span className="font-black text-amber-600 dark:text-amber-400">{rangeQueue.length} سورة</span> متتالية من «{playRoute.from}» إلى «{playRoute.to}» ثم يتوقف تلقائياً
                        </p>
                      </div>
                    )}

                    {/* وضع الترتيب المخصص (مثال: الفاتحة ثم الناس ثم الفلق) */}
                    {playPlanMode === "custom" && (
                      <div className="space-y-2 p-2.5 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/25">
                        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                          <div className="relative w-full sm:flex-1 sm:min-w-[160px] rounded-xl bg-white dark:bg-stone-800/90 border border-border/80 px-3 py-1.5">
                            <select
                              value={customPickSurah}
                              onChange={(e) => setCustomPickSurah(Number(e.target.value))}
                              className="w-full appearance-none bg-transparent pl-6 pr-1 py-0.5 text-xs font-black text-foreground outline-none cursor-pointer"
                            >
                              {surahs.filter((s) => s.number >= 1 && s.number <= 114).map((s) => (
                                <option key={s.number} value={s.number} className="bg-white dark:bg-stone-900 text-foreground">
                                  {s.number}. سورة {s.name}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-4 h-4 text-emerald-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (!customQueueIds.includes(customPickSurah)) {
                                setCustomQueueIds((prev) => [...prev, customPickSurah]);
                              }
                            }}
                            className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center justify-center gap-1 active:scale-95 shadow-xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> إضافة للقائمة
                          </button>
                          <button
                            type="button"
                            onClick={() => setCustomQueueIds([1, 114, 113])}
                            className="w-full sm:w-auto px-2.5 py-2 rounded-xl bg-white/80 dark:bg-stone-800 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-black hover:bg-emerald-500/10"
                          >
                            مثال: الفاتحة ← الناس ← الفلق
                          </button>
                          {customQueueIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setCustomQueueIds([])}
                              className="w-full sm:w-auto px-2.5 py-2 rounded-xl bg-destructive/15 text-destructive text-[11px] font-bold"
                            >
                              مسح الكل
                            </button>
                          )}
                        </div>

                        {customQueueSurahs.length === 0 ? (
                          <p className="text-[11px] font-bold text-stone-600 dark:text-stone-300 text-center py-1">
                            اختر السور بالترتيب الذي تريده (أو اضغط مباشرة على بطاقات السور بالأسفل لإضافتها).
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {customQueueSurahs.map((s, idx) => (
                              <div
                                key={`${s.number}-${idx}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-stone-800 border border-emerald-500/35 text-[11px] font-black text-foreground shadow-2xs"
                              >
                                <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] flex items-center justify-center">
                                  {idx + 1}
                                </span>
                                <span>{s.name}</span>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveCustomQueue(idx, -1)}
                                  className="p-0.5 text-stone-500 hover:text-foreground disabled:opacity-30"
                                  title="تقديم"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === customQueueSurahs.length - 1}
                                  onClick={() => moveCustomQueue(idx, 1)}
                                  className="p-0.5 text-stone-500 hover:text-foreground disabled:opacity-30"
                                  title="تأخير"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleCustomQueueSurah(s.number)}
                                  className="p-0.5 text-destructive hover:bg-destructive/10 rounded"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* التكرار — صفّان مضغوطان بتصميم موحّد */}
                    <div className="rounded-xl border border-border/70 bg-stone-50/70 dark:bg-stone-800/40 divide-y divide-border/50 overflow-hidden">
                      <div className="flex items-center gap-2 px-2 py-1.5">
                        <span className="inline-flex items-center gap-1 w-[52px] sm:w-[66px] shrink-0 text-[10px] font-black text-foreground">
                          <Repeat className="w-3 h-3 text-amber-500" /> السورة
                        </span>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 flex-1">
                          {[
                            { v: 1, label: "1×" },
                            { v: 2, label: "2×" },
                            { v: 3, label: "3×" },
                            { v: 5, label: "5×" },
                            { v: 7, label: "7×" },
                            { v: 0, label: "∞" },
                          ].map((opt) => (
                            <button
                              key={opt.v}
                              type="button"
                              onClick={() => setSurahRepeat(opt.v)}
                              className={`h-7 rounded-lg text-[10px] font-black transition-all ${
                                surahRepeat === opt.v
                                  ? "bg-gradient-to-b from-amber-400 to-amber-500 text-stone-950 shadow-xs"
                                  : "bg-white dark:bg-stone-900/80 text-stone-600 dark:text-stone-300 border border-border/70 hover:border-amber-400"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <span className="w-9 shrink-0 text-center text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          {surahRepeat === 0 ? "∞" : `${surahRepeat}×`}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 px-2 py-1.5">
                        <span className="inline-flex items-center gap-1 w-[52px] sm:w-[66px] shrink-0 text-[10px] font-black text-foreground">
                          <Repeat className="w-3 h-3 text-emerald-500" /> القائمة
                        </span>
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 flex-1">
                          {[
                            { v: 1, label: "1×" },
                            { v: 2, label: "2×" },
                            { v: 3, label: "3×" },
                            { v: 5, label: "5×" },
                            { v: 0, label: "∞" },
                          ].map((opt) => (
                            <button
                              key={opt.v}
                              type="button"
                              onClick={() => setSectionRepeat(opt.v)}
                              className={`h-7 rounded-lg text-[10px] font-black transition-all ${
                                sectionRepeat === opt.v
                                  ? "bg-gradient-to-b from-emerald-400 to-emerald-600 text-white shadow-xs"
                                  : "bg-white dark:bg-stone-900/80 text-stone-600 dark:text-stone-300 border border-border/70 hover:border-emerald-400"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <span className="w-9 shrink-0 text-center text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                          {sectionRepeat === 0 ? "∞" : `${sectionRepeat}×`}
                        </span>
                      </div>
                    </div>

                    </div>

                    {/* زر بدء التشغيل مباشرة — ثابت أسفل اللوحة حتى يبقى في متناول اليد */}
                    <div className="shrink-0 border-t border-border/50 bg-white/95 px-3 pb-3 pt-1.5 dark:bg-stone-900/95">
                    <button
                      type="button"
                      onClick={startPlannedPlayback}
                      className="w-full h-11 rounded-xl bg-gradient-to-l from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all"
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" />
                      <span className="truncate">
                        {playPlanMode === "range"
                          ? `تشغيل ${rangeQueue.length} سورة: ${playRoute.from} ← ${playRoute.to}`
                          : playPlanMode === "custom"
                            ? `تشغيل الترتيب المخصّص (${customQueueSurahs.length} سور)`
                            : "تشغيل حسب الترتيب والتكرار"}
                      </span>
                    </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* شريط معلومات عدد السور والحالة في كبسولات دائرية ناعمة */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] sm:text-xs text-amber-950/80 dark:text-amber-200/80 px-1 font-semibold">
              <span className="surface-lux inline-flex items-center gap-1.5 px-3 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                {displaySurahs.length === 114
                  ? "جميع سور القرآن الكريم (114 سورة)"
                  : `السور المطابقة: ${displaySurahs.length}`}
              </span>
              {isShuffled && (
                <div className="flex items-center gap-1.5">
                  <span className="surface-lux flex items-center gap-1 text-amber-800 dark:text-amber-300 px-3 py-1 rounded-full">
                    <Shuffle className="w-3 h-3 shrink-0" /> الترتيب العشوائي
                  </span>
                  <button
                    onClick={handleShuffle}
                    className="text-[10px] text-amber-800 underline hover:text-amber-950 font-bold px-1.5 py-1"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>

            {/* أيقونة القوس الأندلسي المركزية — حجر العقد الزخرفي */}
            <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 flex items-center justify-center pointer-events-none">
              <div className="w-10 h-3 bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 rounded-b-full shadow-xs flex items-center justify-center border-b border-x border-amber-600/30">
                <div className="w-1.5 h-1.5 rounded-full bg-white/90 shadow-xs" />
              </div>
            </div>
          </div>

          {/* محتوى قائمة السور قابل للتمرير بسلاسة داخل الإطار الأبيض الشفاف */}
          <div className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden quran-kids-scroll p-2 sm:p-2.5 ${currentTrack ? 'pb-[230px]' : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-3'}`} data-tour="home-list">
            {loading && null}

            {error && (
              <div className="bg-destructive/10 border border-destructive/30 rounded-2xl p-6 text-center space-y-3 my-4">
                <p className="text-destructive font-bold">خطأ في تحميل البيانات</p>
                <p className="text-muted-foreground text-sm">{error}</p>
                <button
                  onClick={retry}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl transition-all shadow-md active:scale-95"
                >
                  <RefreshCw className="w-4 h-4" /> إعادة المحاولة
                </button>
              </div>
            )}

            {!loading && !error && (
              <SurahList
                surahs={displaySurahs}
                currentPlaying={currentTrack?.surahNumber ?? null}
                onSelect={handleSelect}
                customQueueOrder={playPlanMode === "custom" ? customQueueIds : undefined}
                onAddToCustomQueue={
                  playPlanMode === "custom" && plannerOpen
                    ? (s) => toggleCustomQueueSurah(s.number)
                    : undefined
                }
              />
            )}
          </div>
        </div>
      </div>


      {/* رمز ولي الأمر للإعدادات أو فك القفل */}
      {pinAction && (
        <ParentalGateModal
          title={pinAction === "exit_kids" ? "فك قفل وضع الأطفال" : "الدخول إلى الإعدادات"}
          onSuccess={() => {
            if (pinAction === "exit_kids") {
              setKidsLocked(false);
              toast({ title: "تم فك قفل الأطفال بنجاح" });
            } else if (pinAction === "settings") {
              unlockParentSession();
              navigate("/settings");
            }
            setPinAction(null);
          }}
          onCancel={() => setPinAction(null)}
        />
      )}

      {/* تذييل الموقع — يُخفى بالكامل في وضع الأطفال */}
      <AppFooter />
    </div>
  );
};

export default Index;
