import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight, Play, Pause, RotateCcw, Save, Trash2, Sparkles,
  Volume2, VolumeX, Eye, EyeOff, ZoomIn, ZoomOut, Check, ChevronLeft,
  ChevronRight, Scissors, Upload, Download, RefreshCw, Zap, CheckCircle2,
  Clock, FastForward, Rewind, Layers, Sliders, Music, FileAudio, Bookmark,
  SlidersHorizontal, Radio, Sun, Moon, GraduationCap, Baby, Link2, HardDrive,
  Info, CheckCheck, Repeat, Headphones, Wand2
} from "lucide-react";
import { getAllSurahs, getSurahByNumber, SurahInfo } from "@/data/quranData";
import { getSurahAudioUrl, getFallbackAudioUrl } from "@/data/audioUrls";
import {
  getPageAyahBoxes, savePageAyahBoxes, AyahBox, AyahPart, getAllPageSources,
  PAGE_IMAGE_SIZE, getSavedAyahCoordinates, getPageSections
} from "@/data/ayahCoordinates";
import { boxParts, splitBoxParts, appendBoxPart, boxWithParts, splitBoxPartsSmart, suggestedPartCount, partSequence } from "@/data/ayahParts";
import { getSurahTimings, saveSurahTimings, getSavedTimings, AudioSegment } from "@/data/ayahTimings";
import { getSurahLink, saveSurahLink } from "@/data/surahLink";
import { detectSpeechSegments, alignSegmentsToCount, scoreSegments, type SpeechSegment } from "@/data/audioSilence";
import { saveAudioToCache, resolvePlayableAudioUrl } from "@/data/offlineAudioCache";
import { saveSurahInfo, getSavedSurahInfo, syncSurahInfoFromServer, SurahMeta } from "@/data/surahInfo";
import {
  collectSurahAyahTargets, applyAyahTimingsToBoxes, existingTimingsFromBoxes,
  fillMissingTimings, boundariesInSilence, buildSurahTimingPayload, uniqueAyahsWithField,
} from "@/data/surahAutoLink";
import { getCustomPages } from "@/data/customPages";
import { ensureCorpus, normalizeArabic } from "@/data/quranText";
import { parseSegmentsJson, resolveSegmentAudioUrl } from "@/utils/quranSegmentsLoader";
import { toast } from "@/hooks/use-toast";
import AppNav from "@/components/AppNav";
import PartsStudio from "@/components/PartsStudio";
import { lazy, Suspense } from "react";
const SegmentsStudio = lazy(() => import("@/components/SegmentsStudio"));
import { downloadShadedMushafZip } from "@/utils/shadingHtmlExport";
import "./sync-audio-light.css";

// مساعدة لتنسيق الوقت بصيغة الدقائق والثواني والأجزاء: 00:00.00
/** رقم الصفحة من مسارها لترتيب صفحات السورة */
const pageNumberValue = (src: string): number => {
  if (src.startsWith("custom:")) return 999999;
  const m = src.match(/\d+/);
  return m ? parseInt(m[0], 10) : 999998;
};

const formatTimestamp = (sec: number | undefined): string => {
  if (sec === undefined || isNaN(sec) || !isFinite(sec) || sec < 0) return "--:--.--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(2, "0")}`;
};

/** يفكّ ترميز ملف الصوت ويحسب منحنى الطاقة (RMS) كل 20ms — بدون تشغيل الصوت إطلاقاً */
const decodeRmsFromUrl = async (url: string): Promise<{ rms: number[]; duration: number }> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`تعذر تحميل الصوت (${res.status}). ارفع الملف من «رفع ملف» ثم أعد المحاولة.`);
  const raw = await res.arrayBuffer();
  const AudioCtxCtor: typeof AudioContext | undefined =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxCtor) throw new Error("المتصفح لا يدعم تحليل الصوت");
  const ctx = new AudioCtxCtor();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await ctx.decodeAudioData(raw.slice(0));
  } finally {
    try { await ctx.close(); } catch { /* ignore */ }
  }

  const frameSec = 0.02;
  const pcm = audioBuffer.getChannelData(0);
  const frameSize = Math.max(1, Math.round(audioBuffer.sampleRate * frameSec));
  const rms: number[] = [];
  for (let i = 0; i + frameSize <= pcm.length; i += frameSize) {
    let sum = 0;
    for (let j = 0; j < frameSize; j++) {
      const v = pcm[i + j];
      sum += v * v;
    }
    rms.push(Math.sqrt(sum / frameSize));
  }
  if (rms.length < 5) throw new Error("ملف الصوت قصير جداً أو غير صالح");
  return { rms, duration: audioBuffer.duration };
};

interface DetectionRow {
  ayah: number;
  label: string;
  start: number;
  end: number;
  boxCount: number;
  /** جودة التقسيم 0..100 (عمق الصمت قبل الآية + انتظام طولها) */
  confidence?: number;
}

interface DetectionPreview {
  rows: DetectionRow[];
  segments: number;
  includeBasmalah: boolean;
}

/**
 * حقل توقيت بوحدات الثانية: لا يعدّل القيمة إلا بعد التأكيد (Enter أو الخروج من الحقل).
 * الحقل القديم كان يحفظ كل ضغطة مفتاح، فيتغير التوقيت بمجرد اللمس أو الكتابة الناقصة.
 */
function TimingNumberInput({
  value,
  onCommit,
  className,
  placeholder,
}: {
  value: number | undefined;
  onCommit: (next: number) => void;
  className?: string;
  placeholder?: string;
}) {
  const asText = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? "" : String(v));
  const [draft, setDraft] = useState<string>(asText(value));
  const editingRef = useRef(false);

  useEffect(() => {
    if (!editingRef.current) setDraft(asText(value));
  }, [value]);

  const revert = () => setDraft(asText(value));

  const commit = () => {
    editingRef.current = false;
    const text = draft.trim().replace(",", ".");
    if (!text) { revert(); return; }
    const num = Number(text);
    if (!Number.isFinite(num) || num < 0) { revert(); return; }
    const rounded = Number(num.toFixed(2));
    if (rounded !== value) onCommit(rounded);
  };

  return (
    <input
      type="number"
      step="0.05"
      value={draft}
      placeholder={placeholder}
      onFocus={() => { editingRef.current = true; }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
        else if (e.key === "Escape") { e.preventDefault(); revert(); (e.target as HTMLInputElement).blur(); }
      }}
      className={className}
    />
  );
}

export default function AudioShadingSyncPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // نفتح آخر سورة عمل عليها المستخدم حتى لا نبدأ من الفاتحة في كل مرة
  const lastSurah = (() => {
    try {
      return Number(localStorage.getItem("mushaf:syncStudio:lastSurah:v1")) || 1;
    } catch {
      return 1;
    }
  })();
  const initialSurah = Number(searchParams.get("surah")) || lastSurah;

  const surahsList = useMemo(() => getAllSurahs(), []);
  const [selectedSurahNum, setSelectedSurahNum] = useState<number>(initialSurah);

  useEffect(() => {
    try {
      localStorage.setItem("mushaf:syncStudio:lastSurah:v1", String(selectedSurahNum));
    } catch {
      /* ignore */
    }
  }, [selectedSurahNum]);
  const selectedSurah = useMemo(() => getSurahByNumber(selectedSurahNum), [selectedSurahNum]);

  const segmentImportInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImportRef = useRef<{ data: any; surah: number } | null>(null);

  // وضع المزامنة النشط: إما المعلم أو الطفل
  const [activeSyncSpeaker, setActiveSyncSpeaker] = useState<"teacher" | "kids">("teacher");

  // مصادر الصوت المستقلة: للمعلم وللطفل
  const [teacherSourceType, setTeacherSourceType] = useState<"app" | "custom">("app");
  const [teacherCustomFile, setTeacherCustomFile] = useState<File | null>(null);
  const [teacherCustomUrl, setTeacherCustomUrl] = useState<string>("");

  const [kidsSourceType, setKidsSourceType] = useState<"app" | "custom">("app");
  const [kidsCustomFile, setKidsCustomFile] = useState<File | null>(null);
  const [kidsCustomUrl, setKidsCustomUrl] = useState<string>("");

  // مشغل الصوت الرئيسي مع نقطة الإيقاف المحددة (تمنع إيقاف الصوت التلقائي عند التشغيل العادي)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const boxStopAtRef = useRef<number | null>(null);
  const loopingBoxRef = useRef<{ start: number; end: number } | null>(null);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);

  // نظام الربط التلقائي المتسلسل بين الآيات (عند نهاية الآية N تُضبط بداية N+1 فوراً لمطابقة نفس اللحظة)
  const [autoChain, setAutoChain] = useState<boolean>(true);

  // صفحات ومربعات التظليل الخاصة بالسورة
  const [allPages, setAllPages] = useState<string[]>([]);
  const [activePageSrc, setActivePageSrc] = useState<string>("/pages/0.jpg");
  /**
   * 🗂️ مربّعات **كل صفحات السورة** في حالة واحدة (الصفحة النشطة وغيرها).
   * السور الطويلة تمتد على صفحتين أو أكثر، وكان الاستوديو يحمّل صفحة واحدة فقط
   * فلا تظهر آيات الصفحة الثانية ولا تُحفظ توقيتاتها. الآن تُحمَّل صفحات السورة
   * كلها وتُحرَّر وتُحفظ معاً في حفظة واحدة.
   */
  const [pageBoxMap, setPageBoxMap] = useState<Record<string, AyahBox[]>>({});
  const pageBoxMapRef = useRef<Record<string, AyahBox[]>>(pageBoxMap);
  const pageBoxes = useMemo(() => pageBoxMap[activePageSrc] ?? [], [pageBoxMap, activePageSrc]);
  /** مُحدِّث متوافق مع الاستدعاءات القديمة: يكتب في مربّعات الصفحة النشطة */
  const setPageBoxes = useCallback(
    (updater: AyahBox[] | ((prev: AyahBox[]) => AyahBox[])) => {
      setPageBoxMap((prev) => {
        const current = prev[activePageSrc] ?? [];
        const next = typeof updater === "function" ? updater(current) : updater;
        if (next === current) return prev;
        const updated = { ...prev, [activePageSrc]: next };
        pageBoxMapRef.current = updated;
        return updated;
      });
    },
    [activePageSrc],
  );
  /** مُحدِّث مربّعات أي صفحة (سواء كانت النشطة أو الأخرى من نفس السورة) */
  const setBoxesForPage = useCallback(
    (page: string, updater: AyahBox[] | ((prev: AyahBox[]) => AyahBox[])) => {
      setPageBoxMap((prev) => {
        const current = prev[page] ?? [];
        const next = typeof updater === "function" ? updater(current) : updater;
        if (next === current) return prev;
        const updated = { ...prev, [page]: next };
        pageBoxMapRef.current = updated;
        return updated;
      });
    },
    [],
  );
  const [selectedBoxIndex, setSelectedBoxIndex] = useState<number>(0);
  const [previewNightMode, setPreviewNightMode] = useState(false);
  // دليل اختصارات لوحة المفاتيح (يُفتح ويُغلق من بطاقة سلسلة الربط)
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isAutoLinking, setIsAutoLinking] = useState(false);
  const [autoLinkReport, setAutoLinkReport] = useState<{
    speaker: "teacher" | "kids";
    targets: number;
    linked: number;
    pages: number;
    segments: number;
    firstStart: number;
    lastEnd: number;
    kept: number;
    roughBoundaries: number;
  } | null>(null);
  const [isPartsAnalyzing, setIsPartsAnalyzing] = useState(false);
  const [detection, setDetection] = useState<DetectionPreview | null>(null);
  const [detectedSpeech, setDetectedSpeech] = useState<SpeechSegment[] | null>(null);
  // منحنى الطاقة الأخير — لحساب ثقة التقسيم عند إعادة توزيع المعاينة دون إعادة تحليل الصوت
  const detectedRmsRef = useRef<number[] | null>(null);

  // معلومات السورة المحفوظة (المحلية والسحابية)
  const [savedMeta, setSavedMeta] = useState<SurahMeta | null>(null);

  // مقياس معاينة صفحة المصحف
  const [scale, setScale] = useState(0.42);

  // جلب كافة مصادر الصفحات والبيانات المحفوظة
  useEffect(() => {
    try {
      fetch("/api/quran-pages")
        .then(r => r.ok ? r.json() : [])
        .then((folderPages: string[]) => {
          const codePages = [...getAllPageSources(), ...folderPages].map(s => (s.includes("fatiha") || s.includes("0.jpg")) ? "/pages/0.jpg" : s);
          const custom = getCustomPages().map((p) => p.src);
          const combined = Array.from(new Set([...codePages, ...custom])).sort((a, b) => {
            const getNum = (s: string) => {
              if (s.includes("0.jpg") || s.includes("fatiha")) return 0;
              if (s.startsWith("custom:")) return 999999;
              const m = s.match(/\d+/);
              return m ? parseInt(m[0], 10) : 999998;
            };
            return getNum(a) - getNum(b);
          });
          setAllPages(combined);
        })
        .catch(() => {});

      const codePages = getAllPageSources().map(s => (s.includes("fatiha") || s.includes("0.jpg")) ? "/pages/0.jpg" : s);
      const custom = getCustomPages().map((p) => p.src);
      const combined = Array.from(new Set([...codePages, ...custom])).sort((a, b) => {
        const getNum = (s: string) => {
          if (s.includes("0.jpg") || s.includes("fatiha")) return 0;
          if (s.startsWith("custom:")) return 999999;
          const m = s.match(/\d+/);
          return m ? parseInt(m[0], 10) : 999998;
        };
        return getNum(a) - getNum(b);
      });
      setAllPages(combined);

      // 🗂️ تحميل مربّعات السورة من **كل** الصفحات التي تمتد عليها (لا صفحة واحدة)
      const saved = getSavedAyahCoordinates();
      const loadPage = (p: string) => saved[p] || getPageAyahBoxes(p);
      const map: Record<string, AyahBox[]> = {};
      let firstPage = "";
      for (const p of combined) {
        const boxes = loadPage(p);
        if (boxes.some((b) => b.surah === selectedSurahNum)) {
          map[p] = boxes;
          if (!firstPage) firstPage = p;
        }
      }
      const target = map[activePageSrc] ? activePageSrc : (firstPage || combined[0] || "/pages/0.jpg");
      if (!map[target]) map[target] = loadPage(target);
      pageBoxMapRef.current = map;
      setPageBoxMap(map);
      setActivePageSrc(target);
      const firstIdx = map[target].findIndex((b) => b.surah === selectedSurahNum);
      setSelectedBoxIndex(firstIdx >= 0 ? firstIdx : 0);
    } catch {
      const fallback = "/pages/0.jpg";
      pageBoxMapRef.current = { [fallback]: getPageAyahBoxes(fallback) };
      setPageBoxMap({ [fallback]: getPageAyahBoxes(fallback) });
      setActivePageSrc(fallback);
    }
  }, [selectedSurahNum]);

  const cleanPersistentUrl = (u?: string | null): string | undefined => {
    if (!u || u.startsWith("blob:") || u.includes("your-server.com")) return undefined;
    return u;
  };

  // جلب روابط الصوت ومعلومات السورة المسجلة سابقاً للسورة الحالية
  useEffect(() => {
    let alive = true;
    // 1. جلب معلومات السورة المحفوظة
    const info = getSavedSurahInfo(selectedSurahNum);
    setSavedMeta(info);

    const timings = getSavedTimings()[selectedSurahNum];
    const link = getSurahLink(selectedSurahNum);

    // 2. استرجاع صوت المعلم (نُعطي الأولوية للكاش المحلي بدل روابط blob المنتهية)
    const persistentTeacher = cleanPersistentUrl(timings?.teacherAudioUrl) || cleanPersistentUrl(link?.teacherUrl);
    if (persistentTeacher) {
      setTeacherCustomUrl(persistentTeacher);
      setTeacherSourceType("custom");
    } else {
      resolvePlayableAudioUrl(selectedSurahNum, "", "teacher").then((resolved) => {
        if (!alive) return;
        if (resolved && (resolved.startsWith("blob:") || resolved.startsWith("/local-disk-audio/") || resolved.startsWith("/__local_audio__/"))) {
          setTeacherCustomUrl(resolved);
          setTeacherSourceType("custom");
        }
      }).catch(() => {});
    }

    // 3. استرجاع صوت الطفل
    const persistentKids = cleanPersistentUrl(timings?.kidsAudioUrl) || cleanPersistentUrl(link?.kidsUrl);
    if (persistentKids) {
      setKidsCustomUrl(persistentKids);
      setKidsSourceType("custom");
    } else {
      resolvePlayableAudioUrl(selectedSurahNum, "", "kids").then((resolved) => {
        if (!alive) return;
        if (resolved && (resolved.startsWith("blob:") || resolved.startsWith("/local-disk-audio/") || resolved.startsWith("/__local_audio__/"))) {
          setKidsCustomUrl(resolved);
          setKidsSourceType("custom");
        }
      }).catch(() => {});
    }
    return () => { alive = false; };
  }, [selectedSurahNum]);

  const [resolvedAppAudioUrl, setResolvedAppAudioUrl] = useState<string>("");
  useEffect(() => {
    let alive = true;
    const remote = getSurahAudioUrl(selectedSurahNum);
    setResolvedAppAudioUrl(remote);
    resolvePlayableAudioUrl(selectedSurahNum, remote, activeSyncSpeaker).then((resolved) => {
      if (alive && resolved) setResolvedAppAudioUrl(resolved);
    }).catch(() => {});
    return () => { alive = false; };
  }, [selectedSurahNum, activeSyncSpeaker]);

  // تحديث مربعات الصفحة عند تبديل الصفحة (نُبقي التعديلات غير المحفوظة في الذاكرة)
  const handlePageChange = (src: string) => {
    const cached = pageBoxMapRef.current[src];
    const boxes = cached && cached.length ? cached : getPageAyahBoxes(src);
    if (!cached) setBoxesForPage(src, boxes);
    setActivePageSrc(src);
    setDetection(null);
    setDetectedSpeech(null);
    const firstMatch = boxes.findIndex((b) => b.surah === selectedSurahNum);
    setSelectedBoxIndex(firstMatch >= 0 ? firstMatch : 0);
  };

  /** اختيار مربّع من أي صفحة: نبدّل المعاينة إلى صفحته ونحدّده معاً */
  const selectBox = (page: string, index: number) => {
    if (page !== activePageSrc) setActivePageSrc(page);
    setSelectedBoxIndex(index);
  };

  // رابط الصوت الفعال حالياً حسب وضع المتحدث النشط - إلزام تشغيل الملف المختار فقط عند وضع ملف مخصص
  const activeAudioUrl = useMemo(() => {
    const appFallback = resolvedAppAudioUrl || getSurahAudioUrl(selectedSurahNum);
    if (activeSyncSpeaker === "kids") {
      if (kidsSourceType === "custom") {
        return kidsCustomUrl || "";
      }
      return appFallback;
    } else {
      if (teacherSourceType === "custom") {
        return teacherCustomUrl || "";
      }
      return appFallback;
    }
  }, [activeSyncSpeaker, teacherSourceType, teacherCustomUrl, kidsSourceType, kidsCustomUrl, selectedSurahNum, resolvedAppAudioUrl]);

  // تبديل المتحدث النشط للمزامنة مع التبديل الفوري للملف المخصص
  const handleSwitchSpeaker = (speaker: "teacher" | "kids") => {
    boxStopAtRef.current = null;
    loopingBoxRef.current = null;
    setIsLooping(false);
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    setActiveSyncSpeaker(speaker);
    setCurrentTime(0);

    const targetUrl = speaker === "kids"
      ? (kidsSourceType === "custom" ? (kidsCustomUrl || "") : getSurahAudioUrl(selectedSurahNum))
      : (teacherSourceType === "custom" ? (teacherCustomUrl || "") : getSurahAudioUrl(selectedSurahNum));

    if (audioRef.current && targetUrl) {
      audioRef.current.src = targetUrl;
      audioRef.current.load();
    }
  };

  // معالجة رفع ملف صوتي للمعلم - يعمل فوراً وبشكل حصري
  const handleTeacherFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (teacherCustomUrl && teacherCustomUrl.startsWith("blob:")) {
      try { URL.revokeObjectURL(teacherCustomUrl); } catch { /* ignore */ }
    }
    const url = URL.createObjectURL(f);
    setTeacherCustomFile(f);
    setTeacherCustomUrl(url);
    setTeacherSourceType("custom");
    boxStopAtRef.current = null;
    loopingBoxRef.current = null;
    setIsLooping(false);

    if (activeSyncSpeaker === "teacher" && audioRef.current) {
      audioRef.current.src = url;
      audioRef.current.load();
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      setIsPlaying(false);
    }
    toast({
      title: "تم تحميل وتفعيل ملف المعلم المختار حصرياً",
      description: `${f.name} (${(f.size / (1024 * 1024)).toFixed(2)} MB) - جاهز للتشغيل والمزامنة الفورية`,
    });
  };

  // معالجة رفع ملف صوتي للطفل - يعمل فوراً وبشكل حصري
  const handleKidsFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (kidsCustomUrl && kidsCustomUrl.startsWith("blob:")) {
      try { URL.revokeObjectURL(kidsCustomUrl); } catch { /* ignore */ }
    }
    const url = URL.createObjectURL(f);
    setKidsCustomFile(f);
    setKidsCustomUrl(url);
    setKidsSourceType("custom");
    boxStopAtRef.current = null;
    loopingBoxRef.current = null;
    setIsLooping(false);

    if (activeSyncSpeaker === "kids" && audioRef.current) {
      audioRef.current.src = url;
      audioRef.current.load();
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      setIsPlaying(false);
    }
    toast({
      title: "تم تحميل وتفعيل ملف الطفل المختار حصرياً",
      description: `${f.name} (${(f.size / (1024 * 1024)).toFixed(2)} MB) - جاهز للتشغيل والمزامنة الفورية`,
    });
  };

  /**
   * تطبيق مقاطع JSON (schema_version/role/segments) على توقيتات السورة.
   * يطابق كل مقطع بآية عبر نصّ الآية (text)، ويكتب start_sec/end_sec
   * في audioStart/audioEnd (معلم) أو kidsStart/kidsEnd (طفل) لجميع صفحات السورة.
   */
  const applyImportedSegments = useCallback(async (pending: { data: any; surah: number }) => {
    const { data, surah } = pending;
    const role: "teacher" | "kids" = data?.role === "kids" ? "kids" : "teacher";

    if (typeof data?.audio_url === "string" && data.audio_url) {
      const resolvedUrl = resolveSegmentAudioUrl(data as any, getFallbackAudioUrl(surah));
      if (role === "kids") {
        setKidsCustomUrl(resolvedUrl);
        setKidsSourceType("custom");
      } else {
        setTeacherCustomUrl(resolvedUrl);
        setTeacherSourceType("custom");
      }
    }

    const corpus = await ensureCorpus();
    const surahText = corpus.find((s) => s.std === surah || s.app === surah);
    const ayahs = surahText?.ayahs ?? [];
    const normToAyah = new Map<string, number>();
    ayahs.forEach((a) => normToAyah.set(normalizeArabic(a.text), a.n));
    const BASMALA = normalizeArabic("بسم الله الرحمن الرحيم");

    const timingMap = new Map<number, { start: number; end: number }>();
    let unmatched = 0;
    for (const seg of Array.isArray(data?.segments) ? data.segments : []) {
      const segText = String(seg?.text || "");
      const n = normalizeArabic(segText);
      let ayah: number | null = null;
      if (n && normToAyah.has(n)) {
        ayah = normToAyah.get(n)!;
      } else if (n) {
        for (const [t, num] of normToAyah) {
          if (t && (t.includes(n) || n.includes(t))) { ayah = num; break; }
        }
      }
      if (ayah === null && n) {
        const hasBasmalaBox = Object.values(pageBoxMapRef.current).some((pages) =>
          Array.isArray(pages) && pages.some((b: AyahBox) => b.surah === surah && b.ayah === 0),
        );
        if (hasBasmalaBox && (n === BASMALA || (n.startsWith(BASMALA) && n.length <= BASMALA.length + 8))) {
          ayah = 0;
        }
      }
      if (ayah === null) { unmatched++; continue; }
      if (!timingMap.has(ayah)) {
        const s = Number(seg?.start_sec);
        const e = Number(seg?.end_sec);
        if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
          timingMap.set(ayah, { start: s, end: e });
        } else {
          unmatched++;
        }
      }
    }

    dirtySyncRef.current = true;
    setPageBoxMap((prev) => {
      const next: Record<string, AyahBox[]> = { ...prev };
      let changed = false;
      Object.keys(next).forEach((page) => {
        let pageChanged = false;
        next[page] = (next[page] ?? []).map((b: AyahBox) => {
          if (b.surah !== surah) return b;
          const t = timingMap.get(b.ayah);
          if (!t) return b;
          pageChanged = true;
          const start = Number(t.start.toFixed(2));
          const end = Number(t.end.toFixed(2));
          return role === "kids"
            ? { ...b, kidsStart: start, kidsEnd: end }
            : { ...b, audioStart: start, audioEnd: end };
        });
        if (pageChanged) changed = true;
      });
      if (changed) pageBoxMapRef.current = next;
      return changed ? next : prev;
    });

    toast({
      title: "تم استيراد المقاطع",
      description: `تم تطبيق ${timingMap.size} آية (${role === "kids" ? "طفل" : "معلم"})${unmatched ? ` — ${unmatched} مقطع غير مطابق` : ""}. اضغط «حفظ الكل» للاحتفاظ.` ,
    });
  }, []);

  const handleImportSegmentsJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    let parsedResult;
    try {
      parsedResult = parseSegmentsJson(await file.text());
    } catch {
      toast({ title: "ملف غير صالح", description: "تعذّر قراءة JSON", variant: "destructive" });
      return;
    }
    if (!parsedResult.ok || !parsedResult.file) {
      toast({ title: "ملف غير صالح", description: parsedResult.errors.join(" • "), variant: "destructive" });
      return;
    }
    const data: any = parsedResult.file;
    const surahFromFile = parseInt(String(data?.surah_file || "").replace(/\D/g, ""), 10);
    const targetSurah = Number.isFinite(surahFromFile) && surahFromFile > 0 ? surahFromFile : selectedSurahNum;
    pendingImportRef.current = { data, surah: targetSurah };
    if (targetSurah !== selectedSurahNum) {
      setSelectedSurahNum(targetSurah);
    } else {
      await applyImportedSegments({ data, surah: targetSurah });
      pendingImportRef.current = null;
    }
  };

  // تطبيق استيراد مقاطع معلّق بعد تحميل مربعات السورة
  useEffect(() => {
    const pending = pendingImportRef.current;
    if (!pending || pending.surah !== selectedSurahNum) return;
    const hasBoxes = Object.values(pageBoxMap).some((pages) =>
      Array.isArray(pages) && pages.some((b: AyahBox) => b.surah === pending.surah),
    );
    if (!hasBoxes) return;
    void applyImportedSegments(pending).then(() => {
      pendingImportRef.current = null;
    });
  }, [selectedSurahNum, pageBoxMap, applyImportedSegments]);

  // المربعات التابعة للسورة المحددة في الصفحة الحالية
  const surahBoxes = useMemo(() => {
    const out: { box: AyahBox; originalIndex: number; page: string }[] = [];
    Object.keys(pageBoxMap).forEach((page) => {
      (pageBoxMap[page] ?? []).forEach((box, idx) => {
        if (box.surah === selectedSurahNum) out.push({ box, originalIndex: idx, page });
      });
    });
    // ترتيب الآيات ثم ترتيب الأسطر داخل الآية (السورة قد تمتد على صفحتين)
    return out.sort((a, b) => a.box.ayah - b.box.ayah || a.box.y - b.box.y);
  }, [pageBoxMap, selectedSurahNum]);

  /**
   * صفّ واحد لكل آية: الآية الممتدة على سطرين (أو أكثر) لها أكثر من مربّع تظليل،
   * وكانت تظهر مرتين في الجدول بتوقيتين متطابقين. التوقيت يُعمَّم أصلاً على كل
   * مربّعات الآية، فنجمعها هنا في صفّ واحد بمدى موحّد (أول بداية وآخر نهاية).
   */
  const groupedSurahBoxes = useMemo(() => {
    const map = new Map<string, { box: AyahBox; targets: { page: string; index: number }[] }>();
    surahBoxes.forEach(({ box, originalIndex, page }) => {
      const key = `${box.surah}-${box.ayah}`;
      const cur = map.get(key);
      if (!cur) {
        map.set(key, { box, targets: [{ page, index: originalIndex }] });
        return;
      }
      cur.targets.push({ page, index: originalIndex });
      const minDef = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.min(a, b));
      const maxDef = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.max(a, b));
      cur.box = {
        ...cur.box,
        audioStart: minDef(cur.box.audioStart, box.audioStart),
        audioEnd: maxDef(cur.box.audioEnd, box.audioEnd),
        kidsStart: minDef(cur.box.kidsStart, box.kidsStart),
        kidsEnd: maxDef(cur.box.kidsEnd, box.kidsEnd),
      };
    });
    return [...map.values()]
      .sort((a, b) => a.box.ayah - b.box.ayah)
      .map((g) => ({
        box: g.box,
        targets: g.targets,
        boxCount: g.targets.length,
        page: g.targets[0].page,
      }));
  }, [surahBoxes]);

  /** صفحات السورة مرتبة (سورة على صفحتين أو أكثر) */
  const surahPagesList = useMemo(() => {
    const pages = Object.keys(pageBoxMap).filter((p) =>
      (pageBoxMap[p] ?? []).some((b) => b.surah === selectedSurahNum),
    );
    return pages.sort((a, b) => pageNumberValue(a) - pageNumberValue(b));
  }, [pageBoxMap, selectedSurahNum]);

  /** تقدّم الربط في صفحة واحدة من صفحات السورة */
  const pageProgress = (page: string) => {
    const boxes = (pageBoxMap[page] ?? []).filter((b) => b.surah === selectedSurahNum && b.ayah > 0);
    const ayahs = Array.from(new Set(boxes.map((b) => b.ayah)));
    const isKid = activeSyncSpeaker === "kids";
    const done = ayahs.filter((a) => boxes.some((b) => b.ayah === a && (isKid
      ? b.kidsStart !== undefined && b.kidsEnd !== undefined
      : b.audioStart !== undefined && b.audioEnd !== undefined))).length;
    return { done, total: ayahs.length };
  };

  const selectedBox = pageBoxes[selectedBoxIndex] || null;

  // إحصائيات الربط لكل من المعلم والطفل مبنية على الآيات الفريدة (يحسب نفس رقم الآية والسورة كوحدة واحدة)
  const syncStats = useMemo(() => {
    const totalBoxes = surahBoxes.length;
    // قائمة الآيات الفريدة الموجودة في السورة (بلا البسملة/المربعات غير المرقّمة)
    const uniqueAyahs = Array.from(new Set(surahBoxes.map(({ box }) => box.ayah)))
      .filter((a) => a > 0)
      .sort((a, b) => a - b);
    const totalAyahs = uniqueAyahs.length;

    const teacherSyncedAyahs = uniqueAyahs.filter(ayahNum =>
      surahBoxes.some(({ box }) => box.ayah === ayahNum && box.audioStart !== undefined && box.audioEnd !== undefined)
    );

    const kidsSyncedAyahs = uniqueAyahs.filter(ayahNum =>
      surahBoxes.some(({ box }) => box.ayah === ayahNum && box.kidsStart !== undefined && box.kidsEnd !== undefined)
    );

    const currentSynced = activeSyncSpeaker === "kids" ? kidsSyncedAyahs.length : teacherSyncedAyahs.length;
    const currentPercent = totalAyahs > 0 ? Math.round((currentSynced / totalAyahs) * 100) : 0;

    // ⏱ حساب مستقل لكل متحدث: مجموع المدة الزمنية المرصودة ومتوسط الآية
    const sumDuration = (field: "teacher" | "kids") => {
      let total = 0;
      let counted = 0;
      uniqueAyahs.forEach((ayahNum) => {
        const hit = surahBoxes.find(({ box }) => {
          if (box.ayah !== ayahNum) return false;
          return field === "teacher"
            ? box.audioStart !== undefined && box.audioEnd !== undefined
            : box.kidsStart !== undefined && box.kidsEnd !== undefined;
        });
        if (!hit) return;
        const s = field === "teacher" ? hit.box.audioStart! : hit.box.kidsStart!;
        const e = field === "teacher" ? hit.box.audioEnd! : hit.box.kidsEnd!;
        if (typeof s === "number" && typeof e === "number" && e > s) {
          total += e - s;
          counted++;
        }
      });
      return { total, avg: counted > 0 ? total / counted : 0 };
    };
    const teacherTime = sumDuration("teacher");
    const kidsTime = sumDuration("kids");

    return {
      totalBoxes,
      totalAyahs,
      teacherSyncedCount: teacherSyncedAyahs.length,
      kidsSyncedCount: kidsSyncedAyahs.length,
      teacherPercent: totalAyahs > 0 ? Math.round((teacherSyncedAyahs.length / totalAyahs) * 100) : 0,
      kidsPercent: totalAyahs > 0 ? Math.round((kidsSyncedAyahs.length / totalAyahs) * 100) : 0,
      teacherSeconds: teacherTime.total,
      kidsSeconds: kidsTime.total,
      teacherAvg: teacherTime.avg,
      kidsAvg: kidsTime.avg,
      currentSynced,
      currentPercent,
      teacherSyncedAyahs,
      kidsSyncedAyahs,
    };
  }, [surahBoxes, activeSyncSpeaker]);

  // التحكم في تشغيل الصوت الكامل دون توقف مع التحقق من وجود الملف عند تفعيل الوضع المخصص
  const togglePlay = () => {
    if (!audioRef.current) return;
    const isCustomMode = activeSyncSpeaker === "kids" ? kidsSourceType === "custom" : teacherSourceType === "custom";
    const hasCustomUrl = activeSyncSpeaker === "kids" ? !!kidsCustomUrl : !!teacherCustomUrl;

    if (isCustomMode && !hasCustomUrl) {
      toast({
        title: "يرجى اختيار ملف الصوت أولاً",
        description: `لقد اخترت وضع الملف المخصص لـ${activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"}. انقر على "رفع ملف" لاختيار الملف ليعمل حصرياً.`,
        variant: "destructive",
      });
      return;
    }

    // مسح أي توقيت إيقاف مؤقت أو تكرار حتى يستمر الصوت بالكامل دون انقطاع
    boxStopAtRef.current = null;
    loopingBoxRef.current = null;
    setIsLooping(false);

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch((e) => {
        console.warn("Play error:", e);
      });
    }
  };

  const seek = (time: number) => {
    if (!audioRef.current) return;
    boxStopAtRef.current = null;
    const clamped = Math.max(0, Math.min(duration || 9999, time));
    audioRef.current.currentTime = clamped;
    setCurrentTime(clamped);
  };

  // تغيير سرعة التشغيل لتسهيل الضبط فائق الدقة
  const handlePlaybackRateChange = (r: number) => {
    setPlaybackRate(r);
    if (audioRef.current) {
      audioRef.current.playbackRate = r;
    }
  };

  // تحديث وقت المربع: عند وجود نفس رقم الآية والسورة يعمم التوقيت على جميع مربعات تلك الآية
  const dirtySyncRef = useRef(false);
  // null في start/end يعني "امسح هذه القيمة" — undefined يعني "لا تغيّرها"
  const updateBoxTiming = (
    page: string,
    index: number,
    start?: number | null,
    end?: number | null,
    speakerOverride?: "teacher" | "kids",
  ) => {
    dirtySyncRef.current = true;
    const sp = speakerOverride || activeSyncSpeaker;
    const targetBox = (pageBoxMapRef.current[page] ?? [])[index];
    if (!targetBox) return;
    const targetSurah = targetBox.surah;
    const targetAyah = targetBox.ayah;
    const s = start === null ? null : start !== undefined ? Number(start.toFixed(2)) : undefined;
    const e = end === null ? null : end !== undefined ? Number(end.toFixed(2)) : undefined;

    // التعميم يشمل كل صفحات السورة: الآية الممتدة على صفحتين لها التوقيت نفسه
    setPageBoxMap((prev) => {
      let changed = false;
      const next: Record<string, AyahBox[]> = {};
      Object.keys(prev).forEach((key) => {
        let pageChanged = false;
        const boxes = prev[key].map((b) => {
          if (b.surah !== targetSurah || b.ayah !== targetAyah) return b;
          const updated: AyahBox = sp === "kids"
            ? { ...b,
                ...(s === null ? { kidsStart: undefined } : s !== undefined ? { kidsStart: s } : {}),
                ...(e === null ? { kidsEnd: undefined } : e !== undefined ? { kidsEnd: e } : {}) }
            : { ...b,
                ...(s === null ? { audioStart: undefined } : s !== undefined ? { audioStart: s } : {}),
                ...(e === null ? { audioEnd: undefined } : e !== undefined ? { audioEnd: e } : {}) };
          const differs = updated.audioStart !== b.audioStart || updated.audioEnd !== b.audioEnd
            || updated.kidsStart !== b.kidsStart || updated.kidsEnd !== b.kidsEnd;
          if (!differs) return b;
          pageChanged = true;
          return updated;
        });
        next[key] = boxes;
        if (pageChanged) changed = true;
      });
      if (!changed) return prev;
      pageBoxMapRef.current = next;
      return next;
    });
  };

  /** مسح توقيت المتحدث النشط لمربّعات الآية في كل صفحات السورة */
  const clearBoxTiming = (page: string, index: number, speaker: "teacher" | "kids") => {
    dirtySyncRef.current = true;
    const targetBox = (pageBoxMapRef.current[page] ?? [])[index];
    if (!targetBox) return;
    setPageBoxMap((prev) => {
      let changed = false;
      const next: Record<string, AyahBox[]> = {};
      Object.keys(prev).forEach((key) => {
        let pageChanged = false;
        next[key] = prev[key].map((b) => {
          if (b.surah !== targetBox.surah || b.ayah !== targetBox.ayah) return b;
          const updated: AyahBox = { ...b };
          if (speaker === "kids") {
            delete updated.kidsStart;
            delete updated.kidsEnd;
          } else {
            delete updated.audioStart;
            delete updated.audioEnd;
          }
          pageChanged = true;
          return updated;
        });
        if (pageChanged) changed = true;
      });
      if (!changed) return prev;
      pageBoxMapRef.current = next;
      return next;
    });
  };

  /**
   * أجزاء الآية الطويلة: تُحفظ داخل كل مربّعات نفس الآية (تماماً كالتوقيتات)
   * حتى يتلو المعلم الجزء الأول ثم يعيده الطفل، ثم الجزء الثاني وهكذا.
   */
  const updateBoxParts = (parts: AyahPart[]) => {
    if (!selectedBox) return;
    dirtySyncRef.current = true;
    const targetSurah = selectedBox.surah;
    const targetAyah = selectedBox.ayah;
    setPageBoxes((prev) => prev.map((b) => (
      b.surah === targetSurah && b.ayah === targetAyah ? boxWithParts(b, parts) : b
    )));
  };

  /**
   * المرحلة 2: ربط مقطع أو أكثر بآية.
   * يُكتب الربط في `parts` لكل مربّعات الآية وفي كل صفحات السورة (مثل التوقيتات)،
   * فيعمل التناوب معلم ← طفل لكل الأجزاء في المشغّل مباشرة.
   */
  const applyPartsToAyah = (ayah: number, parts: AyahPart[]) => {
    if (!Number.isFinite(ayah) || ayah <= 0) return;
    dirtySyncRef.current = true;
    setPageBoxMap((prev) => {
      let changed = false;
      const next: Record<string, AyahBox[]> = {};
      Object.keys(prev).forEach((page) => {
        let pageChanged = false;
        next[page] = prev[page].map((b) => {
          if (b.surah !== selectedSurahNum || b.ayah !== ayah) return b;
          pageChanged = true;
          return boxWithParts(b, parts);
        });
        if (pageChanged) changed = true;
      });
      if (!changed) return prev;
      pageBoxMapRef.current = next;
      return next;
    });
  };

  /** الآيات الفريدة في السورة — قائمة الاختيار في استوديو المقاطع */
  const studioAyahs = useMemo(
    () => groupedSurahBoxes
      .filter((g) => g.box.ayah > 0)
      .map((g) => ({ ayah: g.box.ayah, partsCount: g.box.parts?.length ?? 0 })),
    [groupedSurahBoxes],
  );

  /** اختيار آية من الاستوديو: نحدّد أول مربّع لها في الصفحة النشطة، وإلا نفتح صفحتها */
  const selectAyahForStudio = (ayah: number) => {
    const inActive = pageBoxes.findIndex((b) => b.surah === selectedSurahNum && b.ayah === ayah);
    if (inActive >= 0) {
      setSelectedBoxIndex(inActive);
      return;
    }
    const other = surahBoxes.find((row) => row.box.surah === selectedSurahNum && row.box.ayah === ayah);
    if (other) selectBox(other.page, other.originalIndex);
  };

  const [exportingMushafZip, setExportingMushafZip] = useState(false);

  /** تصدير المصحف المظلَّل من صفحة ربط الصوت: نفس ZIP المصحف (HTML + صور + تظليل) */
  const exportShadedMushafZip = async () => {
    setExportingMushafZip(true);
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
    } finally {
      setExportingMushafZip(false);
    }
  };

  /** تصدير JSON نظيف: مقاطع المعلم والطفل المتسلسلة + أجزاء كل آية */
  const exportSegmentsJson = (segments: {
    teacher: { start: number; end: number }[];
    kids: { start: number; end: number }[];
  }) => {
    const payload = {
      surah: selectedSurahNum,
      surahName: selectedSurah?.name || "",
      exportedAt: new Date().toISOString(),
      segments: {
        teacher: segments.teacher.map((s, i) => ({ id: `segment_${i + 1}`, start: s.start, end: s.end })),
        kids: segments.kids.map((s, i) => ({ id: `segment_${i + 1}`, start: s.start, end: s.end })),
      },
      ayahs: studioAyahs.map((a) => {
        const row = groupedSurahBoxes.find((g) => g.box.ayah === a.ayah);
        const parts = row?.box.parts ?? [];
        return {
          ayah: a.ayah,
          label: row?.box.label,
          parts: parts.map((p) => ({
            id: p.id,
            tStart: p.tStart,
            tEnd: p.tEnd,
            ...(p.kStart !== undefined ? { kStart: p.kStart } : {}),
            ...(p.kEnd !== undefined ? { kEnd: p.kEnd } : {}),
          })),
        };
      }),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sync-segments-${selectedSurahNum}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const patchSelectedBoxPart = (partId: string, patch: Partial<AyahPart>) => {
    if (!selectedBox) return;
    updateBoxParts(boxParts(selectedBox).map((p) => (p.id === partId ? { ...p, ...patch } : p)));
  };

  const stampSelectedBoxPart = (partId: string, field: "tStart" | "tEnd" | "kStart" | "kEnd") => {
    patchSelectedBoxPart(partId, { [field]: Number(currentTime.toFixed(2)) });
  };

  /** ضبط عدد أجزاء الآية مباشرة من الاستوديو (تقسيم متساوٍ بين جزء واحد و12 جزءاً) */
  const setBoxPartsCount = (count: number) => {
    if (!selectedBox) return;
    const next = Math.max(1, Math.min(12, Math.round(count)));
    updateBoxParts(splitBoxParts(selectedBox, next));
  };

  // تسجيل بداية التوقيت للمربع الحالي عند اللحظة الحالية في الصوت (وتعميمها على نفس الآية)
  const stampCurrentBoxStart = () => {
    if (!selectedBox) return;
    const stampTime = Number(currentTime.toFixed(2));
    const isKid = activeSyncSpeaker === "kids";
    updateBoxTiming(activePageSrc, selectedBoxIndex, stampTime, isKid ? selectedBox.kidsEnd : selectedBox.audioEnd, activeSyncSpeaker);
    toast({
      title: isKid ? "تم تسجيل بداية تلاوة الطفل" : "تم تسجيل بداية تلاوة المعلم",
      description: `${selectedBox.label || `الآية ${selectedBox.ayah}`} بدأت عند ${formatTimestamp(stampTime)} (مطبقة على كل مقاطع الآية)`,
    });
  };

  /**
   * النقر على رقم الآية يوسم توقيتها من الصوت الحالي للوضع النشط (المعلم أو الطفل):
   * الضغطة الأولى = البداية، الثانية = النهاية، والثالثة = إعادة وسم البداية من جديد.
   */
  const stampAyahNumber = (page: string, index: number) => {
    const box = (pageBoxMapRef.current[page] ?? [])[index];
    if (!box) return;
    const isKid = activeSyncSpeaker === "kids";
    const stampTime = Number(currentTime.toFixed(2));
    const start = isKid ? box.kidsStart : box.audioStart;
    const end = isKid ? box.kidsEnd : box.audioEnd;
    const ayahName = box.label || (box.ayah === 0 ? "البسملة" : `الآية ${box.ayah}`);
    const speakerName = isKid ? "الطفل" : "المعلم";

    selectBox(page, index);

    if (start === undefined) {
      updateBoxTiming(page, index, stampTime, end !== undefined && end <= stampTime ? null : undefined, activeSyncSpeaker);
      toast({
        title: `بداية ${speakerName} لـ${ayahName}`,
        description: `وُضعت البداية عند ${formatTimestamp(stampTime)}. انقر الرقم مرة أخرى عند نهاية التلاوة لوضع النهاية.`,
      });
      return;
    }

    if (end === undefined) {
      if (stampTime <= start) {
        toast({
          title: "النهاية قبل البداية",
          description: `بداية ${ayahName} هي ${formatTimestamp(start)}. قدّم الصوت بعدها ثم انقر الرقم مرة أخرى.`,
          variant: "destructive",
        });
        return;
      }
      updateBoxTiming(page, index, undefined, stampTime, activeSyncSpeaker);
      toast({
        title: `نهاية ${speakerName} لـ${ayahName}`,
        description: `وُضعت النهاية عند ${formatTimestamp(stampTime)}. صارت الآية موسمة كاملة.`,
      });
      return;
    }

    // موسمة بالكامل: النقرة التالية تعيد بدء الوسم من وقت الصوت الحالي
    updateBoxTiming(page, index, stampTime, stampTime < end ? undefined : null, activeSyncSpeaker);
    toast({
      title: `إعادة وسم ${ayahName}`,
      description: `البداية الآن ${formatTimestamp(stampTime)}. انقر الرقم عند النهاية لوضعها من جديد.`,
    });
  };

  // تسجيل نهاية التوقيت للمربع الحالي والانتقال للآية التالية مع دعم الربط التلقائي المتسلسل (0ms فواصل)
  const stampCurrentBoxEnd = () => {
    if (!selectedBox) return;
    const stampTime = Number(currentTime.toFixed(2));
    const isKid = activeSyncSpeaker === "kids";
    const currentAyah = selectedBox.ayah;
    const currentStart = isKid ? selectedBox.kidsStart : selectedBox.audioStart;

    // منع النهاية أن تسبق البداية (كان ينتج توقيتاً معكوساً عند الضغط قبل بداية الآية)
    if (currentStart !== undefined && stampTime <= currentStart) {
      toast({
        title: "النهاية قبل البداية",
        description: `بداية ${selectedBox.label || `الآية ${currentAyah}`} هي ${formatTimestamp(currentStart)}. قدّم الصوت بعدها ثم اضغط E.`,
        variant: "destructive",
      });
      return;
    }

    // 1. تسجيل نهاية الآية الحالية
    updateBoxTiming(activePageSrc, selectedBoxIndex, currentStart, stampTime, activeSyncSpeaker);

    // 2. البحث عن الآية التالية كوحدة كاملة (كل أسطرها في كل صفحاتها)
    const nextGroup = [...groupedSurahBoxes]
      .sort((a, b) => a.box.ayah - b.box.ayah)
      .find((g) => g.box.ayah > currentAyah);
    const nextTarget = nextGroup?.targets[0];
    const nextEnd = nextGroup ? (isKid ? nextGroup.box.kidsEnd : nextGroup.box.audioEnd) : undefined;

    // 3. الربط المتسلسل التلقائي (ربط نهاية هذه الآية مع بداية الآية التالية فوراً دون أي فراغ زمني)
    if (autoChain && nextGroup && nextTarget) {
      // نُبقي نهاية الآية التالية صالحة: إن كانت قبل البداية الجديدة نحذفها
      const safeNextEnd = nextEnd !== undefined && nextEnd > stampTime ? nextEnd : undefined;
      updateBoxTiming(nextTarget.page, nextTarget.index, stampTime, safeNextEnd, activeSyncSpeaker);
      toast({
        title: isKid ? "ربط متسلسل للطفل" : "ربط متسلسل للمعلم",
        description: `تم وسم نهاية آية ${currentAyah} وربط بداية آية ${nextGroup.box.ayah} تلقائياً عند ${formatTimestamp(stampTime)} (فاصل 0ms)`,
      });
    } else {
      toast({
        title: isKid ? "تم تسجيل نهاية تلاوة الطفل" : "تم تسجيل نهاية تلاوة المعلم",
        description: `${selectedBox.label || `الآية ${currentAyah}`} انتهت عند ${formatTimestamp(stampTime)}`,
      });
    }

    // 4. الانتقال التلقائي للآية التالية — مع الانتقال لصفحتها إن كانت في الصفحة الأخرى
    if (nextGroup && nextTarget) {
      selectBox(nextTarget.page, nextTarget.index);
    }
  };

  /**
   * ⚡ نظام ١ / ٢ / ٣ — سلسلة واحدة داخل ملف الصوت نفسه:
   * ١ = بداية المعلم · ٢ = نهاية المعلم وبداية الطفل فوراً · ٣ = نهاية الطفل وبداية الآية التالية للمعلم.
   * لا يغيّر المتحدّث النشط، فلا ينقطع الصوت أثناء العمل.
   */
  const chainTeacherStart = () => {
    if (!selectedBox) return;
    const now = Number(currentTime.toFixed(2));
    updateBoxTiming(
      activePageSrc,
      selectedBoxIndex,
      now,
      selectedBox.audioEnd !== undefined && selectedBox.audioEnd <= now ? null : undefined,
      "teacher",
    );
    toast({
      title: `١ · بداية المعلم — ${selectedBox.label || `الآية ${selectedBox.ayah}`}`,
      description: `البداية عند ${formatTimestamp(now)}. اضغط ٢ عند نهاية تلاوة المعلم.`,
    });
  };

  const chainTeacherEndKidStart = () => {
    if (!selectedBox) return;
    const now = Number(currentTime.toFixed(2));
    const ayahName = selectedBox.label || `الآية ${selectedBox.ayah}`;
    const start = selectedBox.audioStart;
    if (start === undefined) {
      toast({ title: "لا توجد بداية للمعلم", description: `اضغط ١ عند بداية ${ayahName} أولاً.`, variant: "destructive" });
      return;
    }
    if (now <= start) {
      toast({ title: "النهاية قبل البداية", description: `بداية المعلم عند ${formatTimestamp(start)}. قدّم الصوت ثم اضغط ٢.`, variant: "destructive" });
      return;
    }
    updateBoxTiming(activePageSrc, selectedBoxIndex, undefined, now, "teacher");
    updateBoxTiming(
      activePageSrc,
      selectedBoxIndex,
      now,
      selectedBox.kidsEnd !== undefined && selectedBox.kidsEnd <= now ? null : undefined,
      "kids",
    );
    toast({
      title: `٢ · نهاية المعلم وبداية الطفل — ${ayahName}`,
      description: `المعلم انتهى والطفل بدأ عند ${formatTimestamp(now)}. اضغط ٣ عند نهاية الطفل.`,
    });
  };

  const chainKidEndNext = () => {
    if (!selectedBox) return;
    const now = Number(currentTime.toFixed(2));
    const ayahName = selectedBox.label || `الآية ${selectedBox.ayah}`;
    if (selectedBox.kidsStart !== undefined && now <= selectedBox.kidsStart) {
      toast({ title: "النهاية قبل البداية", description: `بداية الطفل عند ${formatTimestamp(selectedBox.kidsStart)}. قدّم الصوت ثم اضغط ٣.`, variant: "destructive" });
      return;
    }
    updateBoxTiming(activePageSrc, selectedBoxIndex, undefined, now, "kids");

    const nextGroup = [...groupedSurahBoxes]
      .sort((a, b) => a.box.ayah - b.box.ayah)
      .find((g) => g.box.ayah > selectedBox.ayah);
    const nextTarget = nextGroup?.targets[0];
    if (!nextGroup || !nextTarget) {
      toast({ title: `٣ · نهاية الطفل — ${ayahName}`, description: "هذه آخر آية في السورة." });
      return;
    }
    const safeNextEnd = nextGroup.box.audioEnd !== undefined && nextGroup.box.audioEnd > now ? nextGroup.box.audioEnd : undefined;
    updateBoxTiming(nextTarget.page, nextTarget.index, now, safeNextEnd, "teacher");
    selectBox(nextTarget.page, nextTarget.index);
    toast({
      title: `٣ · نهاية الطفل وبداية ${nextGroup.box.label || `الآية ${nextGroup.box.ayah}`} للمعلم`,
      description: `${ayahName} انتهت عند ${formatTimestamp(now)}. تابع بالرقم ١ عند الحاجة.`,
    });
  };

  /** حالة زر القطع داخل الآية: لم يبدأ شيء، أو مقطع مفتوح، أو في انتظار بداية المقطع التالي */
  const [cutPhase, setCutPhase] = useState<{ key: string; mode: "awaitStart" } | { key: string; mode: "open"; start: number } | null>(null);

  /**
   * ✂️ القطع داخل الآية نفسها (Shift+H):
   * المعلم يقرأ المقطع الأول ← الطفل يعيده ← المعلم يكمل من داخل **نفس** الآية.
   * الضغطة الأولى تسجّل نهاية المقطع الحالي، والتالية تسجّل بداية مقطع جديد،
   * ثم نهايته… دون الانتقال للآية التالية (E وحده هو الذي ينتقل).
   */
  const stampCutInAyah = () => {
    if (!selectedBox) return;
    const isKid = activeSyncSpeaker === "kids";
    const now = Number(currentTime.toFixed(2));
    const key = `${selectedBox.surah}:${selectedBox.ayah}:${activeSyncSpeaker}`;
    const parts = boxParts(selectedBox);
    const phase = cutPhase && cutPhase.key === key ? cutPhase : null;
    const speakerName = isKid ? "الطفل" : "المعلم";
    const ayahName = selectedBox.label || `الآية ${selectedBox.ayah}`;

    // 1) مقطع مفتوح: نثبّت بدايته ونهايته كجزء من أجزاء الآية
    if (phase && phase.mode === "open") {
      if (now - phase.start < 0.1) {
        toast({
          title: "المقطع فارغ",
          description: "حرّك الصوت قليلاً ثم اضغط 3 مرة أخرى.",
          variant: "destructive",
        });
        return;
      }
      const newPart: AyahPart = {
        id: `cut_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        tStart: phase.start,
        tEnd: now,
        ...(isKid ? { kStart: phase.start, kEnd: now } : {}),
      };
      updateBoxParts([...parts, newPart]);
      setCutPhase({ key, mode: "awaitStart" });
      toast({
        title: `سُجّل المقطع ${parts.length + 1} لـ${speakerName}`,
        description: `${ayahName}: ${formatTimestamp(phase.start)} → ${formatTimestamp(now)} — اضغط 3 عند بداية المقطع التالي، و 2 عند نهاية الآية.`,
      });
      return;
    }

    // 2) في انتظار بداية المقطع التالي: نفتح مقطعاً جديداً من اللحظة الحالية
    if (phase && phase.mode === "awaitStart") {
      setCutPhase({ key, mode: "open", start: now });
      toast({
        title: `بدأ المقطع ${parts.length + 1} لـ${speakerName}`,
        description: `${ayahName} — من ${formatTimestamp(now)}. اضغط 3 عند انتهائه.`,
      });
      return;
    }

    // 3) لا شيء مفتوح: نهاية المقطع الحالي فقط (أو بداية المقطع الأول)
    if (parts.length === 0) {
      setCutPhase({ key, mode: "open", start: now });
      toast({
        title: `بدأ المقطع 1 لـ${speakerName}`,
        description: `${ayahName} — من ${formatTimestamp(now)}. اضغط 3 عند انتهائه.`,
      });
      return;
    }
    const last = parts[parts.length - 1];
    if (isKid) {
      patchSelectedBoxPart(last.id, { kStart: last.kStart ?? last.tStart, kEnd: now });
    } else {
      patchSelectedBoxPart(last.id, { tEnd: now });
    }
    setCutPhase({ key, mode: "awaitStart" });
    toast({
      title: `نهاية المقطع ${parts.length} لـ${speakerName}`,
      description: `${ayahName} انتهى عند ${formatTimestamp(now)} — بقيت الآية الحالية محددة. اضغط 3 عند بداية المقطع التالي.`,
    });
  };

  // سد الفواصل والربط التلقائي بين كل الآيات المتعاقبة في السورة
  const bridgeAllAyahs = () => {
    const isKid = activeSyncSpeaker === "kids";
    const groups = [...groupedSurahBoxes].sort((a, b) => a.box.ayah - b.box.ayah);
    if (groups.length < 2) {
      toast({
        title: "تنبيه",
        description: "يلزم وجود آيتين على الأقل للربط بينهما",
      });
      return;
    }

    const getStart = (b: AyahBox) => (isKid ? b.kidsStart : b.audioStart);
    const getEnd = (b: AyahBox) => (isKid ? b.kidsEnd : b.audioEnd);

    // خطة واحدة محسوبة من لقطة واحدة، ثم تُطبَّق مرة واحدة.
    // (الطريقة القديمة كانت تقرأ قيماً قديمة أثناء الحلقة فيتكوّن فاصل أو توقيت معكوس)
    const plan = groups.map((g) => ({ ayah: g.box.ayah, start: getStart(g.box), end: getEnd(g.box) }));
    for (let i = 0; i < plan.length - 1; i++) {
      const cur = plan[i];
      const next = plan[i + 1];
      // نهاية الآية فارغة وبداية التالية معروفة: نكمل النهاية عند بداية التالية
      if (cur.end === undefined && next.start !== undefined) cur.end = next.start;
      // سد الفاصل: بداية التالية = نهاية الحالية تماماً
      if (cur.end !== undefined && cur.end > 0 && (next.start === undefined || Math.abs(next.start - cur.end) > 0.01)) {
        next.start = cur.end;
      }
      // لا نترك نهاية قبل بدايتها
      if (cur.start !== undefined && cur.end !== undefined && cur.end < cur.start) cur.end = cur.start;
    }
    // آخر آية في السورة: نصلح نهايتها إن كانت قبل بدايتها
    const lastPlan = plan[plan.length - 1];
    if (lastPlan.start !== undefined && lastPlan.end !== undefined && lastPlan.end < lastPlan.start) {
      lastPlan.end = lastPlan.start;
    }

    const byAyah = new Map(plan.map((p) => [p.ayah, p]));
    const snapshot = pageBoxMapRef.current;
    const nextMap: Record<string, AyahBox[]> = {};
    let changedAyahs = 0;
    const changedKeys = new Set<string>();

    Object.keys(snapshot).forEach((page) => {
      nextMap[page] = (snapshot[page] ?? []).map((b) => {
        if (b.surah !== selectedSurahNum) return b;
        const p = byAyah.get(b.ayah);
        if (!p) return b;
        const updated: AyahBox = isKid
          ? { ...b, ...(p.start !== undefined ? { kidsStart: p.start } : {}), ...(p.end !== undefined ? { kidsEnd: p.end } : {}) }
          : { ...b, ...(p.start !== undefined ? { audioStart: p.start } : {}), ...(p.end !== undefined ? { audioEnd: p.end } : {}) };
        if (updated.audioStart === b.audioStart && updated.audioEnd === b.audioEnd
          && updated.kidsStart === b.kidsStart && updated.kidsEnd === b.kidsEnd) return b;
        changedKeys.add(`${b.surah}:${b.ayah}`);
        return updated;
      });
    });

    changedAyahs = changedKeys.size;
    if (changedAyahs === 0) {
      toast({
        title: "الآيات متصلة بالفعل",
        description: `كل آيات سورة ${selectedSurah?.name || selectedSurahNum} متصلة بفواصل صفرية — لا شيء لتعديله.`,
      });
      return;
    }

    dirtySyncRef.current = true;
    pageBoxMapRef.current = nextMap;
    setPageBoxMap(nextMap);

    toast({
      title: "تم سد الفواصل والربط التلقائي بنجاح!",
      description: `تم ربط ومحاذاة ${changedAyahs} آية في سورة ${selectedSurah?.name || selectedSurahNum} لسماع متصل بلا انقطاع!`,
    });
  };

  /** يبني صفوف المعاينة من مقاطع التلاوة المكتشفة (بما فيها البسملة إن طُلبت) */
  const buildDetectionRows = (speech: SpeechSegment[], includeBasmalah: boolean): DetectionRow[] => {
    const boxAyahs = Array.from(new Set(surahBoxes.map(({ box }) => box.ayah))).sort((a, b) => a - b);
    let targets = boxAyahs;
    if (includeBasmalah && !targets.includes(0)) targets = [0, ...targets];
    if (!includeBasmalah) targets = targets.filter((a) => a > 0);
    const rms = detectedRmsRef.current;
    const segments = alignSegmentsToCount(speech, targets.length, 0.02, rms ?? undefined);
    // الثقة تُحسب على الآيات بعد المحاذاة نفسها (لا على المقاطع الخام) لتطابق الصفوف المعروضة
    const scores = rms ? scoreSegments(rms, segments, { frameSec: 0.02 }) : [];
    return targets.map((ayah, i) => ({
      ayah,
      label: ayah === 0 ? "البسملة" : `الآية ${ayah}`,
      start: Number(segments[i].start.toFixed(2)),
      end: Number(segments[i].end.toFixed(2)),
      boxCount: pageBoxes.filter((b) => b.surah === selectedSurahNum && b.ayah === ayah).length,
      confidence: scores.length ? Math.round((scores[i] ?? 0) * 100) : undefined,
    }));
  };

  // 🎧 كشف الصمت وتوزيع الآيات تلقائياً — يعرض معاينة أولاً ثم يطبّقها المستخدم
  const detectSilenceAndAlign = async () => {
    if (surahBoxes.length === 0) {
      toast({
        title: "لا توجد آيات على هذه الصفحة",
        description: "اختر صفحة تحتوي السورة المطلوبة ثم أعد المحاولة",
        variant: "destructive",
      });
      return;
    }
    setIsDetecting(true);
    try {
      // 0) نُفضّل الملف المحفوظ في كاش الجهاز (أسرع وأكثر أماناً من الشبكة)
      let url = activeAudioUrl;
      if (!url) throw new Error("لا يوجد ملف صوت محدد");
      if (!url.startsWith("blob:") && !url.startsWith("data:")) {
        try {
          const local = await resolvePlayableAudioUrl(
            selectedSurahNum,
            url,
            activeSyncSpeaker === "kids" ? "kids" : "teacher",
          );
          if (local) url = local;
        } catch { /* نُكمل بالرابط الأصلي */ }
      }

      // 1) تحميل الصوت وفك ترميزه وحساب منحنى الطاقة (بدون تشغيله إطلاقاً)
      const { rms } = await decodeRmsFromUrl(url);
      const frameSec = 0.02;

      const peak = rms.reduce((max, v) => (v > max ? v : max), 0);
      if (peak <= 0) throw new Error("ملف الصوت صامت بالكامل");

      // 3) مقاطع التلاوة = ما بين فترات الصمت (≥ 0.16 ثانية)
      const speech = detectSpeechSegments(rms, { frameSec });
      if (speech.length === 0) throw new Error("لم يُعثر على تلاوة في الملف");
      detectedRmsRef.current = rms;

      // 4) هل يبدأ التسجيل بالبسملة؟ نعتمد جدول الصفحة، وإن كان هناك مربع بسملة موجوداً فهو دليل راسخ
      const boxAyahs = Array.from(new Set(surahBoxes.map(({ box }) => box.ayah)));
      const section = getPageSections(activePageSrc).find((s) => s.surah === selectedSurahNum);
      const includeBasmalah =
        boxAyahs.includes(0) || (!!section?.hasBasmalah && selectedSurahNum !== 1 && selectedSurahNum !== 9);

      const rows = buildDetectionRows(speech, includeBasmalah);
      setDetectedSpeech(speech);
      setDetection({ rows, segments: speech.length, includeBasmalah });

      toast({
        title: "نتيجة الكشف جاهزة للمعاينة",
        description: `وجدنا ${speech.length} مقطع تلاوة ووزّعنا ${rows.length} آية. اسمع أي آية بزر ▶ ثم اضغط «تطبيق وحفظ».`,
      });
    } catch (e: any) {
      toast({
        title: "تعذر تحليل الصوت",
        description: e?.message || "قد يمنع المتصفح قراءة الملف من الإنترنت — ارفع الملف من جهازك عبر «رفع ملف» ثم أعد المحاولة.",
        variant: "destructive",
      });
    } finally {
      setIsDetecting(false);
    }
  };

  /** تبديل وضع البسملة يعيد توزيع المعاينة فوراً بدون إعادة تحليل الصوت */
  const setDetectionBasmalah = (includeBasmalah: boolean) => {
    if (!detectedSpeech) return;
    setDetection({
      rows: buildDetectionRows(detectedSpeech, includeBasmalah),
      segments: detectedSpeech.length,
      includeBasmalah,
    });
  };

  /** تقسيم ذكي للآية الطويلة: الحدود عند أهدأ النقاط (الوقفات الطبيعية) داخل تلاوة المعلم */
  const smartSplitSelectedBox = async () => {
    if (!selectedBox) return;
    if (boxParts(selectedBox).length === 0) {
      toast({
        title: "لا يوجد توقيت للآية",
        description: "وسّم بداية ونهاية تلاوة المعلم لهذه الآية أولاً ثم أعد التقسيم",
        variant: "destructive",
      });
      return;
    }
    const count = suggestedPartCount(selectedBox) ?? 2;
    let rms = detectedRmsRef.current;
    if (!rms) {
      setIsPartsAnalyzing(true);
      try {
        let url = activeAudioUrl;
        if (!url) throw new Error("لا يوجد ملف صوت محدد");
        if (!url.startsWith("blob:") && !url.startsWith("data:")) {
          try {
            const local = await resolvePlayableAudioUrl(
              selectedSurahNum,
              url,
              activeSyncSpeaker === "kids" ? "kids" : "teacher",
            );
            if (local) url = local;
          } catch { /* نُكمل بالرابط الأصلي */ }
        }
        const decoded = await decodeRmsFromUrl(url);
        rms = decoded.rms;
        detectedRmsRef.current = rms;
      } catch (e: any) {
        toast({
          title: "تعذر تحليل الصوت",
          description: e?.message || "سيكون التقسيم متساوياً — ويمكنك ضبط الحدود يدوياً بعدها",
          variant: "destructive",
        });
      } finally {
        setIsPartsAnalyzing(false);
      }
    }
    const parts = splitBoxPartsSmart(selectedBox, count, rms);
    updateBoxParts(parts);
    toast({
      title: "تقسيم ذكي",
      description: rms
        ? `قُسّمت الآية إلى ${parts.length} أجزاء عند أهدأ النقاط (الوقفات الطبيعية)`
        : `قُسّمت الآية إلى ${parts.length} أجزاء متساوية (لم يتوفر تحليل الصوت)`,
    });
  };

  /** استماع لمدى جزء واحد فقط (يتوقف تلقائياً عند نهايته) */
  const playPartRange = (start: number, end: number) => {
    if (!audioRef.current) return;
    loopingBoxRef.current = null;
    setIsLooping(false);
    boxStopAtRef.current = end > start ? end : null;
    audioRef.current.currentTime = start;
    setCurrentTime(start);
    audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
  };

  /**
   * 🔗 ربط السورة كاملة بضغطة واحدة: تحليل الصوت ← توزيع كل الآيات ← كتابة التوقيت
   * على مربّعاتها في جميع صفحاتها ← حفظ المربّعات والتوقيتات والرابط ومعلومات السورة.
   */
  const autoLinkWholeSurah = async () => {
    if (!selectedSurah) {
      toast({ title: "اختر سورة أولاً", variant: "destructive" as const });
      return;
    }
    // 🗂️ كل صفحات السورة: من الذاكرة (بما فيها التعديلات غير المحفوظة) ثم من الملفات
    const pageList = Array.from(new Set([activePageSrc, ...Object.keys(pageBoxMapRef.current), ...allPages]));
    const perPage = new Map<string, AyahBox[]>();
    pageList.forEach((page) => {
      const cached = pageBoxMapRef.current[page];
      const boxes = cached && cached.length ? cached : (page === activePageSrc ? pageBoxes : getPageAyahBoxes(page));
      if (boxes.some((b) => b.surah === selectedSurahNum)) perPage.set(page, boxes);
    });
    if (perPage.size === 0) {
      toast({
        title: "لا توجد مربّعات تظليل لهذه السورة",
        description: "ارسم التظليل من لوحة التظليل أولاً، ثم أعد «ربط السورة كاملة».",
        variant: "destructive" as const,
      });
      return;
    }

    const source = [...perPage.values()].flat();
    const targets = collectSurahAyahTargets(source, selectedSurahNum);
    const isKid = activeSyncSpeaker === "kids";
    const existing = existingTimingsFromBoxes(source, selectedSurahNum, isKid ? "kids" : "teacher");
    const missing = targets.filter((a) => !existing.has(a));
    if (missing.length === 0) {
      toast({
        title: "كل آيات السورة مربوطة بالفعل",
        description: `${existing.size} آية مربوطة — لا يوجد ناقص ليُربط، ولن يُغيَّر أي توقيت معتمد.`,
      });
      return;
    }
    setIsAutoLinking(true);
    try {
      let url = activeAudioUrl;
      if (!url) throw new Error("لا يوجد ملف صوت للسورة — ارفعه من «رفع ملف» ثم أعد المحاولة");
      if (!url.startsWith("blob:") && !url.startsWith("data:")) {
        try {
          const local = await resolvePlayableAudioUrl(selectedSurahNum, url, isKid ? "kids" : "teacher");
          if (local) url = local;
        } catch { /* نُكمل بالرابط الأصلي */ }
      }

      // 1) تحليل الصوت: نُكمل الآيات الناقصة فقط ولا نلمس ما هو مربوط مسبقاً
      const { rms } = await decodeRmsFromUrl(url);
      const speech = detectSpeechSegments(rms, { frameSec: 0.02 });
      if (speech.length === 0) throw new Error("لم يُعثر على تلاوة في الملف");
      detectedRmsRef.current = rms;

      const timing = fillMissingTimings(targets, existing, speech, rms);
      if (timing.size === 0) throw new Error("تعذّر استخراج توقيتات صالحة من الصوت للآيات الناقصة");
      const inSilence = boundariesInSilence(rms, [...timing.values()].map((t) => t.start));
      const roughBoundaries = inSilence.filter((ok) => !ok).length;

      // 2) كتابة التوقيت على مربّعات السورة في كل صفحاتها ثم الحفظ
      const updated: { page: string; boxes: AyahBox[] }[] = [];
      perPage.forEach((boxes, page) => {
        const res = applyAyahTimingsToBoxes(boxes, selectedSurahNum, timing, isKid ? "kids" : "teacher");
        if (res.changed > 0) updated.push({ page, boxes: res.boxes });
      });
      for (const entry of updated) {
        await savePageAyahBoxes(entry.page, entry.boxes);
      }
      if (updated.length > 0) {
        setPageBoxMap((prev) => {
          const merged = { ...prev };
          updated.forEach((u) => { merged[u.page] = u.boxes; });
          pageBoxMapRef.current = merged;
          return merged;
        });
      }

      // 3) حفظ الصوت المرفوع محلياً + التوقيتات والرابط ومعلومات السورة
      if (teacherCustomFile) {
        await saveAudioToCache(cleanPersistentUrl(teacherCustomUrl) || getSurahAudioUrl(selectedSurahNum), selectedSurahNum, teacherCustomFile, "teacher");
      }
      if (kidsCustomFile) {
        await saveAudioToCache(cleanPersistentUrl(kidsCustomUrl) || getSurahAudioUrl(selectedSurahNum), selectedSurahNum, kidsCustomFile, "kids");
      }
      const allBoxes = updated.flatMap((u) => u.boxes).filter((b) => b.surah === selectedSurahNum);
      const payload = buildSurahTimingPayload(allBoxes, selectedSurahNum);
      const persistedTeacherUrl = teacherSourceType === "custom" ? cleanPersistentUrl(teacherCustomUrl) : undefined;
      const persistedKidsUrl = kidsSourceType === "custom" ? cleanPersistentUrl(kidsCustomUrl) : undefined;
      const teacherUrl = persistedTeacherUrl || getSurahAudioUrl(selectedSurahNum);
      await saveSurahTimings(selectedSurahNum, {
        teacher: payload.teacher,
        kids: payload.kids,
        segments: payload.segments,
        teacherAudioUrl: persistedTeacherUrl,
        kidsAudioUrl: persistedKidsUrl,
      });
      saveSurahLink({
        surah: selectedSurahNum,
        audioUrl: teacherUrl,
        teacherUrl,
        kidsUrl: persistedKidsUrl,
        timings: payload.teacher,
        kidsTimings: payload.kids,
        updatedAt: Date.now(),
      });
      const info: SurahMeta = {
        surahNumber: selectedSurahNum,
        surahName: selectedSurah?.name || `سورة ${selectedSurahNum}`,
        ayahCount: selectedSurah?.ayahCount || 7,
        revelationType: selectedSurah?.type || "مكية",
        teacherAudioUrl: persistedTeacherUrl,
        kidsAudioUrl: persistedKidsUrl,
        teacherSyncedAyahs: uniqueAyahsWithField(allBoxes, selectedSurahNum, "teacher"),
        kidsSyncedAyahs: uniqueAyahsWithField(allBoxes, selectedSurahNum, "kids"),
        pageSrc: activePageSrc,
        updatedAt: Date.now(),
      };
      await saveSurahInfo(info);
      setSavedMeta(info);

      // 4) تقرير صادق بالنتيجة: ما رُبط الآن، وما كان مربوطاً، وحدود لم تقع في صمت
      const newEntries = [...timing.entries()].sort((a, b) => a[0] - b[0]);
      setAutoLinkReport({
        speaker: isKid ? "kids" : "teacher",
        targets: targets.length,
        linked: newEntries.length,
        kept: existing.size,
        pages: updated.length,
        segments: speech.length,
        firstStart: newEntries.length ? Math.min(...newEntries.map(([, t]) => t.start)) : 0,
        lastEnd: newEntries.length ? Math.max(...newEntries.map(([, t]) => t.end)) : 0,
        roughBoundaries,
      });
      toast({
        title: "رُبطت الآيات الناقصة وحُفظت",
        description: `${newEntries.length} آية جديدة على ${updated.length} صفحة (${isKid ? "الطفل" : "المعلم"}) — حُفظت ${existing.size} آية سابقة كما هي${roughBoundaries ? ` · ${roughBoundaries} حدّ لم يقع في صمت` : ""}`,
      });
    } catch (e: any) {
      toast({
        title: "تعذر ربط السورة",
        description: e?.message || "قد يمنع المتصفح قراءة الملف من الإنترنت — ارفع ملف السورة من «رفع ملف» ثم أعد المحاولة.",
        variant: "destructive" as const,
      });
    } finally {
      setIsAutoLinking(false);
    }
  };

  const updateDetectionRow = (index: number, field: "start" | "end", value: number) => {
    setDetection((prev) =>
      prev ? { ...prev, rows: prev.rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)) } : prev,
    );
  };

  /** تطبيق نتيجة الكشف على مربعات التظليل، وإنشاء مربع البسملة الناقص، ثم الحفظ على السيرفر */
  const applyDetection = async () => {
    if (!detection) return;
    const rows = [...detection.rows].sort((a, b) => a.ayah - b.ayah);
    for (let i = 0; i < rows.length; i++) {
      if (!isFinite(rows[i].start) || !isFinite(rows[i].end) || rows[i].end <= rows[i].start) {
        toast({
          title: "توقيت غير صالح",
          description: `${rows[i].label}: النهاية يجب أن تكون بعد البداية.`,
          variant: "destructive",
        });
        return;
      }
      if (i > 0 && rows[i].start < rows[i - 1].end - 0.01) {
        toast({
          title: "ترتيب الآيات غير متسلسل",
          description: `${rows[i].label} تبدأ قبل نهاية ${rows[i - 1].label}. عدّل الأرقام ثم أعد التطبيق.`,
          variant: "destructive",
        });
        return;
      }
    }

    const isKid = activeSyncSpeaker === "kids";
    let nextBoxes = [...pageBoxes];

    // 1) إنشاء مربع البسملة في مكانه فوق أول آية إن كان ناقصاً
    if (rows.some((r) => r.ayah === 0) && !nextBoxes.some((b) => b.surah === selectedSurahNum && b.ayah === 0)) {
      const firstAyahBox = nextBoxes
        .filter((b) => b.surah === selectedSurahNum && b.ayah > 0)
        .sort((a, b) => a.y - b.y)[0];
      nextBoxes.push({
        surah: selectedSurahNum,
        ayah: 0,
        x: 310,
        y: Math.max(140, Math.round((firstAyahBox?.y ?? 320) - 76)),
        width: 660,
        height: 70,
        label: "البسملة",
      });
    }

    // 2) تطبيق الأزمنة على مربّعات السورة في **كل صفحاتها** (السورة قد تمتد على صفحتين)
    const timing = new Map(rows.map((r) => [r.ayah, r]));
    const applyTimes = (boxes: AyahBox[]): AyahBox[] => boxes.map((b) => {
      if (b.surah !== selectedSurahNum) return b;
      const t = timing.get(b.ayah);
      if (!t) return b;
      // التوزيع التلقائي يعيد الآية مدىً واحداً، فتُلغى أي أجزاء قديمة لها
      const cleared: AyahBox = { ...b };
      delete cleared.parts;
      return isKid
        ? { ...cleared, kidsStart: Number(t.start.toFixed(2)), kidsEnd: Number(t.end.toFixed(2)) }
        : { ...cleared, audioStart: Number(t.start.toFixed(2)), audioEnd: Number(t.end.toFixed(2)) };
    });

    nextBoxes = applyTimes(nextBoxes);
    const nextMap: Record<string, AyahBox[]> = { ...pageBoxMapRef.current, [activePageSrc]: nextBoxes };
    Object.keys(nextMap).forEach((page) => {
      if (page === activePageSrc) return;
      if ((nextMap[page] ?? []).some((b) => b.surah === selectedSurahNum)) {
        nextMap[page] = applyTimes(nextMap[page]);
      }
    });

    pageBoxMapRef.current = nextMap;
    setPageBoxMap(nextMap);
    setDetection(null);
    await handleSaveSync(undefined);
  };

  // الضبط الدقيق بالأجزاء من الثانية (±0.05s, ±0.1s, ±0.5s)
  const adjustTiming = (page: string, index: number, field: "start" | "end", delta: number) => {
    const isKid = activeSyncSpeaker === "kids";
    const box = (pageBoxMapRef.current[page] ?? [])[index];
    if (!box) return;

    const curStart = isKid ? box.kidsStart : box.audioStart;
    const curEnd = isKid ? box.kidsEnd : box.audioEnd;

    if (field === "start") {
      const base = curStart !== undefined ? curStart : currentTime;
      const newVal = Math.max(0, Number((base + delta).toFixed(2)));
      updateBoxTiming(page, index, newVal, curEnd, activeSyncSpeaker);
      seek(newVal);
    } else {
      const base = curEnd !== undefined ? curEnd : currentTime;
      const newVal = Math.max(0, Number((base + delta).toFixed(2)));
      updateBoxTiming(page, index, curStart, newVal, activeSyncSpeaker);
      seek(Math.max(0, Number((newVal - 0.4).toFixed(2))));
    }
  };

  // تكرار الآية المحددة للاستماع المتكرر والتأكد من مخارج الحروف والوقف
  const toggleLoopSelectedBox = (box: AyahBox) => {
    if (!audioRef.current) return;
    const isKid = activeSyncSpeaker === "kids";
    const start = isKid ? (box.kidsStart ?? 0) : (box.audioStart ?? 0);
    const end = isKid ? box.kidsEnd : box.audioEnd;

    if (isLooping) {
      loopingBoxRef.current = null;
      setIsLooping(false);
      boxStopAtRef.current = null;
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    if (end === undefined || end <= start) {
      toast({
        title: "تنبيه",
        description: "يجب تحديد نهاية الآية أولاً لتتمكن من تكرارها",
        variant: "destructive",
      });
      return;
    }

    loopingBoxRef.current = { start, end };
    setIsLooping(true);
    boxStopAtRef.current = null;
    audioRef.current.currentTime = start;
    setCurrentTime(start);
    audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
  };

  // استماع لنقطة الوصل والربط بين الآية الحالية والآية التالية
  const previewBoxTransition = (box: AyahBox) => {
    if (!audioRef.current) return;
    const isKid = activeSyncSpeaker === "kids";
    const end = isKid ? box.kidsEnd : box.audioEnd;

    if (end === undefined || end <= 0) {
      toast({
        title: "تنبيه",
        description: "يرجى وسم نهاية الآية الحالية أولاً لسماع وصلة الربط",
        variant: "destructive",
      });
      return;
    }

    loopingBoxRef.current = null;
    setIsLooping(false);
    const previewStart = Math.max(0, Number((end - 1.5).toFixed(2)));
    const previewStop = Number((end + 1.5).toFixed(2));

    boxStopAtRef.current = previewStop;
    audioRef.current.currentTime = previewStart;
    setCurrentTime(previewStart);
    audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});

    toast({
      title: "معاينة الربط بين الآيتين",
      description: `يتم الاستماع من ${formatTimestamp(previewStart)} إلى ${formatTimestamp(previewStop)} لاختبار سلاسة الانتقال.`,
    });
  };

  // تشغيل مقطع المربع فقط للتأكد من دقته
  const playBoxAudio = (box: AyahBox, speakerOverride?: "teacher" | "kids") => {
    if (!audioRef.current) return;
    const sp = speakerOverride || activeSyncSpeaker;
    const start = sp === "kids" ? (box.kidsStart ?? 0) : (box.audioStart ?? 0);
    const end = sp === "kids" ? box.kidsEnd : box.audioEnd;

    loopingBoxRef.current = null;
    setIsLooping(false);

    // تعيين نقطة إيقاف فقط عند طلب الاستماع لمقطع مخصص
    boxStopAtRef.current = (end !== undefined && end > start) ? end : null;

    audioRef.current.currentTime = start;
    setCurrentTime(start);
    audioRef.current.play().then(() => {
      setIsPlaying(true);
    }).catch(() => {});
  };

  // حفظ التوقيتات والمربعات ومعلومات السورة في الحاسوب والسيرفر
  // يقبل مربعات جاهزة (overrideBoxes) حتى يحفظ التطبيق التلقائي فور تطبيقه
  const handleSaveSync = async (
    override?: { page: string; boxes: AyahBox[] },
    silent = false,
  ) => {
    dirtySyncRef.current = false;
    setIsSaving(true);
    // 🗂️ مربّعات السورة من كل صفحاتها، لا الصفحة النشطة وحدها
    const map: Record<string, AyahBox[]> = { ...pageBoxMapRef.current };
    if (override) map[override.page] = override.boxes;
    const pages = Object.keys(map);
    const preferredPage = override?.page ?? activePageSrc;

    // 1) توقيت واحد لكل آية: أول قيمة معرّفة من الصفحة المعدّلة ثم بقية صفحات السورة
    const canonical = new Map<number, { audioStart?: number; audioEnd?: number; kidsStart?: number; kidsEnd?: number }>();
    const orderedPages = [preferredPage, ...pages.filter((p) => p !== preferredPage)];
    orderedPages.forEach((page) => {
      (map[page] ?? []).forEach((b) => {
        if (b.surah !== selectedSurahNum) return;
        const cur = canonical.get(b.ayah) ?? {};
        if (cur.audioStart === undefined && b.audioStart !== undefined) cur.audioStart = b.audioStart;
        if (cur.audioEnd === undefined && b.audioEnd !== undefined) cur.audioEnd = b.audioEnd;
        if (cur.kidsStart === undefined && b.kidsStart !== undefined) cur.kidsStart = b.kidsStart;
        if (cur.kidsEnd === undefined && b.kidsEnd !== undefined) cur.kidsEnd = b.kidsEnd;
        canonical.set(b.ayah, cur);
      });
    });

    // 2) التعميم على كل مربّعات السورة في كل صفحاتها
    const changedPages: string[] = [];
    const nextMap: Record<string, AyahBox[]> = {};
    pages.forEach((page) => {
      let pageChanged = false;
      nextMap[page] = (map[page] ?? []).map((b) => {
        if (b.surah !== selectedSurahNum) return b;
        const c = canonical.get(b.ayah);
        if (!c) return b;
        const updated: AyahBox = { ...b };
        if (c.audioStart !== undefined) updated.audioStart = c.audioStart;
        if (c.audioEnd !== undefined) updated.audioEnd = c.audioEnd;
        if (c.kidsStart !== undefined) updated.kidsStart = c.kidsStart;
        if (c.kidsEnd !== undefined) updated.kidsEnd = c.kidsEnd;
        const differs = updated.audioStart !== b.audioStart || updated.audioEnd !== b.audioEnd
          || updated.kidsStart !== b.kidsStart || updated.kidsEnd !== b.kidsEnd;
        if (!differs) return b;
        pageChanged = true;
        return updated;
      });
      if (pageChanged) changedPages.push(page);
    });

    // 3) حفظ كل صفحات السورة (وكذلك الصفحة النشطة) حتى لا يفقد الصوت صفحة ثانية
    const pagesToSave = new Set<string>(changedPages);
    pagesToSave.add(activePageSrc);
    if (override) pagesToSave.add(override.page);
    pages.forEach((page) => {
      if ((nextMap[page] ?? []).some((b) => b.surah === selectedSurahNum)) pagesToSave.add(page);
    });
    // حماية: لا نكتب صفحة غير محمّلة (كانت ستُفرّغ مربّعاتها)
    if (!(activePageSrc in map)) pagesToSave.delete(activePageSrc);
    for (const page of pagesToSave) {
      await savePageAyahBoxes(page, nextMap[page] ?? []);
    }

    // 4) تحديث المعروض كي تظهر التوقيتات المعمّمة فوراً في كل الصفحات
    if (changedPages.length > 0) {
      setPageBoxMap((prev) => {
        const merged = { ...prev };
        changedPages.forEach((page) => {
          if (nextMap[page]) merged[page] = nextMap[page];
        });
        pageBoxMapRef.current = merged;
        return merged;
      });
    }

    // 5) تجميع آيات السورة من كل صفحاتها لتوقيتات المشغّل والملخصات
    const allSurahBoxes = Object.keys(nextMap)
      .flatMap((page) => nextMap[page] ?? [])
      .filter((b) => b.surah === selectedSurahNum);
    const surahEntries = allSurahBoxes.map((box, idx) => ({ box, originalIndex: idx }));
    const teacherSyncedAyahs = Array.from(new Set(
      allSurahBoxes
        .filter((b) => b.ayah > 0 && b.audioStart !== undefined && b.audioEnd !== undefined)
        .map((b) => b.ayah),
    ));
    const kidsSyncedAyahs = Array.from(new Set(
      allSurahBoxes
        .filter((b) => b.ayah > 0 && b.kidsStart !== undefined && b.kidsEnd !== undefined)
        .map((b) => b.ayah),
    ));
    try {

      // 2. تخزين الملفات المرفوعة في كاش IndexedDB لتعمل على الحاسوب دون إنترنت
      if (teacherCustomFile) {
        await saveAudioToCache(cleanPersistentUrl(teacherCustomUrl) || getSurahAudioUrl(selectedSurahNum), selectedSurahNum, teacherCustomFile, "teacher");
      }
      if (kidsCustomFile) {
        await saveAudioToCache(cleanPersistentUrl(kidsCustomUrl) || getSurahAudioUrl(selectedSurahNum), selectedSurahNum, kidsCustomFile, "kids");
      }

      // 3. تجميع توقيتات المعلم والطفل كلّ على حدة حسب الآية
      const sortedBoxes = [...surahEntries].sort((a, b) => a.box.ayah - b.box.ayah);
      const teacherTimes: number[] = [];
      const kidsTimes: number[] = [];
      const segments: AudioSegment[] = [];

      // البسملة (آية 0) لها مربعها وتوقيتها داخل المربع، لكن مصفوفة التوقيتات
      // يجب أن تبدأ من الآية 1 حتى لا تنزاح أرقام الآيات في المشغّل.
      const timingAyahs = Array.from(new Set(
        sortedBoxes.filter(({ box }) => box.ayah > 0).map(({ box }) => box.ayah),
      )).sort((a, b) => a - b);

      let lastTeacherEnd = 0;
      let lastKidsEnd = 0;
      timingAyahs.forEach((ayah) => {
        const teacherBox = sortedBoxes.find(({ box }) => box.ayah === ayah && box.audioStart !== undefined)?.box;
        if (teacherBox) {
          teacherTimes.push(teacherBox.audioStart!);
          lastTeacherEnd = teacherBox.audioEnd ?? teacherBox.audioStart!;
          segments.push({
            id: `seg_teacher_${teacherBox.surah}_${ayah}`,
            start: teacherBox.audioStart!,
            end: teacherBox.audioEnd ?? (teacherBox.audioStart! + 3),
            speaker: "teacher",
            ayah,
            label: teacherBox.label || `آية ${ayah}`,
          });
        } else if (teacherTimes.length > 0) {
          teacherTimes.push(lastTeacherEnd);
        }

        const kidsBox = sortedBoxes.find(({ box }) => box.ayah === ayah && box.kidsStart !== undefined)?.box;
        if (kidsBox) {
          kidsTimes.push(kidsBox.kidsStart!);
          lastKidsEnd = kidsBox.kidsEnd ?? kidsBox.kidsStart!;
          segments.push({
            id: `seg_kids_${kidsBox.surah}_${ayah}`,
            start: kidsBox.kidsStart!,
            end: kidsBox.kidsEnd ?? (kidsBox.kidsStart! + 3),
            speaker: "kids",
            ayah,
            label: kidsBox.label || `آية ${ayah}`,
          });
        } else if (kidsTimes.length > 0) {
          kidsTimes.push(lastKidsEnd);
        }
      });

      // 4. حفظ التوقيتات في الحاسوب (ملف_التظليل) وسيرفر Supabase
      const persistedTeacherUrl = teacherSourceType === "custom" ? cleanPersistentUrl(teacherCustomUrl) : undefined;
      const persistedKidsUrl = kidsSourceType === "custom" ? cleanPersistentUrl(kidsCustomUrl) : undefined;
      await saveSurahTimings(selectedSurahNum, {
        teacher: teacherTimes,
        kids: kidsTimes,
        segments,
        teacherAudioUrl: persistedTeacherUrl,
        kidsAudioUrl: persistedKidsUrl,
      });

      // 5. حفظ رابط السورة
      saveSurahLink({
        surah: selectedSurahNum,
        audioUrl: persistedTeacherUrl || getSurahAudioUrl(selectedSurahNum),
        teacherUrl: persistedTeacherUrl || getSurahAudioUrl(selectedSurahNum),
        kidsUrl: persistedKidsUrl,
        timings: teacherTimes,
        kidsTimings: kidsTimes,
        updatedAt: Date.now(),
      });

      // 6. حفظ معلومات السورة الكاملة (على الحاسوب والسيرفر)
      const surahInfoPayload: SurahMeta = {
        surahNumber: selectedSurahNum,
        surahName: selectedSurah?.name || `سورة ${selectedSurahNum}`,
        ayahCount: selectedSurah?.ayahCount || 7,
        revelationType: selectedSurah?.type || "مكية",
        teacherAudioUrl: persistedTeacherUrl,
        kidsAudioUrl: persistedKidsUrl,
        teacherSyncedAyahs,
        kidsSyncedAyahs,
        pageSrc: activePageSrc,
        updatedAt: Date.now(),
      };
      await saveSurahInfo(surahInfoPayload);
      setSavedMeta(surahInfoPayload);

      if (!silent) {
        toast({
          title: "تم الحفظ في ملفات الحاسوب المحلية",
          description: `تم حفظ ${teacherSyncedAyahs.length} آية للمعلم و ${kidsSyncedAyahs.length} آية للطفل، مع معلومات سورة ${selectedSurah?.name || selectedSurahNum} في ملفات المشروع المحلية.`,
        });
      }
    } catch (e) {
      if (!silent) {
        toast({
          title: "فشل الحفظ",
          description: e instanceof Error ? e.message : "حدث خطأ أثناء حفظ التوقيتات",
          variant: "destructive",
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  // حفظ تلقائي مباشر في الحاسوب والسيرفر عند أي تعديل في التوقيتات أو الأجزاء
  useEffect(() => {
    if (!dirtySyncRef.current || pageBoxes.length === 0) return;
    const timer = window.setTimeout(() => {
      void handleSaveSync(undefined, true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [pageBoxMap]);

  // اختصارات لوحة المفاتيح
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "1") {
        e.preventDefault();
        chainTeacherStart();
      } else if (e.key === "2") {
        e.preventDefault();
        chainTeacherEndKidStart();
      } else if (e.key === "3") {
        e.preventDefault();
        chainKidEndNext();
      } else if (e.key === "b" || e.key === "B" || e.key === "لا") {
        e.preventDefault();
        stampCurrentBoxStart();
      } else if ((e.key === "h" || e.key === "H" || e.key === "ا") && e.shiftKey) {
        e.preventDefault();
        stampCutInAyah();
      } else if (e.key === "e" || e.key === "E" || e.key === "ث") {
        e.preventDefault();
        stampCurrentBoxEnd();
      } else if (e.key === "l" || e.key === "L" || e.key === "م") {
        e.preventDefault();
        if (selectedBox) toggleLoopSelectedBox(selectedBox);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seek(currentTime - (e.altKey ? 0.05 : 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seek(currentTime + (e.altKey ? 0.05 : 1));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  // هل ننتظر بداية المقطع التالي لنفس الآية؟ (يُغيّر نص زر Shift+H)
  const awaitingPartStart =
    cutPhase !== null &&
    !!selectedBox &&
    cutPhase.key === `${selectedBox.surah}:${selectedBox.ayah}:${activeSyncSpeaker}` &&
    cutPhase.mode === "awaitStart";

  return (
    <div className="sync-studio min-h-screen bg-[#070d14] text-stone-200 font-sans select-none flex flex-col" dir="rtl">
      <AppNav />
      {/* خلفية الاستوديو: توهّج علوي هادئ يعطي عمقاً بدون تشتيت */}
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(900px_420px_at_88%_-8%,rgba(34,211,238,0.10),transparent),radial-gradient(700px_360px_at_6%_4%,rgba(245,158,11,0.07),transparent)]" />

      {/* عنصر الصوت المباشر مع استمرارية التشغيل والتحكم الحصري بالملفات */}
      <audio
        ref={audioRef}
        src={activeAudioUrl}
        onTimeUpdate={() => {
          if (!audioRef.current) return;
          const cur = audioRef.current.currentTime;
          setCurrentTime(cur);

          // 1. تكرار المقطع إن كان وضع التكرار الدقيق نشطاً
          if (loopingBoxRef.current) {
            if (cur >= loopingBoxRef.current.end) {
              audioRef.current.currentTime = loopingBoxRef.current.start;
              return;
            }
          }
          // 2. إيقاف الصوت فقط إذا كان المشغل في وضع استماع مقطع أو وصلة ربط محددة
          else if (boxStopAtRef.current !== null && cur >= boxStopAtRef.current) {
            audioRef.current.pause();
            boxStopAtRef.current = null;
            setIsPlaying(false);
          }
        }}
        onLoadedMetadata={() => {
          if (audioRef.current) setDuration(audioRef.current.duration);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          boxStopAtRef.current = null;
          loopingBoxRef.current = null;
          setIsLooping(false);
          setIsPlaying(false);
        }}
        onError={() => {
          const audio = audioRef.current;
          if (!audio) return;
          const isCustomMode = activeSyncSpeaker === "kids" ? kidsSourceType === "custom" : teacherSourceType === "custom";
          if (isCustomMode) {
            console.warn("Custom audio file decode/load error:", audio.src);
            toast({
              title: "تنبيه في ملف الصوت المختار",
              description: "تعذر تشغيل الملف المختار أو انتهت صلاحية الجلسة، يرجى إعادة اختيار الملف.",
              variant: "destructive",
            });
            return;
          }
          const fallback = getFallbackAudioUrl(selectedSurahNum);
          if (fallback && fallback !== audio.src) {
            audio.src = fallback;
            audio.load();
            if (isPlaying) audio.play().catch(() => {});
          }
        }}
      />

      {/* 🎛️ رأس الاستوديو: هوية جديدة + اللاعب وأزرار الوسم في صفّ واحد */}
      <header className="sticky top-0 z-40 border-b border-cyan-400/15 bg-[#070d14]/95 backdrop-blur-xl shadow-[0_10px_40px_-20px_rgba(34,211,238,0.45)]">
      <div className="max-w-[1700px] mx-auto px-4 pt-14 sm:pt-3 pb-2 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/surah-shading")}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 border border-white/5 transition-all flex items-center gap-1.5 text-xs font-bold"
          >
            <ArrowRight className="w-4 h-4" />
            <span>لوحة التظليل</span>
          </button>
          <div className="flex items-center gap-2.5">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center border transition-all ${
              activeSyncSpeaker === "kids"
                ? "bg-sky-500/15 border-sky-400/40 text-sky-300 shadow-lg shadow-sky-500/20"
                : "bg-amber-500/15 border-amber-400/40 text-amber-300 shadow-lg shadow-amber-500/20"
            }`}>
              {activeSyncSpeaker === "kids" ? <Baby className="w-5 h-5" /> : <GraduationCap className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-black text-white tracking-tight">
                استوديو المزامنة
                <span className="ms-2 text-[11px] font-mono font-normal text-cyan-300/80">
                  {selectedSurah?.name ? `سورة ${selectedSurah.name}` : `سورة ${selectedSurahNum}`} · صفحة {activePageSrc.replace("/pages/", "").replace(".jpg", "")}
                </span>
              </h1>
              <p className="text-[10px] text-stone-400">
                التظليل والتوقيت يُحفظان في ملفات الحاسوب المحلية
              </p>
            </div>
          </div>
        </div>

        {/* أزرار الحفظ وتبديل المعلم / الطفل السريعة */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* شارات الحفظ على الحاسوب والسيرفر */}
          <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1.5 rounded-xl border border-emerald-500/30">
            <HardDrive className="w-3.5 h-3.5" />
            <span>ملفات محلية</span>
          </div>

          {/* تبديل المعلم / الطفل */}
          <div className="flex items-center bg-black/50 p-1 rounded-xl border border-white/10">
            <button
              onClick={() => handleSwitchSpeaker("teacher")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeSyncSpeaker === "teacher"
                  ? "bg-amber-500 text-black shadow-lg shadow-amber-500/25"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>المعلم ({syncStats.teacherSyncedCount}/{syncStats.totalAyahs} آية)</span>
            </button>
            <button
              onClick={() => handleSwitchSpeaker("kids")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeSyncSpeaker === "kids"
                  ? "bg-sky-500 text-black shadow-lg shadow-sky-500/25"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Baby className="w-3.5 h-3.5" />
              <span>الطفل ({syncStats.kidsSyncedCount}/{syncStats.totalAyahs} آية)</span>
            </button>
          </div>

          <input ref={segmentImportInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportSegmentsJson} />
          <button
            onClick={() => segmentImportInputRef.current?.click()}
            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-all"
            title="استيراد ملف مقاطع JSON (schema_version/role/segments)"
          >
            <Upload className="w-4 h-4" />
            <span>استيراد مقاطع JSON</span>
          </button>

          <button                onClick={() => handleSaveSync()}
            disabled={isSaving}
            className={`px-4 py-2 rounded-xl text-black font-extrabold text-xs flex items-center gap-1.5 transition-all shadow-lg active:scale-95 disabled:opacity-50 ${
              activeSyncSpeaker === "kids"
                ? "bg-sky-400 hover:bg-sky-300 shadow-sky-500/25"
                : "bg-amber-500 hover:bg-amber-400 shadow-amber-500/25"
            }`}
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "جاري الحفظ..." : "حفظ الكل (محلي)"}</span>
          </button>
        </div>

        {/* الصف الثاني: اللاعب + خطوات الوسم الثلاث بضغطة واحدة */}
        <div className="max-w-[1700px] mx-auto px-4 pb-3 flex items-center gap-2 flex-nowrap overflow-x-auto sm:flex-wrap sm:overflow-visible">
          <div className="flex items-center gap-1 bg-black/50 border border-white/10 rounded-xl p-1">
            <button
              onClick={() => seek(currentTime - 1)}
              className="px-2 py-1.5 rounded-lg text-[11px] font-bold text-stone-400 hover:text-white"
              title="تراجع ثانية"
            >
              -1s
            </button>
            <button
              onClick={togglePlay}
              className={`w-9 h-9 rounded-lg flex items-center justify-center text-black ${
                activeSyncSpeaker === "kids" ? "bg-sky-400" : "bg-amber-400"
              }`}
              title="تشغيل / إيقاف (Space)"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              onClick={() => seek(currentTime + 1)}
              className="px-2 py-1.5 rounded-lg text-[11px] font-bold text-stone-400 hover:text-white"
              title="تقديم ثانية"
            >
              +1s
            </button>
          </div>

          <span className={`px-3 py-2 rounded-xl font-mono font-bold text-sm bg-black/60 border ${
            activeSyncSpeaker === "kids" ? "text-sky-300 border-sky-500/25" : "text-amber-300 border-amber-500/25"
          }`}>
            {formatTimestamp(currentTime)}
          </span>

          {/* سلسلة الوسم — خطوات متّصلة (١→٢→٣) */}
          <div className="flex items-stretch rounded-2xl overflow-hidden border border-white/10 bg-black/30">
            <button
              onClick={chainTeacherStart}
              className="group px-4 py-2.5 text-white text-[11px] font-black flex items-center gap-2 active:scale-95 transition-all bg-emerald-600 hover:bg-emerald-500"
              title="بداية تلاوة المعلم (1)"
            >
              <span className="w-5 h-5 rounded-md bg-black/25 text-[10px] flex items-center justify-center font-mono">1</span>
              <span>بداية المعلم</span>
            </button>
            <span className="flex items-center px-1 text-stone-500 text-xs select-none">›</span>
            <button
              onClick={chainTeacherEndKidStart}
              className={`group px-4 py-2.5 text-stone-950 text-[11px] font-black flex items-center gap-2 active:scale-95 transition-all ${
                activeSyncSpeaker === "kids" ? "bg-sky-400 hover:bg-sky-300" : "bg-amber-400 hover:bg-amber-300"
              }`}
              title="نهاية المعلم وبداية الطفل (2)"
            >
              <span className="w-5 h-5 rounded-md bg-black/20 text-[10px] flex items-center justify-center font-mono">2</span>
              <span>نهاية المعلم + بداية الطفل</span>
            </button>
            <span className="flex items-center px-1 text-stone-500 text-xs select-none">›</span>
            <button
              onClick={chainKidEndNext}
              className="group px-4 py-2.5 text-[11px] font-black flex items-center gap-2 active:scale-95 transition-all bg-white/5 text-stone-200 hover:bg-white/10"
              title="نهاية الطفل وبداية الآية التالية (3)"
            >
              <span className="w-5 h-5 rounded-md bg-white/10 text-[10px] flex items-center justify-center font-mono">3</span>
              <span>نهاية الطفل + التالية</span>
            </button>
          </div>

          <div className="flex-1" />

          <div className="flex items-center gap-2 text-[10px] font-mono text-stone-400">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              {syncStats.teacherSyncedCount}/{syncStats.totalAyahs}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-400" />
              {syncStats.kidsSyncedCount}/{syncStats.totalAyahs}
            </span>
          </div>
        </div>
      </div>
      </header>

      {/* المحتوى الرئيسي */}
      <main className="flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 max-w-[1700px] mx-auto w-full">
        
        {/* العمود الأيمن (لوحة التحكم، إعدادات الصوت، وأزرار الوسم) */}
        <section className="lg:col-span-7 flex flex-col gap-4">
          
          {/* كارت معلومات السورة الموثقة ومصدر الصوت */}
          <div className="bg-stone-900/80 border border-white/10 rounded-2xl p-4 shadow-xl space-y-3.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className={`text-xs font-bold flex items-center gap-1.5 ${
                activeSyncSpeaker === "kids" ? "text-sky-400" : "text-amber-400"
              }`}>
                <Sliders className="w-4 h-4" />
                <span>إعدادات مزامنة {activeSyncSpeaker === "kids" ? "تلاوة الطفل" : "تلاوة المعلم"}:</span>
              </span>
              <span className="text-[11px] text-stone-400">
                الصفحة الحالية: <span className="font-mono text-white">{activePageSrc}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* اختيار السورة */}
              <div>
                <label className="block text-[11px] text-stone-400 mb-1 font-bold">اختر السورة:</label>
                <select
                  value={selectedSurahNum}
                  onChange={(e) => {
                    setSelectedSurahNum(Number(e.target.value));
                    setDetection(null);
                    setDetectedSpeech(null);
                  }}
                  className="w-full bg-stone-950 border border-white/15 focus:border-amber-400 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
                >
                  {surahsList.map((s) => (
                    <option key={s.number} value={s.number}>
                      {s.number}. سورة {s.name} ({s.ayahCount} آيات)
                    </option>
                  ))}
                </select>
              </div>

              {/* اختيار الصفحة */}
              <div>
                <label className="block text-[11px] text-stone-400 mb-1 font-bold">صفحة المصحف:</label>
                <select
                  value={activePageSrc}
                  onChange={(e) => handlePageChange(e.target.value)}
                  className="w-full bg-stone-950 border border-white/15 focus:border-amber-400 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
                >
                  {allPages.map((src) => {
                    const label = (src.includes("0.jpg") || src.includes("fatiha"))
                      ? "الفاتحة (صفحة 0)"
                      : src.startsWith("custom:")
                        ? `صفحة مخصصة: ${src.replace("custom:", "")}`
                        : `صفحة ${src.replace("/pages/", "").replace(".jpg", "")}`;
                    return (
                      <option key={src} value={src}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* مصدر الصوت للمتحدث الحالي */}
              <div>
                <label className="block text-[11px] text-stone-400 mb-1 font-bold">
                  مصدر صوت {activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"}:
                </label>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => {
                      if (activeSyncSpeaker === "kids") setKidsSourceType("app");
                      else setTeacherSourceType("app");
                    }}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                      (activeSyncSpeaker === "kids" ? kidsSourceType : teacherSourceType) === "app"
                        ? (activeSyncSpeaker === "kids" ? "bg-sky-500/20 text-sky-300 border-sky-500/40 shadow" : "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow")
                        : "bg-white/5 border-white/10 text-stone-400 hover:text-white"
                    }`}
                  >
                    صوت التطبيق
                  </button>
                  <label
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border text-center cursor-pointer transition-all ${
                      (activeSyncSpeaker === "kids" ? kidsSourceType : teacherSourceType) === "custom"
                        ? (activeSyncSpeaker === "kids" ? "bg-sky-500/20 text-sky-300 border-sky-500/40 shadow" : "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow")
                        : "bg-white/5 border-white/10 text-stone-400 hover:text-white"
                    }`}
                  >
                    رفع ملف
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a"
                      onChange={activeSyncSpeaker === "kids" ? handleKidsFileUpload : handleTeacherFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* بطاقة معلومات السورة المحفوظة (حاسوب + سيرفر) */}
            <div className="bg-black/40 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-3 flex-wrap text-xs">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <Info className="w-4 h-4" />
                </span>
                <div>
                  <div className="font-bold text-white flex items-center gap-2">
                    <span>سورة {selectedSurah?.name} ({selectedSurah?.type || "مكية"})</span>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono">
                      {selectedSurah?.ayahCount} آيات
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-400 flex items-center gap-2 mt-0.5">
                    <span>مزامنة المعلم: <strong className="text-amber-400">{syncStats.teacherSyncedCount} آية</strong></span>
                    <span>•</span>
                    <span>مزامنة الطفل: <strong className="text-sky-400">{syncStats.kidsSyncedCount} آية</strong></span>
                    {savedMeta?.updatedAt && (
                      <>
                        <span>•</span>
                        <span className="text-stone-500">آخر حفظ: {new Date(savedMeta.updatedAt).toLocaleTimeString("ar")}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/20 flex items-center gap-1">
                  <CheckCheck className="w-3 h-3" />
                  <span>تزامن الآيات المتكررة مُفعّل</span>
                </span>
              </div>
            </div>

            {/* حالة الملف المخصص إن وُجد */}
            {((activeSyncSpeaker === "kids" && kidsCustomUrl) || (activeSyncSpeaker === "teacher" && teacherCustomUrl)) && (
              <div className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                activeSyncSpeaker === "kids"
                  ? "bg-sky-500/10 border-sky-500/20 text-sky-300"
                  : "bg-amber-500/10 border-amber-500/20 text-amber-300"
              }`}>
                <div className="flex items-center gap-2">
                  <FileAudio className="w-4 h-4 shrink-0" />
                  <span>
                    تم تعيين ملف صوتي مخصص لـ{activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"}:{" "}
                    <strong className="font-mono">
                      {(activeSyncSpeaker === "kids" ? kidsCustomFile?.name : teacherCustomFile?.name) || "ملف محفوظ محلياً"}
                    </strong>
                  </span>
                </div>
                <button
                  onClick={() => {
                    if (activeSyncSpeaker === "kids") {
                      setKidsCustomUrl("");
                      setKidsCustomFile(null);
                      setKidsSourceType("app");
                    } else {
                      setTeacherCustomUrl("");
                      setTeacherCustomFile(null);
                      setTeacherSourceType("app");
                    }
                  }}
                  className="text-stone-400 hover:text-red-400 text-[11px] font-bold"
                >
                  استعادة الافتراضي
                </button>
              </div>
            )}
          </div>

          {/* ⚖️ حساب المعلم والطفل: تغطية التوقيت ومدة كل متحدث (نقرة على أي بطاقة تبدّل الوضع) */}
          <div className="bg-stone-900/80 border border-white/10 rounded-2xl p-3 shadow-xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-extrabold text-stone-300 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-stone-400" />
                حساب المعلم والطفل
              </span>
              <span className="text-[10px] text-stone-500 font-mono">
                {syncStats.totalAyahs} آية في السورة
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {([
                {
                  key: "teacher" as const,
                  label: "المعلم",
                  icon: <GraduationCap className="w-4 h-4" />,
                  done: syncStats.teacherSyncedCount,
                  percent: syncStats.teacherPercent,
                  seconds: syncStats.teacherSeconds,
                  avg: syncStats.teacherAvg,
                  tone: "amber",
                },
                {
                  key: "kids" as const,
                  label: "طفل (تكرار الحفظ)",
                  icon: <Baby className="w-4 h-4" />,
                  done: syncStats.kidsSyncedCount,
                  percent: syncStats.kidsPercent,
                  seconds: syncStats.kidsSeconds,
                  avg: syncStats.kidsAvg,
                  tone: "sky",
                },
              ]).map((row) => (
                <button
                  key={row.key}
                  onClick={() => handleSwitchSpeaker(row.key)}
                  className={`text-right rounded-xl border p-2.5 transition-all active:scale-[0.99] ${
                    activeSyncSpeaker === row.key
                      ? row.tone === "sky"
                        ? "bg-sky-500/10 border-sky-500/40"
                        : "bg-amber-500/10 border-amber-500/40"
                      : "bg-black/30 border-white/10 hover:bg-black/50"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`flex items-center gap-1.5 text-xs font-extrabold ${row.tone === "sky" ? "text-sky-300" : "text-amber-300"}`}>
                      {row.icon}
                      {row.label}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-white">
                      {row.done}/{syncStats.totalAyahs}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mb-1.5">
                    <div
                      className={`h-full rounded-full ${row.tone === "sky" ? "bg-sky-400" : "bg-amber-400"}`}
                      style={{ width: `${row.percent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-stone-400 font-mono">
                    <span>{formatTimestamp(row.seconds)}</span>
                    <span>متوسط الآية {formatTimestamp(row.avg)}</span>
                  </div>
                  {row.done < syncStats.totalAyahs && (
                    <div className="text-[10px] text-rose-300/80 mt-1">
                      متبقٍ {syncStats.totalAyahs - row.done} آية بلا توقيت
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* مشغل الصوت والمسطرة الزمنية التفاعلية */}
          <div className="bg-stone-900/80 border border-white/10 rounded-2xl p-4 shadow-xl space-y-4">
            
            {/* رأس المشغل والوقت */}
            {/* رأس المشغل والوقت مع مؤشر الملف الحصري ومبدل السرعات */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <Volume2 className={`w-5 h-5 animate-pulse ${
                  activeSyncSpeaker === "kids" ? "text-sky-400" : "text-amber-400"
                }`} />
                <span className="text-sm font-bold text-white">
                  {selectedSurah?.name || `سورة ${selectedSurahNum}`}
                </span>
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                  activeSyncSpeaker === "kids"
                    ? "bg-sky-500/20 text-sky-300 border-sky-500/30"
                    : "bg-amber-500/20 text-amber-300 border-amber-500/30"
                }`}>
                  {activeSyncSpeaker === "kids" ? "صوت الطفل" : "صوت المعلم"}
                </span>

                {/* شارة الملف الحصري */}
                {((activeSyncSpeaker === "kids" && kidsSourceType === "custom" && kidsCustomUrl) ||
                  (activeSyncSpeaker === "teacher" && teacherSourceType === "custom" && teacherCustomUrl)) ? (
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    <span>ملف مخصص نشط حصرياً</span>
                  </span>
                ) : (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/5 text-stone-400 border border-white/10">
                    صوت التطبيق الافتراضي
                  </span>
                )}

              </div>

              {/* عداد التوقيت الدقيق */}
              <div className={`flex items-center gap-1 font-mono text-base sm:text-lg font-bold bg-black/50 px-3 py-1 rounded-xl border shadow-inner ${
                activeSyncSpeaker === "kids"
                  ? "text-sky-300 border-sky-500/20"
                  : "text-amber-300 border-amber-500/20"
              }`}>
                <span>{formatTimestamp(currentTime)}</span>
                <span className="text-stone-500 text-xs">/ {formatTimestamp(duration)}</span>
              </div>
            </div>

            {/* شريط المسطرة الزمنية التفاعلي */}
            <div className="space-y-1.5">
              <input
                type="range"
                min="0"
                max={duration || 100}
                step="0.05"
                value={currentTime}
                onChange={(e) => seek(parseFloat(e.target.value))}
                className={`w-full h-2.5 bg-stone-700 rounded-lg appearance-none cursor-pointer ${
                  activeSyncSpeaker === "kids" ? "accent-sky-500" : "accent-amber-500"
                }`}
              />
              <div className="flex justify-between text-[10px] font-mono text-stone-500 px-1">
                <span>00:00.00</span>
                <span>{formatTimestamp(duration / 2)}</span>
                <span>{formatTimestamp(duration)}</span>
              </div>
            </div>

            {/* أزرار المشغل السريع */}
            <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
              <button
                onClick={() => seek(currentTime - 5)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 border border-white/5 text-xs font-bold transition-all"
                title="تراجع 5 ثوانٍ"
              >
                -5s
              </button>
              <button
                onClick={() => seek(currentTime - 1)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 border border-white/5 text-xs font-bold transition-all"
                title="تراجع 1 ثانية"
              >
                -1s
              </button>
              <button
                onClick={() => seek(currentTime - 0.2)}
                className="px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-400 border border-white/5 text-[11px] font-mono transition-all"
                title="تراجع 0.2 ثانية (دقيق)"
              >
                -0.2s
              </button>

              {/* زر التشغيل والإيقاف الكبير المستمر */}
              <button
                onClick={togglePlay}
                className={`w-14 h-14 rounded-2xl text-black flex items-center justify-center font-bold shadow-xl transition-all active:scale-95 ${
                  activeSyncSpeaker === "kids"
                    ? "bg-sky-400 hover:bg-sky-300 shadow-sky-500/25"
                    : "bg-amber-500 hover:bg-amber-400 shadow-amber-500/25"
                }`}
                title="تشغيل / إيقاف مستمر (مسافة Space)"
              >
                {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-1" />}
              </button>

              <button
                onClick={() => seek(currentTime + 0.2)}
                className="px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-400 border border-white/5 text-[11px] font-mono transition-all"
                title="تقديم 0.2 ثانية (دقيق)"
              >
                +0.2s
              </button>
              <button
                onClick={() => seek(currentTime + 1)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 border border-white/5 text-xs font-bold transition-all"
                title="تقديم 1 ثانية"
              >
                +1s
              </button>
              <button
                onClick={() => seek(currentTime + 5)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 border border-white/5 text-xs font-bold transition-all"
                title="تقديم 5 ثوانٍ"
              >
                +5s
              </button>
            </div>

            {/* 📼 استوديو المقاطع: المرحلة 1 تسجيل حر · المرحلة 2 ربط المقاطع بالآية */}
            <Suspense fallback={null}>
            <SegmentsStudio
              surahNum={selectedSurahNum}
              surahName={selectedSurah?.name}
              speaker={activeSyncSpeaker}
              currentTime={currentTime}
              ayahs={studioAyahs}
              selectedAyah={selectedBox?.ayah ?? null}
              onSelectAyah={selectAyahForStudio}
              onPlayRange={playPartRange}
              onSeek={seek}
              onApplyParts={applyPartsToAyah}
              onExport={exportSegmentsJson}
              onExportMushaf={exportShadedMushafZip}
              exportingMushaf={exportingMushafZip}
            />
            </Suspense>

            {/* 🔗 لوحة واحدة لكل أدوات الربط: مفتاح تلقائي + ثلاثة إجراءات — بدل أزرار مبعثرة */}
            <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-stone-100 flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-amber-400" />
                  <span>ربط السورة كاملة</span>
                  <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full border ${
                    activeSyncSpeaker === "kids"
                      ? "bg-sky-500/10 border-sky-500/30 text-sky-300"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-300"
                  }`}>
                    {activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"} {activeSyncSpeaker === "kids" ? syncStats.kidsSyncedCount : syncStats.teacherSyncedCount}/{syncStats.totalAyahs}
                  </span>
                </span>

                <button
                  onClick={() => setAutoChain(v => !v)}
                  aria-pressed={autoChain}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-all active:scale-95 ${
                    autoChain
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-white/5 border-white/10 text-stone-400 hover:text-white"
                  }`}
                  title="عند وسم نهاية أي آية تُضبط بداية الآية التالية على نفس اللحظة تلقائياً (فاصل 0ms)"
                >
                  <span className={`w-8 h-4 rounded-full p-0.5 flex items-center transition-all ${autoChain ? "bg-emerald-500 justify-end" : "bg-stone-600 justify-start"}`}>
                    <span className="w-3 h-3 rounded-full bg-white shadow" />
                  </span>
                  <span>ربط تلقائي عند وسم النهاية</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  onClick={bridgeAllAyahs}
                  className="text-right rounded-xl bg-purple-600 hover:bg-purple-500 text-white p-2.5 shadow-md shadow-purple-900/20 transition-all active:scale-[0.98]"
                  title="سد كافة الفواصل بين الآيات المتتالية وجعل نهاية كل آية مطابقة لبداية الآية التالية"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-black">
                    <Zap className="w-3.5 h-3.5" />
                    سد كل الفواصل
                  </span>
                  <span className="block mt-1 text-[10px] leading-relaxed font-bold text-white/80">
                    نهاية كل آية = بداية التالية (0ms) — للآيات الموسومة.
                  </span>
                </button>

                <button
                  onClick={autoLinkWholeSurah}
                  disabled={isAutoLinking}
                  className="text-right rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white p-2.5 shadow-md shadow-emerald-900/20 transition-all active:scale-[0.98] disabled:opacity-50"
                  title="يحلّل الصوت، يوزّع توقيتات آيات السورة الناقصة على مربّعاتها في جميع صفحاتها، ثم يحفظ الكل فوراً"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-black">
                    <Zap className={`w-3.5 h-3.5 ${isAutoLinking ? "animate-pulse" : ""}`} />
                    {isAutoLinking ? "جاري ربط الآيات..." : "ربط الآيات الناقصة"}
                  </span>
                  <span className="block mt-1 text-[10px] leading-relaxed font-bold text-white/80">
                    يحلّل التسجيل ويضع التوقيت للآيات بلا توقيت، ثم يحفظ.
                  </span>
                </button>

                <button
                  onClick={detectSilenceAndAlign}
                  disabled={isDetecting}
                  className="text-right rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white p-2.5 shadow-md shadow-fuchsia-900/20 transition-all active:scale-[0.98] disabled:opacity-50"
                  title="يحلل تسجيل السورة ويكتشف فترات الصمت بين الآيات ثم يعرض توقيتات مقترحة تراجعها قبل الحفظ"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-black">
                    <Wand2 className={`w-3.5 h-3.5 ${isDetecting ? "animate-pulse" : ""}`} />
                    {isDetecting ? "جاري تحليل الصوت..." : "اكتشاف الصمت (معاينة)"}
                  </span>
                  <span className="block mt-1 text-[10px] leading-relaxed font-bold text-white/80">
                    يقترح التوقيتات من الصمت بين الآيات — تراجعها قبل الحفظ.
                  </span>
                </button>
              </div>
            </div>

            {/* نتيجة الربط الكامل: ما رُبط فعلاً وما يحتاج ضبطاً يدوياً */}
            {autoLinkReport && (
              <div className="mt-2 rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-3 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-extrabold text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    نتيجة الربط الكامل · {autoLinkReport.speaker === "kids" ? "الطفل" : "المعلم"}
                  </span>
                  <button
                    onClick={() => playPartRange(autoLinkReport.firstStart, autoLinkReport.lastEnd)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1 active:scale-95 transition-all"
                    title="استمع من بداية أول آية مربوطة إلى نهاية آخر آية للتحقق بالسمع"
                  >
                    <Headphones className="w-3 h-3" /> تحقق بالسمع
                  </button>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-stone-300">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-200">
                    رُبط الآن {autoLinkReport.linked} من {autoLinkReport.targets} آية
                  </span>
                  {autoLinkReport.kept > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
                      {autoLinkReport.kept} آية محفوظة كما هي
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10">{autoLinkReport.pages} صفحة</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10">{autoLinkReport.segments} مقطع</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
                    {formatTimestamp(autoLinkReport.firstStart)} → {formatTimestamp(autoLinkReport.lastEnd)}
                  </span>
                  {autoLinkReport.roughBoundaries > 0 && (
                    <span
                      className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300"
                      title="حدود بداية وقعت فوق صوت لا صمت — راجعها بالسمع قبل الاعتماد"
                    >
                      {autoLinkReport.roughBoundaries} حدّ يحتاج مراجعة
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* معاينة نتيجة الكشف: تُراجع وتُعدّل ثم تُطبَّق وتُحفظ */}
            {detection && (
              <div className="mt-3 rounded-2xl border border-fuchsia-500/35 bg-fuchsia-950/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-extrabold text-fuchsia-200 flex items-center gap-1.5">
                    <Wand2 className="w-4 h-4" />
                    المعاينة قبل التطبيق · {detection.rows.length} آية من {detection.segments} مقطع صوتي
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-stone-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={detection.includeBasmalah}
                      onChange={(e) => setDetectionBasmalah(e.target.checked)}
                      className="w-3.5 h-3.5 accent-fuchsia-500"
                    />
                    التسجيل يبدأ بالبسملة
                  </label>
                </div>

                <div className="max-h-60 overflow-auto rounded-xl border border-white/10 divide-y divide-white/5">
                  {detection.rows.map((row, i) => (
                    <div
                      key={`${row.ayah}-${i}`}
                      className={`grid grid-cols-[1fr_74px_74px_30px] items-center gap-2 px-2 py-1.5 text-[11px] ${
                        row.ayah === 0 ? "bg-amber-500/10" : ""
                      }`}
                    >
                      <span className="font-bold text-stone-200 truncate">
                        {row.label}
                        {row.boxCount > 1 && <span className="text-stone-500"> ×{row.boxCount}</span>}
                        {row.boxCount === 0 && row.ayah > 0 && <span className="text-fuchsia-400"> (جديد)</span>}
                        {typeof row.confidence === "number" && (
                          <span
                            className={`mr-1 text-[9px] font-mono px-1 py-0.5 rounded ${
                              row.confidence >= 75
                                ? "bg-emerald-500/15 text-emerald-300"
                                : row.confidence >= 50
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-rose-500/15 text-rose-300"
                            }`}
                            title="جودة التقسيم: عمق الصمت قبل الآية وانتظام طولها"
                          >
                            {row.confidence}%
                          </span>
                        )}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.start}
                        onChange={(e) => updateDetectionRow(i, "start", Number(e.target.value))}
                        className="w-full bg-black/50 border border-white/10 rounded-lg px-1.5 py-1 text-center font-mono text-[11px] text-stone-100 focus:outline-none focus:border-fuchsia-500/60"
                        title="بداية الآية بالثواني"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.end}
                        onChange={(e) => updateDetectionRow(i, "end", Number(e.target.value))}
                        className="w-full bg-black/50 border border-white/10 rounded-lg px-1.5 py-1 text-center font-mono text-[11px] text-stone-100 focus:outline-none focus:border-fuchsia-500/60"
                        title="نهاية الآية بالثواني"
                      />
                      <button
                        onClick={() => {
                          seek(row.start);
                          if (!isPlaying) togglePlay();
                        }}
                        className="w-7 h-7 rounded-lg bg-white/10 hover:bg-fuchsia-500/30 text-stone-200 flex items-center justify-center transition-colors"
                        title={`استمع من ${formatTimestamp(row.start)}`}
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={applyDetection}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-900/30 active:scale-95 transition-all"
                    title="تطبيق الأزمنة المعروضة وإنشاء مربع البسملة إن كان ناقصاً، ثم الحفظ في السيرفر"
                  >
                    <CheckCircle2 className="w-4 h-4" /> تطبيق وحفظ في السيرفر
                  </button>
                  <button
                    onClick={() => {
                      setDetection(null);
                      setDetectedSpeech(null);
                    }}
                    className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-stone-300 text-xs font-bold transition-colors"
                    title="إلغاء المعاينة دون تغيير أي شيء"
                  >
                    إلغاء
                  </button>
                </div>
                <p className="text-[10px] leading-relaxed text-stone-400">
                  اضغط ▶ لسماع الآية من بدايتها، وعدّل البداية/النهاية بدقة 0.01 ثانية عند الحاجة، ثم «تطبيق وحفظ».
                  إن بدأ التسجيل دون بسملة أزل علامة «التسجيل يبدأ بالبسملة».
                </p>
              </div>
            )}

            {/* 🔗 سلسلة الوسم: ثلاث خطوات مرقّمة بشرح واضح + دليل المفاتيح */}
            <div className="pt-2 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-black text-stone-200 inline-flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-amber-400" />
                  سلسلة الربط — ٣ خطوات لكل آية
                </span>
                <button
                  onClick={() => setShowShortcuts((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-stone-300 transition-colors"
                  title="عرض كل اختصارات لوحة المفاتيح"
                >
                  <Info className="w-3 h-3" />
                  {showShortcuts ? "إخفاء دليل المفاتيح" : "دليل المفاتيح"}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* ١ — بداية الآية */}
                <button
                  onClick={stampCurrentBoxStart}
                  className="text-right rounded-xl p-3 bg-gradient-to-b from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white shadow-lg shadow-emerald-950/30 active:scale-[0.98] transition-all"
                  title="تسجيل توقيت البداية للآية عند الثانية الحالية (مفتاح B)"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-black">
                      <span className="w-5 h-5 rounded-full bg-white/20 text-[10px] flex items-center justify-center font-mono">١</span>
                      بداية الآية
                    </span>
                    <span className="text-[10px] bg-black/30 px-2 py-0.5 rounded font-mono">B</span>
                  </span>
                  <span className="block mt-1 text-[10px] leading-relaxed text-emerald-50/90 font-bold">
                    اضغطها لحظة أن يبدأ {activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"} بالآية — تُسجَّل البداية وتُطبَّق على كل أسطر الآية في كل صفحاتها.
                  </span>
                </button>

                {/* ٢ — نهاية الآية + بداية التالية */}
                <button
                  onClick={stampCurrentBoxEnd}
                  className={`text-right rounded-xl p-3 shadow-lg active:scale-[0.98] transition-all ${
                    activeSyncSpeaker === "kids"
                      ? "bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 text-stone-950 shadow-sky-950/30"
                      : "bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-stone-950 shadow-amber-950/30"
                  }`}
                  title="تسجيل نهاية الآية، وضبط بداية الآية التالية على نفس اللحظة تلقائياً، ثم الانتقال للتالية (مفتاح E)"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-black">
                      <span className="w-5 h-5 rounded-full bg-black/20 text-[10px] flex items-center justify-center font-mono">٢</span>
                      نهاية الآية والتالي
                    </span>
                    <span className="text-[10px] bg-black/25 px-2 py-0.5 rounded font-mono">E</span>
                  </span>
                  <span className="block mt-1 text-[10px] leading-relaxed font-bold opacity-80">
                    عند آخر كلمة: تُثبَّت النهاية، وتبدأ الآية التالية من نفس اللحظة (فاصل 0ms)، وينتقل التحديد إليها — حتى لو كانت في الصفحة التالية.
                  </span>
                </button>

                {/* ٣ — قطع داخل الآية (١٣ جزءاً) */}
                <button
                  onClick={stampCutInAyah}
                  className={`text-right rounded-xl p-3 shadow-lg active:scale-[0.98] transition-all ${
                    awaitingPartStart
                      ? "bg-gradient-to-b from-fuchsia-500 to-pink-500 text-white shadow-fuchsia-950/30"
                      : "bg-stone-800 hover:bg-stone-700 text-stone-100 border border-white/15 shadow-black/40"
                  }`}
                  title="قطع داخل الآية: الضغطة الأولى نهاية المقطع الحالي، والتالية بداية المقطع التالي — دون الانتقال للآية التالية (Shift+H)"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-black">
                      <span className="w-5 h-5 rounded-full bg-black/40 text-[10px] flex items-center justify-center font-mono">٣</span>
                      {awaitingPartStart ? "بداية المقطع التالي" : "نهاية المقطع"}
                    </span>
                    <span className="text-[10px] bg-black/40 text-stone-200 px-2 py-0.5 rounded font-mono">Shift+H</span>
                  </span>
                  <span className="block mt-1 text-[10px] leading-relaxed font-bold opacity-70">
                    للآية الطويلة: الضغطة الأولى تُنهي المقطع الحالي، والتالية تفتح المقطع التالي في نفس الآية — لا تنتقل للآية التالية (E وحدها تنتقل).
                  </span>
                </button>
              </div>

              {showShortcuts && (
                <div className="rounded-xl border border-white/10 bg-black/30 p-2.5 space-y-1.5">
                  <p className="text-[10px] font-black text-amber-300 flex items-center gap-1.5">
                    <Info className="w-3 h-3" /> المفاتيح أثناء الاستماع (تعمل دون النقر على أي زر):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-bold text-stone-300">
                    {[
                      { k: "Space", d: "تشغيل / إيقاف التلاوة" },
                      { k: "B", d: "وسم بداية الآية الحالية" },
                      { k: "E", d: "وسم النهاية وربط بداية الآية التالية" },
                      { k: "3", d: "نهاية/بداية مقطع داخل نفس الآية" },
                      { k: "L", d: "تكرار الآية المحددة للاختبار" },
                      { k: "← / →", d: "تقديم أو تأخير الصوت ثانية واحدة" },
                      { k: "Alt + ← / →", d: "تحريك دقيق ٠٫٠٥ ثانية" },
                      { k: "1 / 2 / 3", d: "بداية المعلم · نهاية المعلم+بداية الطفل · نهاية الطفل+التالية" },
                    ].map((row) => (
                      <div key={row.k} className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[9.5px] bg-white/10 text-white px-1.5 py-0.5 rounded shrink-0">{row.k}</span>
                        <span className="truncate">{row.d}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] leading-relaxed text-stone-400 border-t border-white/10 pt-1.5">
                    الطريقة المختصرة: Space للتشغيل ← اضغط B مع بداية الآية ← اضغط E مع آخر كلمة ← تتحرك تلقائياً للآية التالية. عند نهاية الصفحة يُفتح تلقائياً مربّع الآية في الصفحة التالية من نفس السورة.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* وحدة الضبط الدقيق والربط الهندسي بين الآيات */}
          {selectedBox && (
            <div className="bg-gradient-to-b from-stone-900 to-stone-950 border border-white/15 rounded-2xl p-4 shadow-2xl space-y-3.5">
              <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs ${
                    activeSyncSpeaker === "kids" ? "bg-sky-500/20 text-sky-300 border border-sky-500/30" : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                  }`}>
                    {selectedBox.ayah === 0 ? "0" : selectedBox.ayah}
                  </span>
                  <div>
                    <h3 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-2">
                      <span>الضبط الدقيق لـ {selectedBox.label || (selectedBox.ayah === 0 ? "البسملة" : `الآية ${selectedBox.ayah}`)}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-stone-300">
                        {formatTimestamp(activeSyncSpeaker === "kids" ? selectedBox.kidsStart : selectedBox.audioStart)} → {formatTimestamp(activeSyncSpeaker === "kids" ? selectedBox.kidsEnd : selectedBox.audioEnd)}
                      </span>
                    </h3>
                    <p className="text-[11px] text-stone-400">
                      أزرار التحريك الدقيق بالأجزاء من الثانية لضبط مخارج الحروف والوقف وسد الفواصل
                    </p>
                  </div>
                </div>

                {/* أزرار العمليات والاختبار السريعة للآية */}
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => toggleLoopSelectedBox(selectedBox)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm ${
                      isLooping
                        ? "bg-emerald-500 text-black border-emerald-400 animate-pulse font-black"
                        : "bg-white/5 hover:bg-white/10 text-emerald-400 border-emerald-500/30"
                    }`}
                    title="تكرار الآية بشكل حلقي مستمر لاختبار الدقة (مفتاح L)"
                  >
                    <Repeat className={`w-3.5 h-3.5 ${isLooping ? "animate-spin" : ""}`} />
                    <span>{isLooping ? "إيقاف التكرار" : "تكرار الآية للاختبار"}</span>
                  </button>

                  <button
                    onClick={() => previewBoxTransition(selectedBox)}
                    className="px-3 py-1.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm"
                    title="استماع لنقطة الوصل بين هذه الآية والآية التالية"
                  >
                    <Headphones className="w-3.5 h-3.5 text-purple-400" />
                    <span>استماع لوصلة الربط</span>
                  </button>

                  <button
                    onClick={() => playBoxAudio(selectedBox)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-sm ${
                      activeSyncSpeaker === "kids"
                        ? "bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border-sky-500/40"
                        : "bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40"
                    }`}
                    title="تشغيل هذه الآية فقط من البداية للنهاية"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>تشغيل الآية</span>
                  </button>
                </div>
              </div>

              {/* صفوف الضبط الدقيق بالأجزاء من الثانية */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* ضبط البداية */}
                <div className="bg-black/40 border border-white/5 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-emerald-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>توقيت البداية:</span>
                    </span>
                    <span className="font-mono text-white bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      {formatTimestamp(activeSyncSpeaker === "kids" ? selectedBox.kidsStart : selectedBox.audioStart)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-stone-500 font-bold ml-1">تعديل:</span>
                    {[-0.5, -0.1, -0.05, 0.05, 0.1, 0.5].map((delta) => (
                      <button
                        key={`start-nudge-${delta}`}
                        onClick={() => adjustTiming(activePageSrc, selectedBoxIndex, "start", delta)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border transition-all active:scale-90 ${
                          delta < 0
                            ? "bg-white/5 hover:bg-white/10 text-stone-300 border-white/10"
                            : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30"
                        }`}
                      >
                        {delta > 0 ? `+${delta}s` : `${delta}s`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ضبط النهاية */}
                <div className="bg-black/40 border border-white/5 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-amber-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>توقيت النهاية:</span>
                    </span>
                    <span className="font-mono text-white bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {formatTimestamp(activeSyncSpeaker === "kids" ? selectedBox.kidsEnd : selectedBox.audioEnd)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-stone-500 font-bold ml-1">تعديل:</span>
                    {[-0.5, -0.1, -0.05, 0.05, 0.1, 0.5].map((delta) => (
                      <button
                        key={`end-nudge-${delta}`}
                        onClick={() => adjustTiming(activePageSrc, selectedBoxIndex, "end", delta)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border transition-all active:scale-90 ${
                          delta < 0
                            ? "bg-white/5 hover:bg-white/10 text-stone-300 border-white/10"
                            : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30"
                        }`}
                      >
                        {delta > 0 ? `+${delta}s` : `${delta}s`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* استوديو الأجزاء: تصميم جديد بالكامل — ملخص محسوب + شريط زمني موحّد + بطاقة لكل جزء */}
              <PartsStudio
                parts={boxParts(selectedBox)}
                currentTime={currentTime}
                rms={detectedRmsRef.current}
                suggested={suggestedPartCount(selectedBox)}
                hasSavedParts={(selectedBox.parts?.length ?? 0) > 0}
                isAnalyzing={isPartsAnalyzing}
                onSmartSplit={smartSplitSelectedBox}
                onSetCount={setBoxPartsCount}
                onAppend={() => updateBoxParts(appendBoxPart(selectedBox, currentTime))}
                onReset={() => updateBoxParts([])}
                onPatch={patchSelectedBoxPart}
                onStamp={stampSelectedBoxPart}
                onDelete={(id) => updateBoxParts(boxParts(selectedBox).filter((p) => p.id !== id))}
                onSeek={seek}
                onPlayRange={playPartRange}
              />
            </div>
          )}

          {/* جدول مربعات التظليل وتوقيتاتها الخاصة بالسورة */}
          <div className="bg-stone-900/80 border border-white/10 rounded-2xl p-4 shadow-xl space-y-3 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>آيات السورة ({syncStats.totalAyahs} آية · {surahBoxes.length} مربع · {surahPagesList.length} صفحة):</span>
                <span className="text-[10px] font-bold text-stone-400">صفّ واحد لكل آية</span>
              </span>
              <span className="text-[10px] text-stone-400 font-mono">
                المتحدث النشط: {activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"}
              </span>
            </div>

            <p className="text-[10px] font-bold text-amber-300/80 flex items-center gap-1.5">
              <Link2 className="w-3 h-3 shrink-0" />
              <span>انقر رقم الآية: الضغطة الأولى بداية، والثانية نهاية من وقت الصوت الحالي.</span>
            </p>

            {/* 🗂️ صفحات السورة: قد تمتد السورة على صفحتين — بدّل بضغطة واحدة */}
            {surahPagesList.length > 1 && (
              <div className="flex items-center gap-2 flex-wrap text-[11px] border-t border-white/5 pt-2">
                <span className="font-bold text-stone-300 flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  <span>صفحات السورة ({surahPagesList.length}):</span>
                </span>
                {surahPagesList.map((page) => {
                  const prog = pageProgress(page);
                  const isActive = page === activePageSrc;
                  return (
                    <button
                      key={`surah-page-${page}`}
                      onClick={() => handlePageChange(page)}
                      className={`px-2.5 py-1 rounded-lg border font-bold font-mono flex items-center gap-1.5 transition-all ${
                        isActive
                          ? "bg-amber-500 text-black border-amber-400 shadow-lg shadow-amber-500/25"
                          : "bg-white/5 text-stone-300 border-white/10 hover:bg-white/10"
                      }`}
                      title={`عرض مربّعات صفحة ${page} وربطها بالصوت — تظهر آيات كل الصفحات في الجدول بغضّ النظر عن الصفحة المعروضة`}
                    >
                      <span>صفحة {page.replace("/pages/", "").replace(".jpg", "")}</span>
                      <span className={`text-[10px] ${isActive ? "text-black/70" : "text-stone-500"}`}>
                        {prog.done}/{prog.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {surahPagesList.length > 1 && (
              <p className="text-[10px] leading-relaxed text-emerald-200 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
                سورة {selectedSurah?.name} ممتدة على {surahPagesList.length} صفحات: كل آياتها في هذا الجدول، وأي توقيت تعدّله هنا يُطبّق ويُحفظ في صفحاتها كلها تلقائياً — والنقر على آية من صفحة أخرى يفتح صفحتها.
              </p>
            )}

            <div className="space-y-2 overflow-y-auto max-h-[380px] pr-1 flex-1">
              {surahBoxes.length === 0 ? (
                <div className="text-center py-8 text-stone-500 text-xs border border-dashed border-white/10 rounded-xl">
                  لا توجد مربّعات تظليل لهذه السورة في أي صفحة من صفحاتها.
                  <br />
                  <Link to={`/surah-shading?surah=${selectedSurahNum}`} className="text-amber-400 hover:underline mt-2 inline-block font-bold">
                    انقر هنا لفتح لوحة التظليل ورسم المربعات أولاً
                  </Link>
                </div>
              ) : (
                groupedSurahBoxes.map(({ box, targets, boxCount, page: rowPage }) => {
                  const originalIndex = targets[0].index;
                  const isSelected = targets.some((t) => t.page === activePageSrc && t.index === selectedBoxIndex);
                  const isOtherPage = rowPage !== activePageSrc;
                  const rowPageLabel = rowPage.replace("/pages/", "").replace(".jpg", "");
                  const isTeacherSynced = box.audioStart !== undefined && box.audioEnd !== undefined;
                  const isKidsSynced = box.kidsStart !== undefined && box.kidsEnd !== undefined;
                  const isSynced = activeSyncSpeaker === "kids" ? isKidsSynced : isTeacherSynced;

                  const isCurrentlyPlaying = isPlaying && (
                    activeSyncSpeaker === "kids"
                      ? (box.kidsStart !== undefined && box.kidsEnd !== undefined && currentTime >= box.kidsStart && currentTime <= box.kidsEnd)
                      : (box.audioStart !== undefined && box.audioEnd !== undefined && currentTime >= box.audioStart && currentTime <= box.audioEnd)
                  );

                  return (
                    <div
                      key={`sync-row-${box.surah}-${box.ayah}-${rowPage}`}
                      onClick={() => selectBox(rowPage, originalIndex)}
                      className={`relative overflow-hidden p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected
                          ? (activeSyncSpeaker === "kids"
                              ? "bg-sky-500/12 border-sky-400/80 shadow-[0_12px_30px_-18px_rgba(56,189,248,0.9)]"
                              : "bg-amber-500/12 border-amber-400/80 shadow-[0_12px_30px_-18px_rgba(245,158,11,0.9)]")
                          : isCurrentlyPlaying
                          ? "bg-emerald-500/12 border-emerald-400/70"
                          : isSynced
                          ? "bg-white/[0.03] border-white/10 hover:border-white/20 hover:bg-white/[0.06]"
                          : "bg-rose-500/[0.06] border-rose-500/25 hover:bg-rose-500/10"
                      }`}
                    >
                      <span className={`absolute inset-y-2 right-0 w-1 rounded-full ${
                        isSelected
                          ? (activeSyncSpeaker === "kids" ? "bg-sky-400" : "bg-amber-400")
                          : isCurrentlyPlaying
                          ? "bg-emerald-400"
                          : isSynced
                          ? "bg-emerald-400/40"
                          : "bg-rose-400/50"
                      }`} />
                      {/* معلومات المربع ورقم الآية */}
                      <div className="flex items-center gap-2.5 min-w-[150px]">
                        <div>
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); stampAyahNumber(rowPage, originalIndex); }}
                              className={`min-w-[34px] h-8 px-2 rounded-xl text-[13px] font-black text-center transition-all active:scale-95 border ${
                                isSynced
                                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/25"
                                  : "bg-white/5 border-white/15 text-stone-200 hover:bg-white/15"
                              }`}
                              title={`انقر على رقم الآية لتوسم توقيت ${activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"} من الصوت الحالي: الضغطة الأولى بداية، والثانية نهاية`}
                            >
                              {box.label || (box.ayah === 0 ? "بسملة" : `الآية ${box.ayah}`)}
                            </button>
                            {(box.parts?.length ?? 0) > 1 && (
                              <span
                                className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/30"
                                title={`هذه الآية مقسومة إلى ${box.parts!.length} أجزاء: المعلم يقرأ الجزء ثم يعيده الطفل`}
                              >
                                {box.parts!.length} أجزاء
                              </span>
                            )}
                            {boxCount > 1 && (
                              <span
                                className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30"
                                title={`الآية ممتدة على ${boxCount} مربّعات — التوقيت واحد لها جميعاً، وتعديله هنا يُطبَّق عليها كلها`}
                              >
                                {boxCount} أسطر
                              </span>
                            )}
                            {isOtherPage && (
                              <span
                                className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full bg-stone-700/60 text-stone-200 border border-white/15"
                                title={`هذه الآية في صفحة ${rowPageLabel} — النقر عليها يعرض صفحتها`}
                              >
                                ص {rowPageLabel}
                              </span>
                            )}
                            {isCurrentlyPlaying && (
                              <Volume2 className="w-3.5 h-3.5 text-emerald-400 animate-bounce" />
                            )}
                          </div>
                          <div className="text-[10px] text-stone-400 font-mono">
                            {Math.round(box.x)}×{Math.round(box.y)} · {Math.round(box.width)}×{Math.round(box.height)}
                          </div>
                        </div>
                      </div>

                      {/* حقول التوقيت: المعلم والطفل معاً بوضوح تام */}
                      <div className="flex items-center gap-2.5 text-xs font-mono flex-wrap" onClick={(e) => e.stopPropagation()}>
                        {/* توقيت المعلم */}
                        <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-all ${
                          activeSyncSpeaker === "teacher"
                            ? "bg-amber-500/15 border-amber-400/50 text-amber-300"
                            : "bg-black/40 border-white/5 text-stone-400"
                        }`}>
                          <span className="text-[10px] font-bold">المعلم:</span>
                          <TimingNumberInput
                            value={box.audioStart}
                            placeholder="بدء"
                            onCommit={(n) => updateBoxTiming(rowPage, originalIndex, n, box.audioEnd, "teacher")}
                            className="w-14 bg-transparent text-amber-300 font-bold outline-none text-left"
                          />
                          <span>→</span>
                          <TimingNumberInput
                            value={box.audioEnd}
                            placeholder="نهاية"
                            onCommit={(n) => updateBoxTiming(rowPage, originalIndex, box.audioStart, n, "teacher")}
                            className="w-14 bg-transparent text-amber-300 font-bold outline-none text-left"
                          />
                        </div>

                        {/* توقيت الطفل */}
                        <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border transition-all ${
                          activeSyncSpeaker === "kids"
                            ? "bg-sky-500/15 border-sky-400/50 text-sky-300"
                            : "bg-black/40 border-white/5 text-stone-400"
                        }`}>
                          <span className="text-[10px] font-bold">الطفل:</span>
                          <TimingNumberInput
                            value={box.kidsStart}
                            placeholder="بدء"
                            onCommit={(n) => updateBoxTiming(rowPage, originalIndex, n, box.kidsEnd, "kids")}
                            className="w-14 bg-transparent text-sky-300 font-bold outline-none text-left"
                          />
                          <span>→</span>
                          <TimingNumberInput
                            value={box.kidsEnd}
                            placeholder="نهاية"
                            onCommit={(n) => updateBoxTiming(rowPage, originalIndex, box.kidsStart, n, "kids")}
                            className="w-14 bg-transparent text-sky-300 font-bold outline-none text-left"
                          />
                        </div>

                        {/* مؤشر الربط وسد الفواصل مع الآية السابقة */}
                        {(() => {
                          const isKid = activeSyncSpeaker === "kids";
                          const curStart = isKid ? box.kidsStart : box.audioStart;
                          const curEnd = isKid ? box.kidsEnd : box.audioEnd;
                          // البحث عن الآية السابقة مباشرة
                          const prevSorted = groupedSurahBoxes.find(item => item.box.ayah === box.ayah - 1);
                          if (!prevSorted) return null;
                          const prevEnd = isKid ? prevSorted.box.kidsEnd : prevSorted.box.audioEnd;
                          if (curStart === undefined || prevEnd === undefined) return null;

                          const gap = Number((curStart - prevEnd).toFixed(2));
                          if (Math.abs(gap) <= 0.02) {
                            return (
                              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/30 flex items-center gap-1" title="متصلة مباشرة بفاصل 0ms">
                                <Link2 className="w-3 h-3" />
                                <span>متصلة</span>
                              </span>
                            );
                          } else if (gap > 0.02) {
                            return (
                              <button
                                onClick={() => updateBoxTiming(rowPage, originalIndex, prevEnd, curEnd, activeSyncSpeaker)}
                                className="text-[10px] font-bold text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 rounded-lg border border-amber-500/40 flex items-center gap-1 transition-all shadow-sm"
                                title="انقر لسد الفاصل الزمني وربط بداية هذه الآية بنهاية الآية السابقة فوراً"
                              >
                                <span>فاصل {gap}s</span>
                                <Zap className="w-3 h-3 text-amber-400" />
                                <span>سد الربط</span>
                              </button>
                            );
                          }
                          return null;
                        })()}
                      </div>

                      {/* أزرار العمليات للمربع */}
                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => playBoxAudio(box)}
                          className={`p-1.5 rounded-lg border transition-all text-xs ${
                            activeSyncSpeaker === "kids"
                              ? "bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30"
                              : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30"
                          }`}
                          title={`استمع لمقطع ${activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"}`}
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => toggleLoopSelectedBox(box)}
                          className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/25 transition-all text-xs"
                          title="تكرار الآية للاختبار الدقيق"
                        >
                          <Repeat className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => previewBoxTransition(box)}
                          className="p-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border border-purple-500/25 transition-all text-xs"
                          title="استماع لوصلة الربط مع الآية التالية"
                        >
                          <Headphones className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => clearBoxTiming(rowPage, originalIndex, activeSyncSpeaker)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-all text-xs"
                          title={`مسح توقيت ${activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"} لهذا المربع`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* العمود الأيسر (معاينة حية لصفحة المصحف ومربعات التظليل أثناء النطق) */}
        <section className="lg:col-span-5 flex flex-col gap-3">
          <div className="bg-stone-900/80 border border-white/10 rounded-2xl p-3 shadow-xl flex items-center justify-between">
            <span className={`text-xs font-bold flex items-center gap-1.5 ${
              activeSyncSpeaker === "kids" ? "text-sky-400" : "text-amber-400"
            }`}>
              <Eye className="w-4 h-4" />
              <span>معاينة حية لتظليل {activeSyncSpeaker === "kids" ? "الطفل" : "المعلم"}:</span>
            </span>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setPreviewNightMode((v) => !v)}
                className={`p-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 transition-all ${
                  previewNightMode ? "bg-indigo-500/20 border-indigo-500/40 text-indigo-300" : "bg-white/5 border-white/10 text-stone-400"
                }`}
                title="معاينة الوضع الليلي"
              >
                {previewNightMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>

              <button
                onClick={() => setScale((s) => Math.min(0.9, s + 0.05))}
                className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 flex items-center justify-center text-xs"
                title="تكبير"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setScale((s) => Math.max(0.25, s - 0.05))}
                className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 flex items-center justify-center text-xs"
                title="تصغير"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* لوحة الكانفاس الحاملة لصفحة المصحف */}
          <div className="flex-1 bg-stone-950/90 border border-white/10 rounded-2xl p-4 flex items-center justify-center overflow-auto shadow-2xl min-h-[500px]">
            <div
              className="relative shadow-2xl rounded-xl overflow-hidden ring-1 ring-white/10"
              style={{
                width: PAGE_IMAGE_SIZE.width * scale,
                height: PAGE_IMAGE_SIZE.height * scale,
              }}
            >
              {/* صورة صفحة المصحف */}
              <img
                src={activePageSrc}
                alt="صفحة المصحف"
                className="absolute inset-0 w-full h-full object-fill pointer-events-none transition-all duration-300"
                style={{
                  filter: previewNightMode
                    ? "invert(0.92) hue-rotate(180deg) brightness(0.88) contrast(1.15)"
                    : "none",
                }}
                draggable={false}
              />

              {/* مربعات التظليل على الصفحة */}
              {pageBoxes.map((box, idx) => {
                const isSelected = idx === selectedBoxIndex;
                const isKid = activeSyncSpeaker === "kids";

                const isBoxActiveWithAudio = isPlaying && (
                  isKid
                    ? (box.kidsStart !== undefined && box.kidsEnd !== undefined && currentTime >= box.kidsStart && currentTime <= box.kidsEnd)
                    : (box.audioStart !== undefined && box.audioEnd !== undefined && currentTime >= box.audioStart && currentTime <= box.audioEnd)
                );

                const activeBg = isKid ? "rgba(14, 165, 233, 0.55)" : "rgba(245, 158, 11, 0.55)";
                const selectedBg = isKid ? "rgba(14, 165, 233, 0.35)" : "rgba(245, 158, 11, 0.35)";
                const idleBg = isKid ? "rgba(14, 165, 233, 0.15)" : "rgba(245, 158, 11, 0.15)";
                const activeBorder = isKid ? "#0ea5e9" : "#f59e0b";
                const activeShadow = isKid
                  ? "0 0 30px rgba(14, 165, 233, 0.9), inset 0 0 15px rgba(14, 165, 233, 0.5)"
                  : "0 0 30px rgba(245, 158, 11, 0.9), inset 0 0 15px rgba(245, 158, 11, 0.5)";

                return (
                  <div
                    key={`canvas-box-${box.surah}-${box.ayah}-${idx}`}
                    onClick={() => {
                      setSelectedBoxIndex(idx);
                      // تحديد المربع فقط دون إيقاف أو قطع التلاوة المستمرة
                    }}
                    style={{
                      left: box.x * scale,
                      top: box.y * scale,
                      width: box.width * scale,
                      height: box.height * scale,
                      backgroundColor: isBoxActiveWithAudio
                        ? activeBg
                        : isSelected
                        ? selectedBg
                        : idleBg,
                      borderColor: isBoxActiveWithAudio
                        ? activeBorder
                        : isSelected
                        ? "#ffffff"
                        : isKid ? "rgba(14, 165, 233, 0.5)" : "rgba(245, 158, 11, 0.5)",
                      boxShadow: isBoxActiveWithAudio
                        ? activeShadow
                        : isSelected
                        ? "0 0 20px rgba(255, 255, 255, 0.5)"
                        : "none",
                    }}
                    className={`absolute z-20 rounded-lg border-2 cursor-pointer transition-all ${
                      isBoxActiveWithAudio
                        ? (isKid ? "ring-4 ring-sky-400 scale-[1.02] animate-pulse" : "ring-4 ring-amber-400 scale-[1.02] animate-pulse")
                        : isSelected
                        ? "ring-2 ring-white"
                        : "hover:border-white"
                    }`}
                  >
                    {/* شارة رقم الآية / اسم المربع مع شارة المتحدث */}
                    <span
                      className={`absolute -top-3.5 right-2 px-2 py-0.5 rounded-full text-[9px] font-bold shadow-md flex items-center gap-1 ${
                        isBoxActiveWithAudio
                          ? (isKid ? "bg-sky-400 text-black animate-bounce font-black" : "bg-amber-500 text-black animate-bounce font-black")
                          : isSelected
                          ? "bg-white text-black"
                          : "bg-black/80 text-white"
                      }`}
                    >
                      {isKid ? "الطفل: " : "المعلم: "}
                      {box.label || (box.ayah === 0 ? "بسملة" : `آية ${box.ayah}`)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

      </main>
    </div>
  );
}
