import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight, RotateCcw, Save, Trash2, Plus, Sparkles,
  Palette, Eye, EyeOff, ZoomIn, ZoomOut, Check, ChevronLeft,
  ChevronRight, Volume2, Maximize2, Move, Sliders, Copy, Image as ImageIcon,
  Layers, Upload, Server, Crosshair, BookOpen, Search, X, Zap, CheckCircle2
} from "lucide-react";
import { getAllSurahs, getSurahByNumber, SurahInfo } from "@/data/quranData";
import {
  getPageAyahBoxes, savePageAyahBoxes, AyahBox, getAllPageSources,
  PAGE_IMAGE_SIZE, AYAH_COORDINATES, syncCoordinatesFromServer,
  getPageSections, getSurahFirstPage, getSurahPageList, generateDefaultBoxesForPage,
  isSurahOnPage, getSavedAyahCoordinates, getSavedPageBoxes, saveAllAyahBoxesToServer, restoreCoordinatesFromServer
} from "@/data/ayahCoordinates";
import {
  SurahRegion, getSurahRegistry, getSurahRegistryEntry,
  upsertSurahRegistryEntry, syncSurahRegistryFromServer, SurahRegistryEntry
} from "@/data/surahRegions";
import { getCustomPages, syncAllPageImagesFromServer, saveShadingCustomColorToServer, syncShadingCustomColorFromServer, getLocalShadingCustomColor } from "@/data/customPages";
import { applyAndSaveShading, getLocalShadingSettings, DEFAULT_SETTINGS } from "@/services/shadingSyncService";
import { surahPageMap } from "@/data/surahPages";
import { toast } from "@/hooks/use-toast";

// خريطة «السورة ← أول صفحة لها» مشتقة من جدول أقسام الصفحات الحقيقي.
// (كانت مكتوبة يدوياً ومزاحة بصفحة كاملة، فكانت تُفتح صفحة لا تحتوي السورة ويضيع التظليل.)
const SURAH_TO_DEFAULT_PAGE: Record<number, string> = (() => {
  const map: Record<number, string> = {};
  for (let n = 1; n <= 114; n++) {
    const page = getSurahFirstPage(n);
    if (page) map[n] = page;
  }
  return map;
})();

// نماذج ألوان جاهزة سريعة
const COLOR_SWATCHES = [
  { hex: "#eab308", name: "ذهبي ملكي" },
  { hex: "#10b981", name: "أخضر زمردي" },
  { hex: "#0284c7", name: "أزرق سماوي" },
  { hex: "#f43f5e", name: "وردي زاهر" },
  { hex: "#a855f7", name: "بنفسجي فاخر" },
  { hex: "#f97316", name: "برتقالي مشرق" },
  { hex: "#14b8a6", name: "تركواز هادئ" },
  { hex: "#84cc16", name: "ليموني نضر" },
];

const clamp = (val: number, min: number, max: number) => Math.min(Math.max(val, min), max);

// توحيد صيغة مصدر الصفحة (/pages/xxx.jpg أو custom:xxx أو رابط خارجي)
const normalizePageSrc = (src: string): string | null => {
  if (!src) return null;
  if (src.startsWith("http") || src.startsWith("data:")) return src;
  const s = src.replace(/^\/+/, "");
  if (s.startsWith("custom:") || s.startsWith("custom/")) return "custom:" + s.replace(/^custom[:\/]/, "");
  const name = s.replace(/^pages\//, "");
  if (name.includes("fatiha")) return "/pages/0.jpg";
  return name ? `/pages/${name}` : null;
};

// هل الصفحة هي صفحة الفاتحة (0)؟ — مطابقة دقيقة حتى لا تُخطئ مع 590.jpg أو 600.jpg
const isFatihaSrc = (src: string) => src.includes("fatiha") || /\/pages\/0\.jpg$/.test(src);

// رقم الصفحة من مصدرها (لترتيب قائمة الصفحات)
const pageNumber = (src: string): number => {
  if (isFatihaSrc(src)) return 0;
  if (src.startsWith("custom:")) return 999999;
  const m = src.match(/\d+/);
  return m ? parseInt(m[0], 10) : 999998;
};

const comparePageSrc = (a: string, b: string) => pageNumber(a) - pageNumber(b);

// اسم مختصر للصفحة يُعرض في الأزرار والقوائم
const pageLabel = (src: string) => {
  if (isFatihaSrc(src)) return "الفاتحة (ص 0)";
  if (src.startsWith("custom:")) return `مخصصة ${src.replace("custom:", "").replace(/\.[a-z]+$/i, "")}`;
  if (src.startsWith("http") || src.startsWith("data:")) return "صورة خارجية";
  return `صفحة ${src.replace("/pages/", "").replace(/\.[a-z]+$/i, "")}`;
};

function hexToRgba(hex: string, alpha: number) {
  let c = (hex || "#eab308").replace("#", "");
  if (c.length === 3) c = c.split("").map((x) => x + x).join("");
  const num = parseInt(c, 16) || 0;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function SurahShadingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialSurah = Number(searchParams.get("surah")) || 1;

  const surahsList = useMemo(() => getAllSurahs(), []);
  const [selectedSurahNum, setSelectedSurahNum] = useState<number>(initialSurah);

  // صور السيرفر: Hugging Face + Supabase + المحلية
  const [serverImagesMap, setServerImagesMap] = useState<Record<string, string>>({});

  // مصادر الصفحات المتوفرة
  // تُملأ فوراً بالمصادر المحلية حتى تظهر قائمة الصفحات بدون انتظار الشبكة
  const [allPages, setAllPages] = useState<string[]>(() =>
    Array.from(new Set(getAllPageSources().map((s) => normalizePageSrc(s)).filter(Boolean) as string[]))
      .sort(comparePageSrc)
  );
  const [activePageSrc, setActivePageSrc] = useState<string>("/pages/0.jpg");

  // مربعات التظليل على صورة المصحف
  const [boxes, setBoxes] = useState<AyahBox[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [history, setHistory] = useState<AyahBox[][]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingAll, setIsUploadingAll] = useState(false);
  const [isRestoringServer, setIsRestoringServer] = useState(false);
  const [serverSavedStatus, setServerSavedStatus] = useState<boolean>(true);

  // مؤشر التعديلات غير المحفوظة — يظهر فور تعديل المربعات حتى يضغط المستخدم «حفظ في السيرفر»
  const markUnsaved = useCallback(() => setServerSavedStatus(false), []);

  // عدد مربعات التظليل المحفوظة لكل سورة (تُحسب من السيرفر/المحلي عند فتح قائمة السور)
  const [surahBoxCounts, setSurahBoxCounts] = useState<Record<number, number>>({});
  // السور التي لديها مربع بسملة محفوظ (ayah === 0) — تُعرض بشارة 🕌
  const [surahBismillahFlags, setSurahBismillahFlags] = useState<Record<number, boolean>>({});

  // مزامنة سجل السور المركزي عند فتح الصفحة (مرة واحدة)
  const [registrySyncDone, setRegistrySyncDone] = useState(false);

  // مظهر التظليل المحدد من المستخدم بالكامل
  const [customColor, setCustomColor] = useState<string>(() => {
    // اللون يأتي من المفتاح المنفصل الذي يحدده المستخدم، ثم من إعدادات التظليل.
    // (كان الافتراضي "#eab308" — ذهبي — فيرجع اللون الذهبي عند أول فتح)
    const saved = getLocalShadingCustomColor();
    if (saved?.color) return saved.color;
    const settings = getLocalShadingSettings();
    if (settings.teacherColor) return settings.teacherColor;
    return DEFAULT_SETTINGS.teacherColor;
  });
  const [opacity, setOpacity] = useState<number>(0.35);
  const [glowEnabled, setGlowEnabled] = useState(true);

  // إظهار مربعات التظليل الدائمة — تُخفى تلقائياً عند اختيار سورة من القائمة (وضع المعاينة: يظهر المربع ثم يختفي)
  const [showBoxes, setShowBoxes] = useState(true);

  // 🖊️ التظليل الذكي: الرسم مفعّل دائماً — اسحب على أي مكان فارغ لتظليل الآية التالية،
  // واسحب فوق مربع موجود لتحريكه. لا حاجة لأي «وضع رسم».
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [drawCurrent, setDrawCurrent] = useState<{ x: number; y: number } | null>(null);

  const [surahSearchQuery, setSurahSearchQuery] = useState("");

  // 📋 نافذة تعريف السورة: رقم + اسم + عدد آيات + صفحة (يحفظ في السجل المركزي بالسيرفر)
  const [defineOpen, setDefineOpen] = useState(false);
  const [defSurahNum, setDefSurahNum] = useState<string>("");
  const [defName, setDefName] = useState<string>("");
  const [defAyahCount, setDefAyahCount] = useState<string>("");
  const [defPage, setDefPage] = useState<string>("");
  // صفحة نهاية السورة (اختياري) — للسور الممتدة على صفحتين
  const [defPageEnd, setDefPageEnd] = useState<string>("");
  // الصفحات التي لها صورة فعلياً في مجلد "صفحة قران" — null = لم تُحدَّد بعد
  const [availablePages, setAvailablePages] = useState<Set<string> | null>(null);
  // خيارات مرنة داخل نافذة التعريف (مخفيّة افتراضياً لتبقى النافذة سهلة)
  const [showPageSelect, setShowPageSelect] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  // فشل تحميل صورة الصفحة الحالية (تظهر بدلها رسالة واضحة)
  const [imgFailed, setImgFailed] = useState(false);

  // وميض/مربع مؤقت يظهر فوق السورة عند اختيارها أو اختبارها ثم يذهب تلقائياً
  const [tempSurahHighlight, setTempSurahHighlight] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    text: string;
    id: number;
  } | null>(null);

  // الآية المختارة لتظليل فردي (تظليل أقوى عند الضغط على المربع)
  const [singleAyahHighlight, setSingleAyahHighlight] = useState<{ surah: number; ayah: number } | null>(null);

  // مقياس العرض والتكبير (نسبة إلى 1260x1929)
  const [scale, setScale] = useState<number>(() => {
    if (typeof window === "undefined") return 0.55;
    return clamp((window.innerWidth - 60) / PAGE_IMAGE_SIZE.width, 0.35, 0.75);
  });

  // 📖 دليل التظليل (الخطوات + حل السورة الممتدة على صفحتين)
  const [showGuide, setShowGuide] = useState(false);
  // صفحات السورة الحالية (قد تكون أكثر من صفحة إذا كانت السورة طويلة)
  const [surahPages, setSurahPages] = useState<string[]>([]);
  // يُزاد بعد كل حفظ/ربط لإعادة حساب صفحات السورة
  const [pagesVersion, setPagesVersion] = useState(0);

  // مراجع السحب وتغيير الحجم
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const isResizingRef = useRef<string | null>(null);
  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, boxX: 0, boxY: 0, boxW: 0, boxH: 0 });

  // حفظ اللون المختار محلياً + على السيرفر (المستخدم هو من يحدد اللون)
  const handleColorChange = (newColor: string) => {
    setCustomColor(newColor);
    try {
      localStorage.setItem("mushaf:shading:customColor", newColor);
    } catch {}
    saveShadingCustomColorToServer(newColor);
    // حفظ في إعدادات التظليل أيضاً حتى يقرأه القارئ مباشرة
    applyAndSaveShading({ teacherColor: newColor });
  };

  // مزامنة لون التظليل الذي حدده المستخدم من السيرفر عند فتح الصفحة
  useEffect(() => {
    (async () => {
      const color = await syncShadingCustomColorFromServer();
      if (color && typeof color === "string") {
        setCustomColor(color);
        try { localStorage.setItem("mushaf:shading:customColor", color); } catch {}
      }
    })();
  }, []);

  // تطبيق اللون على المربع المحدد
  const applyColorToSelectedBox = (colorToApply: string) => {
    handleColorChange(colorToApply);
    if (boxes[selectedIndex]) {
      setBoxes((prev) =>
        prev.map((b, i) => (i === selectedIndex ? { ...b, color: colorToApply } : b))
      );
      markUnsaved();
    }
  };

  // مرجع للصفحة المعروضة حالياً والمستخدم داخل المزامنة الخلفية
  const activePageRef = useRef<string>("/pages/0.jpg");
  useEffect(() => { activePageRef.current = activePageSrc; }, [activePageSrc]);
  // هل هناك تعديلات غير محفوظة؟ (حتى لا تستبدلها مزامنة السيرفر أثناء العمل)
  const dirtyRef = useRef(false);
  useEffect(() => { dirtyRef.current = !serverSavedStatus; }, [serverSavedStatus]);

  // 💾 لا يوجد حفظ تلقائي للتظليل: التعديلات تبقى غير محفوظة (شارة «توجد تعديلات غير محفوظة»)
  //    حتى يضغط المستخدم زر «حفظ التظليل بالسيرفر» بنفسه.

  // 🔒 الحفاظ على المربع المحدد عند أي تحديث خلفي للمربعات:
  //    إن فَقَد التحديد هدفه (تغيّر ترتيب/محتوى المربعات) نُعيد إيجاده بالمطابقة،
  //    ولا نعود أبداً إلى المربع الأول (الآية ١) من تلقاء أنفسنا.
  const selectedSigRef = useRef("");
  useEffect(() => {
    const sig = (b?: AyahBox) =>
      b ? `${b.surah}-${b.ayah}-${Math.round(b.x)}-${Math.round(b.y)}` : "";
    const cur = boxes[selectedIndex];
    if (cur) {
      selectedSigRef.current = sig(cur);
      return;
    }
    if (boxes.length === 0) return;
    const want = selectedSigRef.current;
    const match = want ? boxes.findIndex((b) => sig(b) === want) : -1;
    const next = match >= 0 ? match : Math.min(selectedIndex, boxes.length - 1);
    if (next !== selectedIndex) setSelectedIndex(Math.max(0, next));
  }, [boxes, selectedIndex]);

  // 1. الرسم الأول بالمصادر المحلية ثم مزامنة السيرفر في الخلفية (أسرع فتح للصفحة)
  useEffect(() => {
    let alive = true;

    // (أ) الصفحات المحلية + التظليل المحفوظ محلياً — بدون انتظار أي طلب شبكة
    const localPages = Array.from(new Set(
      [...getAllPageSources(), ...getCustomPages().map((p) => p.src)]
        .map((src) => normalizePageSrc(src))
        .filter(Boolean) as string[]
    )).sort(comparePageSrc);
    setAllPages(localPages);
    computeSurahBoxCounts();

    // (ب) مزامنة السيرفر ومجلد الصور في الخلفية ثم تحديث القائمة والمربعات
    (async () => {
      try {
        const map: Record<string, string> = {};
        getAllPageSources().forEach((src) => { map[src] = src; });

        let folderPages: string[] = [];
        try {
          const res = await fetch("/api/quran-pages");
          if (res.ok) folderPages = await res.json();
        } catch {}

        // مزامنة التظليلات وتعريفات السور من السيرفر
        // محرر التظليل: نجلب دائماً أحدث نسخة (force) لأن هذا مكان التعديل
        await syncCoordinatesFromServer({ force: true }).catch(() => {});
        await syncSurahRegistryFromServer().catch(() => {});
        if (!alive) return;

        folderPages.forEach((src) => { map[src] = src; });
        setServerImagesMap((prev) => ({ ...prev, ...map }));

        const combined = Array.from(new Set([
          ...getAllPageSources(),
          ...getCustomPages().map((p) => p.src),
          ...folderPages,
        ].map((src) => normalizePageSrc(src)).filter(Boolean) as string[])).sort(comparePageSrc);
        setAllPages(combined);
        // كشف الصفحات التي لها صورة حقيقية (يمنع اختيار صفحات بلا صورة مثل 584/604)
        if (folderPages.length > 0) {
          setAvailablePages(new Set(folderPages.map((s) => normalizePageSrc(s)).filter(Boolean) as string[]));
        }

        // تحديث مربعات الصفحة المعروضة بعد وصول بيانات السيرفر (إلا إذا كان المستخدم يعدّل)
        if (!dirtyRef.current) {
          const refreshed = getSavedPageBoxes(activePageRef.current);
          setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(refreshed) ? prev : refreshed));
        }
        computeSurahBoxCounts();
        setPagesVersion((v) => v + 1);
        setRegistrySyncDone(true);
      } catch (err) {
        console.error("Error fetching images & syncing server:", err);
      }
    })();

    return () => { alive = false; };
  }, []);

  // 2. السورة الحالية
  const currentSurah = useMemo(() => {
    return getSurahByNumber(selectedSurahNum) || surahsList[0];
  }, [selectedSurahNum, surahsList]);

  // إطلاق وميض مربع مؤقت فوق السورة ثم يختفي تلقائياً ("تظهر مربع على فوق سورة ثم يذهب")
  const triggerSurahFlash = useCallback((surahNum: number, pageSrcTarget?: string) => {
    const s = getSurahByNumber(surahNum);
    if (!s) return;

    // استخراج موضع الآية الأولى من هذه السورة في الصفحة إن وجدت
    const pageBoxes = getPageAyahBoxes(pageSrcTarget || activePageSrc);
    const firstBox = pageBoxes.find((b) => b.surah === surahNum) || pageBoxes[0];

    const targetCoords = firstBox
      ? {
          x: firstBox.x,
          y: firstBox.y,
          width: firstBox.width,
          height: firstBox.height,
        }
      : {
          x: 180,
          y: 400,
          width: 900,
          height: 180,
        };

    setTempSurahHighlight({
      ...targetCoords,
      text: `سورة ${s.name}`,
      id: Date.now(),
    });

    // يذهب المربع تلقائياً بعد ثانيتين
    setTimeout(() => {
      setTempSurahHighlight((prev) => (prev?.text === `سورة ${s.name}` ? null : prev));
    }, 2000);
  }, [activePageSrc]);

  // 🖼️ هل تتوفر صورة لهذه الصفحة فعلياً؟ (الصفحات المخصصة والخارجية دائماً متاحة)
  const isPageAvailable = useCallback((src: string) => {
    if (!src) return false;
    if (src.startsWith("http") || src.startsWith("data:") || src.startsWith("custom:")) return true;
    if (!availablePages) return true; // لم تُحدَّد بعد → لا نمنع
    return availablePages.has(src);
  }, [availablePages]);

  // أقرب صفحة متاحة (للسور التي تقع على صفحات بلا صورة، مثل 584 و604)
  const nearestAvailablePage = useCallback((src: string): string => {
    if (!src) return "/pages/0.jpg";
    if (isPageAvailable(src)) return src;
    const target = pageNumber(src);
    const pool = availablePages && availablePages.size > 0
      ? Array.from(availablePages).sort(comparePageSrc)
      : allPages;
    let best = "";
    let bestDiff = Infinity;
    for (const p of pool) {
      const diff = Math.abs(pageNumber(p) - target);
      if (diff < bestDiff) { bestDiff = diff; best = p; }
    }
    return best || "/pages/0.jpg";
  }, [availablePages, allPages, isPageAvailable]);

  // اختيار السورة من القائمة الجانبية: يتبعها إلى صفحتها إن عُرفت (بدون مفاجآت)
  const handleTargetSurahChange = (num: number) => {
    setSelectedSurahNum(num);
    const known = getSurahByNumber(num);
    const registryPage = getSurahRegistryEntry(num)?.pageSrc;
    const mapped = registryPage || SURAH_TO_DEFAULT_PAGE[num] || (known && surahPageMap[known.name]?.[0]);
    if (!mapped || mapped === activePageSrc) return;
    // إن كانت السورة موجودة أصلاً على الصفحة المعروضة نبقى هناك
    if (getSavedPageBoxes(activePageSrc).some((b) => b.surah === num)) return;
    const safe = isPageAvailable(mapped) ? mapped : nearestAvailablePage(mapped);
    if (safe !== mapped) {
      toast({
        title: "صورة هذه الصفحة غير متوفرة",
        description: `${pageLabel(mapped)} ليست في مجلد الصفحات — عُرضت ${pageLabel(safe)} بدلاً منها.`,
        variant: "destructive"
      });
    }
    loadPage(safe, num);
    triggerSurahFlash(num, safe);
  };

  // اختيار سورة: يحدد الصفحة، ويظهر مربع التظليل فوق السورة ثم يذهب
  // preview=true (الاختيار من قائمة السور أو الاختبار): تُخفى المربعات الدائمة ليظهر مربع مضيء فوق السورة فقط ثم يختفي
  const selectSurah = (num: number, preview = false) => {
    setSelectedSurahNum(num);
    const surah = getSurahByNumber(num);
    // إن كانت السورة معرّفة في السجل المركزي نبدأ من صفحتها المسجلة (أول صفحة لها)
    const registryPage = getSurahRegistryEntry(num)?.pageSrc;
    // نتجاهل صفحة قديمة في السجل إن كانت لا تحتوي السورة فعلاً (كانت تُفتح صفحة خاطئة)
    const validRegistryPage = registryPage && isSurahOnPage(registryPage, num) ? registryPage : null;
    const mappedPage =
      validRegistryPage ||
      SURAH_TO_DEFAULT_PAGE[num] ||
      (surah && surahPageMap[surah.name]?.[0]) ||
      activePageSrc ||
      "/pages/0.jpg";

    // إن لم تتوفر صورة صفحتك، نعرض أقرب صفحة متاحة بدل صفحة فارغة (584/604 على سبيل المثال)
    const safePage = isPageAvailable(mappedPage) ? mappedPage : nearestAvailablePage(mappedPage);
    if (safePage !== mappedPage) {
      toast({
        title: "صورة هذه الصفحة غير متوفرة",
        description: `${pageLabel(mappedPage)} ليست في مجلد الصفحات — عُرضت ${pageLabel(safePage)} بدلاً منها.`,
        variant: "destructive"
      });
    }

    loadPage(safePage, num);
    if (preview) setShowBoxes(false);
    triggerSurahFlash(num, safePage);
  };
  // 📋 فتح نافذة تعريف السورة — خطوة واحدة: اختر السورة فقط
  const openDefineSurah = (suggestedNum?: number) => {
    const num = suggestedNum || selectedSurahNum;
    const known = getSurahByNumber(num);
    const registryEntry = getSurahRegistryEntry(num);

    // تعبئة تلقائية من بيانات القرآن + السجل المركزي
    setDefSurahNum(String(num));
    setDefName(registryEntry?.name || known?.name || "");
    setDefAyahCount(String(registryEntry?.ayahCount || known?.ayahCount || ""));
    const suggestion = registryEntry?.pageSrc || activePageSrc || SURAH_TO_DEFAULT_PAGE[num] || "";
    setDefPage(suggestion && isPageAvailable(suggestion) ? suggestion : nearestAvailablePage(suggestion));
    // إن كانت السورة ممتدة على أكثر من صفحة نعبئ صفحة النهاية من السجل
    setDefPageEnd((registryEntry?.pages && registryEntry.pages.length > 1)
      ? registryEntry.pages[registryEntry.pages.length - 1]
      : "");
    setShowPageSelect(false);
    setShowAdvanced(false);
    setDefineOpen(true);
  };

  // اختيار السورة من قائمة النافذة: يملأ الاسم وعدد الآيات والصفحة تلقائياً
  const handleDefineSurahChange = (value: string) => {
    setDefSurahNum(value);
    const n = parseInt(value, 10);
    if (!n || n < 1 || n > 114) return;
    const known = getSurahByNumber(n);
    if (known) {
      setDefName(known.name);
      if (known.ayahCount) setDefAyahCount(String(known.ayahCount));
    }
    const registryEntry = getSurahRegistryEntry(n);
    const suggestion =
      registryEntry?.pageSrc ||
      SURAH_TO_DEFAULT_PAGE[n] ||
      (known && surahPageMap[known.name]?.[0]) ||
      activePageSrc ||
      "";
    setDefPage(suggestion && isPageAvailable(suggestion) ? suggestion : nearestAvailablePage(suggestion));
    setDefPageEnd((registryEntry?.pages && registryEntry.pages.length > 1)
      ? registryEntry.pages[registryEntry.pages.length - 1]
      : "");
    setShowPageSelect(false);
  };

  // 💾 حفظ تعريف السورة في السجل المركزي (السيرفر) + إنشاء مربع السورة فوق الصفحة
  const handleDefineSave = async () => {
    const num = parseInt(defSurahNum, 10);
    const count = parseInt(defAyahCount, 10) || 0;
    if (!num || num < 1 || num > 114) {
      toast({ title: "رقم السورة غير صحيح", description: "أدخل رقماً من 1 إلى 114.", variant: "destructive" });
      return;
    }
    const name = defName.trim() || getSurahByNumber(num)?.name || `سورة ${num}`;
    // صفحة السورة: المحددة يدوياً، وإلا الصفحة المعروضة حالياً حتى لا يُحفظ المربع تحت مفتاح فارغ
    const suggestedPage = defPage || SURAH_TO_DEFAULT_PAGE[num] || activePageSrc || "/pages/0.jpg";
    // الصفحة النهائية يجب أن يكون لها صورة (إن لم تتوفر ننتقل لأقرب صفحة متاحة)
    const pageToUse = isPageAvailable(suggestedPage) ? suggestedPage : nearestAvailablePage(suggestedPage);
    if (pageToUse !== defPage) setDefPage(pageToUse);

    // 📚 صفحات السورة: إن حدد المستخدم «صفحة النهاية» فهي سورة ممتدة على أكثر من صفحة
    const pageEndToUse = defPageEnd && defPageEnd !== pageToUse ? defPageEnd : "";
    let pagesToUse: string[] = [pageToUse];
    if (pageEndToUse) {
      const lo = Math.min(pageNumber(pageToUse), pageNumber(pageEndToUse));
      const hi = Math.max(pageNumber(pageToUse), pageNumber(pageEndToUse));
      const between = allPages
        .filter((src) => {
          const n = pageNumber(src);
          return !src.startsWith("custom:") && n > lo && n < hi && isPageAvailable(src);
        })
        .sort(comparePageSrc);
      pagesToUse = [pageToUse, ...between, pageEndToUse];
    }

    // 1) حفظ التعريف في السجل المركزي (محلي + Supabase) ليسهل الربط مستقبلاً
    await upsertSurahRegistryEntry({
      surah: num,
      name,
      ayahCount: count,
      pageSrc: pageToUse,
      pages: pagesToUse,
      color: customColor,
      notes: pagesToUse.length > 1
        ? `سورة ممتدة على ${pagesToUse.length} صفحات — ${pagesToUse.map(pageLabel).join(" · ")}`
        : "معرّفة من صفحة تظليل السور - مزامنة سيرفر وحاسوب",
      updatedAt: Date.now(),
    });

    // 2) مزامنة مع السيرفر (Supabase)
    try {
      await syncSurahRegistryFromServer();
    } catch (err) {
      console.error("فشل المزامنة مع السيرفر:", err);
    }

    // 3) حفظ محلياً في IndexedDB/work بدون إنترنت
    try {
      const localKey = `shading_${num}`;
      const localData = {
        surah: num,
        name,
        ayahCount: count,
        pageSrc: pageToUse,
        color: customColor,
        updatedAt: Date.now(),
        synced: true,
      };
      localStorage.setItem(localKey, JSON.stringify(localData));
    } catch (err) {
      console.error("فشل الحفظ محلياً:", err);
    }

    // 2) التأكد من وجود مربع السورة على الصفحة (مربع واحد يمثل السورة كلها)
    if (pageToUse !== activePageSrc) loadPage(pageToUse, num);
    else setSelectedSurahNum(num);

    const pageBoxes = getPageAyahBoxes(pageToUse);
    const existingIdx = pageBoxes.findIndex((b) => b.surah === num);
    if (existingIdx < 0) {
      const first = pageBoxes[0];
      const newBox: AyahBox = {
        surah: num,
        ayah: 1,
        x: first ? first.x : 180,
        y: first ? first.y : 400,
        width: first ? first.width : 900,
        height: first ? first.height : 140,
        color: customColor,
        label: `سورة ${name} (${count || "?"} آيات)`
      };
      const updated = [...pageBoxes, newBox];
      await savePageAyahBoxes(pageToUse, updated); // حفظ فوري في السيرفر
      setBoxes(updated);
      setSelectedIndex(updated.length - 1);
    } else {
      setBoxes(pageBoxes);
      setSelectedIndex(existingIdx);
    }

    // 3) إذا كانت السورة ممتدة على أكثر من صفحة: نفتح مربعاً على الصفحة الأخيرة لبدء التظليل هناك
    let extraPageBoxes = false;
    if (pagesToUse.length > 1) {
      const lastPage = pagesToUse[pagesToUse.length - 1];
      const lastBoxes = getPageAyahBoxes(lastPage);
      if (!lastBoxes.some((b) => b.surah === num)) {
        const refBox = getPageAyahBoxes(pageToUse).find((b) => b.surah === num);
        const contBox: AyahBox = {
          surah: num,
          ayah: nextAyahForSurah(num),
          x: refBox?.x ?? 180,
          y: 140,
          width: refBox?.width ?? 900,
          height: refBox?.height ?? 140,
          color: customColor,
          label: `سورة ${name} — تكملة`,
        };
        await savePageAyahBoxes(lastPage, [...lastBoxes, contBox]);
        extraPageBoxes = true;
      }
    }

    setDefineOpen(false);
    setShowBoxes(true);
    computeSurahBoxCounts();
    setSurahPages(pagesToUse);
    setPagesVersion((v) => v + 1);

    // 4) وميض المربع فوق السورة ثم يذهب
    triggerSurahFlash(num, pageToUse);

    toast({
      title: `عُرّفت سورة ${name}`,
      description: pagesToUse.length > 1
        ? `حُفظت على ${pagesToUse.length} صفحات (${pagesToUse.map(pageLabel).join(" · ")})${extraPageBoxes ? " — أضفت مربع تكملة على الصفحة الأخيرة" : ""}.`
        : `حُفظ التعريف في السجل المركزي بالسيرفر (${count || "?"} آيات · ${pageToUse.replace("/pages/", "")}) ومربع السورة ظهر فوق الصفحة ثم يذهب.`
    });
  };

  // 🌟 نظام إنشاء مربع: ينشئ مربع تظليل جديداً للسورة، يظهر مضيئاً فوق الصفحة ثم يذهب

  // 🌟 نظام إنشاء مربع: ينشئ مربع تظليل جديداً للسورة، يظهر مضيئاً فوق الصفحة ثم يذهب
  // 🕌 إنشاء مربع البسملة: برقم 0 (خارج عدّ الآيات) حتى لا ينزاح ترقيم الآيات
  // مثلاً: الفاتحة 7 آيات → 7 مربعات آيات + 1 مربع بسملة — الترقيم يظل صحيحاً 1-7
  const createBismillahBox = () => {
    pushHistory(boxes);
    const surahBoxes = boxes.filter((b) => b.surah === selectedSurahNum);
    const existingBismillah = surahBoxes.find((b) => b.ayah === 0);
    if (existingBismillah) {
      // موجود: نحدده ونُظهره بوميض حتى يسهل سحبه وتصحيح موضعه بدل أن يبدو أن الزر لا يعمل
      const idx = boxes.indexOf(existingBismillah);
      setSelectedIndex(idx);
      setSingleAyahHighlight(null);
      setShowBoxes(true);
      setTempSurahHighlight({
        x: existingBismillah.x,
        y: existingBismillah.y,
        width: existingBismillah.width,
        height: existingBismillah.height,
        text: "بسملة",
        id: Date.now(),
      });
      setTimeout(() => {
        setTempSurahHighlight((prev) => (prev?.text === "بسملة" ? null : prev));
      }, 2000);
      toast({
        title: "مربع البسملة موجود بالفعل",
        description: "تم تحديده وإظهاره فوق الصفحة — اسحبه لتصحيح موضعه أو غيّر حجمه بالمقابض.",
        variant: "destructive"
      });
      return;
    }

    // الموضع: فوق أول آية (البسملة تأتي قبل الآية الأولى)
    const firstAyahBox = surahBoxes.filter((b) => b.ayah > 0).sort((a, b) => a.y - b.y)[0];
    const newBox: AyahBox = {
      surah: selectedSurahNum,
      ayah: 0, // الرقم 0 = مربع البسملة (خارج عدّ الآيات)
      x: firstAyahBox ? firstAyahBox.x : 180,
      y: firstAyahBox ? clamp(firstAyahBox.y - firstAyahBox.height - 10, 30, PAGE_IMAGE_SIZE.height - 100) : 250,
      width: firstAyahBox?.width || 900,
      height: firstAyahBox?.height || 90,
      color: customColor,
      label: "بسملة"
    };
    const updated = [...boxes, newBox];
    setBoxes(updated);
    setSelectedIndex(updated.length - 1);
    markUnsaved();
    setShowBoxes(true);

    // وميض المربع فوق الصفحة ثم يذهب
    const flashText = "بسملة";
    setTempSurahHighlight({
      x: newBox.x,
      y: newBox.y,
      width: newBox.width,
      height: newBox.height,
      text: flashText,
      id: Date.now(),
    });
    setTimeout(() => {
      setTempSurahHighlight((prev) => (prev?.text === flashText ? null : prev));
    }, 2000);

    // إظهار مقابض التحجيم فوراً حتى يمكن تعديل المربع الجديد بسهولة
    setSingleAyahHighlight(null);

    toast({
      title: "أُنشئ مربع البسملة",
      description: "البسملة خارج عدّ الآيات (رقم 0) — اسحبه لموضعه فوق البسملة ثم اضغط «حفظ التظليل بالسيرفر»."
    });
  };

  // ملاحظة: مربع البسملة له الرقم 0 (خارج عدّ الآيات) حتى لا ينزاح ترقيم الآيات
  const createSurahBox = () => {
    pushHistory(boxes);
    const surahBoxes = boxes.filter((b) => b.surah === selectedSurahNum);
    // تجاهل مربع البسملة (ayah === 0) عند حساب رقم الآية التالية
    const ayahBoxes = surahBoxes.filter((b) => b.ayah > 0);
    const nextAyah = (ayahBoxes.length > 0 ? Math.max(...ayahBoxes.map((b) => b.ayah)) : 0) + 1;

    // الموضع: أسفل آخر مربع للسورة، أو موضع افتراضي فوق الصفحة إن لم يوجد
    const nonBismillahBoxes = surahBoxes.filter((b) => b.ayah > 0);
    const lastBox = nonBismillahBoxes.length > 0 ? nonBismillahBoxes[nonBismillahBoxes.length - 1] : null;
    const newX = lastBox ? lastBox.x : 180;
    const newY = lastBox
      ? clamp(lastBox.y + lastBox.height + 15, 50, PAGE_IMAGE_SIZE.height - 150)
      : 400;

    const newBox: AyahBox = {
      surah: selectedSurahNum,
      ayah: nextAyah,
      x: Math.round(newX),
      y: Math.round(newY),
      width: lastBox?.width || 900,
      height: lastBox?.height || 140,
      color: customColor,
      label: `سورة ${currentSurah.name} — آية ${nextAyah}`
    };

    const updated = [...boxes, newBox];
    setBoxes(updated);
    setSelectedIndex(updated.length - 1);
    markUnsaved();
    setShowBoxes(true);

    // يظهر المربع الجديد فوق الصفحة ثم يذهب تلقائياً
    const flashText = `مربع جديد — سورة ${currentSurah.name} آية ${nextAyah}`;
    setTempSurahHighlight({
      x: newBox.x,
      y: newBox.y,
      width: newBox.width,
      height: newBox.height,
      text: flashText,
      id: Date.now(),
    });
    setTimeout(() => {
      setTempSurahHighlight((prev) => (prev?.text === flashText ? null : prev));
    }, 2000);

    toast({
      title: `أُنشئ مربع تظليل للسورة ${currentSurah.name}`,
      description: `مربع الآية ${nextAyah} ظهر فوق الصفحة الآن — اسحبه/حجّمه ثم اضغط «حفظ في السيرفر».`
    });
  };

  // حساب عدد مربعات التظليل المحفوظة لكل سورة من كل الصفحات (المحفوظة في السيرفر)
  // ملاحظة: مربع البسملة (ayah === 0) لا يُحسب ضمن الآيات — يُعرض بشارة 🕌 منفصلة
  const computeSurahBoxCounts = useCallback(() => {
    try {
      const counts: Record<number, number> = {};
      const bismillah: Record<number, boolean> = {};
      [...getAllPageSources(), ...getCustomPages().map((p) => p.src)].forEach((src) => {
        getSavedPageBoxes(src).forEach((b) => {
          if (!b.surah) return;
          if (b.ayah === 0) {
            bismillah[b.surah] = true; // مربع البسملة — خارج عدّ الآيات
          } else {
            counts[b.surah] = (counts[b.surah] || 0) + 1;
          }
        });
      });
      setSurahBoxCounts(counts);
      setSurahBismillahFlags(bismillah);
    } catch { /* ignore */ }
  }, []);

  // 📚 كل صفحات السورة: من السجل المركزي + الصفحات التي تحتوي مربعات لها فعلاً
  const collectSurahPages = useCallback((num: number): string[] => {
    try {
      // نبدأ من جدول الأقسام الحقيقي (سريع ودقيق) ثم نضيف أي صفحة محفوظة فعلاً لهذه السورة.
      const found = new Set<string>(getSurahPageList(num));
      const entry = getSurahRegistryEntry(num);
      if (entry?.pageSrc && isSurahOnPage(entry.pageSrc, num)) found.add(entry.pageSrc);
      (entry?.pages || []).forEach((p) => { if (p && isSurahOnPage(p, num)) found.add(p); });
      const saved = getSavedAyahCoordinates();
      Object.entries(saved).forEach(([src, list]) => {
        if (list.some((b) => b.surah === num)) found.add(src);
      });
      getCustomPages().forEach((p) => {
        const list = saved[p.src];
        if (list?.some((b) => b.surah === num)) found.add(p.src);
      });
      return Array.from(found)
        .map((src) => normalizePageSrc(src))
        .filter(Boolean)
        .sort(comparePageSrc) as string[];
    } catch {
      return [];
    }
  }, []);

  // 🔢 رقم الآية التالية محلياً (يشمل المربعات غير المحفوظة على الشاشة)
  // ويبدأ من أول آية موجودة فعلاً على هذه الصفحة (مثلاً صفحة 582 تبدأ من 78:31).
  const nextAyahForSelection = useCallback((): number => {
    const section = getPageSections(activePageSrc).find((s) => s.surah === selectedSurahNum);
    if (section) {
      // أرقام الآيات المظللة فعلاً لهذه السورة على **هذه الصفحة**
      const surahBoxes = boxes.filter((b) => b.surah === selectedSurahNum && b.ayah > 0);
      const used = new Set(surahBoxes.map((b) => b.ayah));

      // إذا كان هناك مربع محدّد: أكمل بعده مباشرة (ونتجاوز أي رقم مستخدم بالفعل)
      // بدل القفز إلى أول فجوة (كان هذا سبب رجوع الترقيم إلى الآية ١).
      const selected = boxes[selectedIndex];
      const anchor = selected && selected.surah === selectedSurahNum && selected.ayah > 0
        ? selected.ayah
        : 0;
      if (anchor > 0) {
        let a = anchor + 1;
        while (used.has(a) && a <= section.endAyah) a++;
        return a;
      }

      // بلا تحديد: أكمل بعد آخر آية مظللة على الصفحة
      if (surahBoxes.length > 0) {
        const maxOnPage = Math.max(...surahBoxes.map((b) => b.ayah));
        return Math.max(section.startAyah, maxOnPage + 1);
      }

      // صفحة نظيفة: ابدأ من أول آية للسورة على هذه الصفحة
      return section.startAyah;
    }

    // صفحة غير معروفة: أكمل بعد أكبر آية محفوظة لهذه السورة
    let max = 0;
    boxes.forEach((b) => {
      if (b.surah === selectedSurahNum && b.ayah > max) max = b.ayah;
    });
    const saved = getSavedAyahCoordinates();
    collectSurahPages(selectedSurahNum).forEach((src) => {
      if (src !== activePageSrc) (saved[src] || []).forEach((b) => {
        if (b.surah === selectedSurahNum && b.ayah > max) max = b.ayah;
      });
    });
    return max + 1;
  }, [activePageSrc, selectedSurahNum, boxes, selectedIndex, collectSurahPages]);

  // 🔢 رقم الآية التالية للسورة عبر كل صفحاتها — لا يعود الترقيم إلى 1 في الصفحة الثانية
  const nextAyahForSurah = useCallback((num: number): number => {
    let max = 0;
    collectSurahPages(num).forEach((src) => {
      getSavedPageBoxes(src).forEach((b) => {
        if (b.surah === num && b.ayah > max) max = b.ayah;
      });
    });
    return max + 1;
  }, [collectSurahPages]);

  // تحديث صفحات السورة المعروضة (صفحة واحدة أو أكثر)
  useEffect(() => {
    setSurahPages(collectSurahPages(selectedSurahNum));
  }, [selectedSurahNum, activePageSrc, pagesVersion, collectSurahPages]);

  // 🔗 ربط الصفحة المعروضة بالسورة الحالية (للسورة الممتدة على أكثر من صفحة)
  const linkCurrentPageToSurah = async () => {
    const num = selectedSurahNum;
    if (!num) return;
    const existing = getSurahRegistryEntry(num);
    const base: SurahRegistryEntry = existing || {
      surah: num,
      name: currentSurah?.name || `سورة ${num}`,
      ayahCount: currentSurah?.ayahCount || 0,
      pageSrc: activePageSrc,
      color: customColor,
      updatedAt: Date.now(),
    };
    const merged = Array.from(new Set([base.pageSrc, ...(base.pages || []), activePageSrc]))
      .map((src) => normalizePageSrc(src))
      .filter(Boolean)
      .sort(comparePageSrc) as string[];

    await upsertSurahRegistryEntry({
      ...base,
      pageSrc: merged[0] || activePageSrc,
      pages: merged,
      updatedAt: Date.now(),
    });
    setSurahPages(merged);
    setPagesVersion((v) => v + 1);
    toast({
      title: `رُبطت الصفحة بسورة ${base.name}`,
      description: `صفحات السورة الآن: ${merged.map(pageLabel).join(" · ")} — ترقيم الآيات مستمر بينها.`
    });
  };

  // 3. تحميل الصفحة ومربعات التظليل الخاصة بها
  const loadPage = (src: string, surahForFilter?: number) => {
    setActivePageSrc(src);
    setImgFailed(false);
    // في المحرر نعرض المربعات المحفوظة فقط — المربعات التقديرية لا تُحسب تظليلاً موجوداً،
    // فيبدأ المستخدم من صفحة نظيفة ويستطيع تظليل الآية الأولى مباشرة.
    const pageBoxes = getSavedPageBoxes(src);

    // الهدف: السورة المطلوبة صراحةً، وإلا السورة الحالية إن كانت على الصفحة،
    // وإلا أول سورة حقيقية على الصفحة حسب جدول الأقسام (وليس حسب أول مربع قد يكون قديماً/خاطئاً).
    const pageSections = getPageSections(src);
    let targetSurah = surahForFilter;
    if (!targetSurah) {
      if (pageSections.some((s) => s.surah === selectedSurahNum)) targetSurah = selectedSurahNum;
      else if (pageSections.length > 0) targetSurah = pageSections[0].surah;
      else if (pageBoxes.some((b) => b.surah === selectedSurahNum)) targetSurah = selectedSurahNum;
      else if (pageBoxes.length > 0 && pageBoxes[0].surah) targetSurah = pageBoxes[0].surah;
    }
    if (!targetSurah) {
      if (isFatihaSrc(src)) targetSurah = 1;
      else targetSurah = selectedSurahNum;
    }

    if (targetSurah && targetSurah !== selectedSurahNum) {
      setSelectedSurahNum(targetSurah);
    }

    if (pageBoxes.length > 0) {
      setBoxes(pageBoxes);
      // اختر المربع الذي يطابق السورة إن وجد
      const matchIdx = pageBoxes.findIndex((b) => b.surah === targetSurah);
      setSelectedIndex(matchIdx >= 0 ? matchIdx : 0);
    } else {
      setBoxes([]);
      setSelectedIndex(0);
    }
    setHistory([]);
  };

  // تحميل الصفحة الافتراضية عند البدء
  useEffect(() => {
    selectSurah(selectedSurahNum);
  }, []);

  // عنوان الصفحة ورابط الصورة
  const activeImageRaw = serverImagesMap[activePageSrc] || activePageSrc;
  const activeImageFinal = activeImageRaw.startsWith("http") || activeImageRaw.startsWith("data:")
    ? activeImageRaw
    : activeImageRaw;

  // المربع المحدد حالياً
  const selectedBox = boxes[selectedIndex] || boxes[0];

  const pushHistory = (current: AyahBox[]) => {
    setHistory((prev) => [...prev.slice(-15), current]);
  };

  const undo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setBoxes(prev);
    setSelectedIndex((i) => Math.min(i, Math.max(0, prev.length - 1)));
  };

  // ⌨️ تحريك دقيق للمربع المحدد بالأسهم (1 بكسل، ومع Shift 10 بكسل) — لتصحيح التظليل بسرعة
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      if (e.key === "Escape") { setSingleAyahHighlight(null); return; }
      const arrows = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
      if (!arrows.includes(e.key) || boxes.length === 0) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      setBoxes((list) => list.map((b, i) => i === selectedIndex
        ? {
            ...b,
            x: Math.round(clamp(b.x + dx, 0, PAGE_IMAGE_SIZE.width - b.width)),
            y: Math.round(clamp(b.y + dy, 0, PAGE_IMAGE_SIZE.height - b.height)),
          }
        : b));
      markUnsaved();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIndex, boxes.length, markUnsaved]);

  // إضافة مربع تظليل لآية جديدة بشكل سريع
  const addNewBox = () => {
    pushHistory(boxes);
    // تجاهل مربع البسملة (ayah === 0) عند حساب رقم الآية التالية
    // الترقيم مستمر عبر صفحات السورة، ويشمل المربعات غير المحفوظة على الشاشة
    const nextAyah = nextAyahForSelection();
    const nextY = selectedBox
      ? clamp(selectedBox.y + selectedBox.height + 15, 50, PAGE_IMAGE_SIZE.height - 150)
      : 800;

    const newBox: AyahBox = {
      surah: selectedSurahNum,
      ayah: nextAyah,
      x: selectedBox?.x || 180,
      y: nextY,
      width: selectedBox?.width || 900,
      height: selectedBox?.height || 140,
      color: customColor,
      label: `الآية ${nextAyah}`
    };

    const nextList = [...boxes, newBox];
    setBoxes(nextList);
    setSelectedIndex(nextList.length - 1);
    markUnsaved();
    setShowBoxes(true);
    toast({ title: `تم إضافة مربع تظليل للآية ${nextAyah}` });
  };

  // ⚡ تظليل السورة كاملة بضغطة واحدة: يضيف مربعاً لكل آية ناقصة في الصفحة الحالية
  // (مواضع تقديرية جاهزة للسحب والتعديل، ثم اضغط «حفظ التظليل بالسيرفر»)
  const shadeWholeSurah = () => {
    const sections = getPageSections(activePageSrc).filter((s) => s.surah === selectedSurahNum);
    if (sections.length === 0) {
      const target = SURAH_TO_DEFAULT_PAGE[selectedSurahNum];
      toast({
        title: "هذه السورة ليست على الصفحة المعروضة",
        description: target
          ? `افتح ${pageLabel(target)} أولاً من قائمة الصفحات، ثم أعد المحاولة.`
          : "اختر الصفحة التي تحتوي السورة أولاً.",
        variant: "destructive",
      });
      return;
    }

    const existing = new Set(
      boxes.filter((b) => b.surah === selectedSurahNum).map((b) => b.ayah)
    );
    const generated = generateDefaultBoxesForPage(activePageSrc).filter(
      (b) => b.surah === selectedSurahNum && !existing.has(b.ayah)
    );

    if (generated.length === 0) {
      toast({ title: "السورة مظللة بالكامل في هذه الصفحة" });
      return;
    }

    pushHistory(boxes);
    const updated = [...boxes, ...generated];
    setBoxes(updated);
    setSelectedIndex(boxes.length);
    setShowBoxes(true);
    markUnsaved();
    toast({
      title: `أضفنا ${generated.length} مربعاً لسورة ${currentSurah?.name}`,
      description: "المواضع تقديرية: اسحب أي مربع ليغطي سطره تماماً ثم اضغط حفظ.",
    });
  };

  // نسخ المربع الحالي
  const duplicateSelectedBox = () => {
    if (!selectedBox) return;
    pushHistory(boxes);
    // رقم الآية التالية مع تجاهل مربع البسملة (ayah === 0)
    const nextAyah = selectedBox.ayah + 1;
    const copyBox: AyahBox = {
      ...selectedBox,
      ayah: nextAyah,
      y: clamp(selectedBox.y + selectedBox.height + 12, 50, PAGE_IMAGE_SIZE.height - selectedBox.height),
      label: `الآية ${nextAyah}`
    };
    const nextList = [...boxes.slice(0, selectedIndex + 1), copyBox, ...boxes.slice(selectedIndex + 1)];
    setBoxes(nextList);
    setSelectedIndex(selectedIndex + 1);
    markUnsaved();
    setShowBoxes(true);
    toast({ title: `تم نسخ المربع للآية ${nextAyah}` });
  };

  // استكمال الآية في سطر جديد (نفس رقم الآية)
  const splitAyahBox = () => {
    if (!selectedBox) return;
    pushHistory(boxes);
    const sameAyah = selectedBox.ayah;
    const copyBox: AyahBox = {
      ...selectedBox,
      y: clamp(selectedBox.y + selectedBox.height + 12, 50, PAGE_IMAGE_SIZE.height - selectedBox.height),
    };
    const nextList = [...boxes.slice(0, selectedIndex + 1), copyBox, ...boxes.slice(selectedIndex + 1)];
    setBoxes(nextList);
    setSelectedIndex(selectedIndex + 1);
    markUnsaved();
    setShowBoxes(true);
    toast({ title: `تم إضافة شطر جديد للآية ${sameAyah === 0 ? "البسملة" : sameAyah}` });
  };

  // حذف المربع الحالي
  const deleteSelectedBox = () => {
    if (boxes.length <= 1) {
      toast({ title: "يجب إبقاء مربع تظليل واحد على الأقل", variant: "destructive" });
      return;
    }
    pushHistory(boxes);
    const nextList = boxes.filter((_, idx) => idx !== selectedIndex);
    setBoxes(nextList);
    setSelectedIndex(Math.max(0, selectedIndex - 1));
    markUnsaved();
    toast({ title: "تم حذف مربع التظليل" });
  };

  // سحب المربع (Pointer Drag)
  const handlePointerDownDrag = (e: React.PointerEvent, index: number) => {
    e.stopPropagation();
    setSelectedIndex(index);
    isDraggingRef.current = true;
    const target = boxes[index];
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      boxX: target.x,
      boxY: target.y,
      boxW: target.width,
      boxH: target.height
    };
    try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* المؤشر غير نشط */ }
  };

  // تعيين تظليل فردي للآية المضغوطة (بدون تشغيل أي صوت — هذه الصفحة للتحرير فقط)
  const handleSingleAyahHighlight = (surah: number, ayah: number) => {
    setSingleAyahHighlight({ surah, ayah });
    // مزامنة السورة المختارة مع المربع المضغوط حتى تُضاف المربعات الجديدة لنفس السورة
    if (surah !== selectedSurahNum) setSelectedSurahNum(surah);
  };

  // إلغاء تظليل الآية الفردية
  const clearSingleAyahHighlight = () => setSingleAyahHighlight(null);

  // تغيير أبعاد المربع بالمقابض (Resize)
  const handlePointerDownResize = (handle: string, e: React.PointerEvent) => {
    e.stopPropagation();
    isResizingRef.current = handle;
    if (!selectedBox) return;
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      boxX: selectedBox.x,
      boxY: selectedBox.y,
      boxW: selectedBox.width,
      boxH: selectedBox.height
    };
    try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* المؤشر غير نشط */ }
  };

  // بدء رسم مربع جديد بالسحب فوق أي مكان فارغ (الرسم مفعّل دائماً)
  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left) / scale, 0, PAGE_IMAGE_SIZE.width);
    const y = clamp((e.clientY - rect.top) / scale, 0, PAGE_IMAGE_SIZE.height);
    setSingleAyahHighlight(null);
    setDrawStart({ x, y });
    setDrawCurrent({ x, y });
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* المؤشر غير نشط */ }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    // حالة رسم مربع جديد بالسحب
    if (drawStart && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const x = clamp((e.clientX - rect.left) / scale, 0, PAGE_IMAGE_SIZE.width);
      const y = clamp((e.clientY - rect.top) / scale, 0, PAGE_IMAGE_SIZE.height);
      setDrawCurrent({ x, y });
      return;
    }

    // سحب مربع موجود
    if (isDraggingRef.current && selectedBox) {
      const rawX = e.clientX - dragStartRef.current.mouseX;
      const rawY = e.clientY - dragStartRef.current.mouseY;
      // عتبة صغيرة: نقرة عادية لا تُحرك المربع ولا تُظهر "تعديل غير محفوظ"
      if (Math.abs(rawX) < 2 && Math.abs(rawY) < 2) return;
      const deltaX = rawX / scale;
      const deltaY = rawY / scale;

      const newX = clamp(dragStartRef.current.boxX + deltaX, 0, PAGE_IMAGE_SIZE.width - selectedBox.width);
      const newY = clamp(dragStartRef.current.boxY + deltaY, 0, PAGE_IMAGE_SIZE.height - selectedBox.height);

      setBoxes((list) =>
        list.map((b, i) => (i === selectedIndex ? { ...b, x: Math.round(newX), y: Math.round(newY) } : b))
      );
      markUnsaved();
    } else if (isResizingRef.current && selectedBox) {
      const deltaX = (e.clientX - dragStartRef.current.mouseX) / scale;
      const deltaY = (e.clientY - dragStartRef.current.mouseY) / scale;
      const handle = isResizingRef.current;

      let newX = selectedBox.x;
      let newY = selectedBox.y;
      let newW = selectedBox.width;
      let newH = selectedBox.height;

      if (handle.includes("e")) {
        newW = clamp(dragStartRef.current.boxW + deltaX, 60, PAGE_IMAGE_SIZE.width - selectedBox.x);
      }
      if (handle.includes("w")) {
        const possibleW = dragStartRef.current.boxW - deltaX;
        if (possibleW > 60) {
          newW = possibleW;
          newX = dragStartRef.current.boxX + deltaX;
        }
      }
      if (handle.includes("s")) {
        newH = clamp(dragStartRef.current.boxH + deltaY, 30, PAGE_IMAGE_SIZE.height - selectedBox.y);
      }
      if (handle.includes("n")) {
        const possibleH = dragStartRef.current.boxH - deltaY;
        if (possibleH > 30) {
          newH = possibleH;
          newY = dragStartRef.current.boxY + deltaY;
        }
      }

      setBoxes((list) =>
        list.map((b, i) =>
          i === selectedIndex
            ? { ...b, x: Math.round(newX), y: Math.round(newY), width: Math.round(newW), height: Math.round(newH) }
            : b
        )
      );
      markUnsaved();
    }
  };

  const handlePointerUp = () => {
    // إتمام رسم مربع جديد (الرسم مفعّل دائماً — بدون أوضاع)
    if (drawStart && drawCurrent) {
      const x = Math.min(drawStart.x, drawCurrent.x);
      const y = Math.min(drawStart.y, drawCurrent.y);
      const width = Math.abs(drawCurrent.x - drawStart.x);
      const height = Math.abs(drawCurrent.y - drawStart.y);
      setDrawStart(null);
      setDrawCurrent(null);

      // لا نُنشئ مربعاً لسورة غير موجودة على الصفحة
      const pageSections = getPageSections(activePageSrc);
      const section = pageSections.find((s) => s.surah === selectedSurahNum);
      if (pageSections.length > 0 && !section) {
        const target = SURAH_TO_DEFAULT_PAGE[selectedSurahNum];
        toast({
          title: "هذه السورة ليست على هذه الصفحة",
          description: target
            ? `سورة ${currentSurah?.name} تبدأ في ${pageLabel(target)} — انتقل إليها من قائمة الصفحات.`
            : "اختر الصفحة التي تحتوي السورة أولاً.",
          variant: "destructive",
        });
        return;
      }

      // نقرة عارضة بلا سحب: لا تعديل ولا رسالة مزعجة
      if (width < 3 && height < 3) return;

      if (width >= 24 && height >= 16) {
        const nextAyah = nextAyahForSelection();
        // اكتملت آيات السورة في هذه الصفحة؟
        if (section && nextAyah > section.endAyah) {
          toast({
            title: `اكتمل تظليل ${currentSurah?.name} في هذه الصفحة`,
            description: "انتقل إلى الصفحة التالية للسورة من قائمة الصفحات إن كانت ممتدة.",
          });
          return;
        }
        pushHistory(boxes);
        const newBox: AyahBox = {
          surah: selectedSurahNum,
          ayah: nextAyah,
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(width),
          height: Math.round(height),
          color: customColor,
          label: `الآية ${nextAyah}`,
        };
        const updated = [...boxes, newBox];
        setBoxes(updated);
        setSelectedIndex(updated.length - 1);
        setShowBoxes(true);
        markUnsaved();
        toast({
          title: `ظُلِّلت الآية ${nextAyah}`,
          description: "اسحب السطر التالي مباشرة — اخترنا الآية التالية تلقائياً.",
        });
      } else {
        toast({ title: "اسحب مسافة أطول قليلاً لتظليل السطر", variant: "destructive" });
      }
      return;
    }

    isDraggingRef.current = false;
    isResizingRef.current = null;
  };

  // حفظ التظليل في نظام المصحف والسيرفر (boxes-dump.json + Supabase)
  const handleSaveShading = async () => {
    // حماية: لا نحفظ قائمة فارغة حتى لا نمسح تظليل السيرفر بالخطأ (مثلاً أثناء وضع المعاينة)
    if (boxes.length === 0) {
      toast({
        title: "لا توجد مربعات للحفظ",
        description: "أنشئ مربعاً أولاً من زر «إنشاء مربع» أو «رسم مربع بالسحب».",
        variant: "destructive"
      });
      return;
    }
    setIsSaving(true);
    try {
      await savePageAyahBoxes(activePageSrc, boxes);
      setServerSavedStatus(true);
      computeSurahBoxCounts();
      setPagesVersion((v) => v + 1);

      toast({
        title: "تم الحفظ في الملفات المحلية",
        description: `تم حفظ ${boxes.length} مربع تظليل في ملف المشروع المحلي (ملف_التظليل و boxes-dump.json).`
      });
    } catch (err: any) {
      toast({
        title: "تعذر الحفظ",
        description: err?.message || "حدث خطأ غير متوقع أثناء حفظ التظليل على السيرفر",
        variant: "destructive"
      });
    } finally {
      setIsSaving(false);
    }
  };

  // ⬇️ استرجاع التظليل من السيرفر إلى المتصفح (بعد فقدان محلي أو على جهاز جديد)
  const handleRestoreFromServer = async () => {
    setIsRestoringServer(true);
    try {
      const res = await restoreCoordinatesFromServer();
      if (!res) {
        toast({
          title: "لا توجد نسخة محفوظة",
          description: "شغّل السيرفر المحلي أولاً ثم أعد المحاولة — أو احفظ التظليل بزر الحفظ.",
          variant: "destructive",
        });
        return;
      }
      setBoxes(getSavedPageBoxes(activePageSrc));
      setServerSavedStatus(true);
      computeSurahBoxCounts();
      setPagesVersion((v) => v + 1);
      toast({
        title: res.source === "local" ? "تم الاسترجاع من الملفات المحلية" : "تم الاسترجاع من النسخة السحابية",
        description: `${res.pages} صفحة و ${res.boxes} مربع — حُفظت في المتصفح وأُعيد رسمها.`,
      });
    } catch (err: any) {
      toast({
        title: "تعذر الاسترجاع",
        description: err?.message || "أعد المحاولة بعد التأكد من الاتصال",
        variant: "destructive",
      });
    } finally {
      setIsRestoringServer(false);
    }
  };

  // ☁️ رفع كل التظليل (كل الصفحات المحفوظة) إلى السيرفر مرة واحدة
  const handleUploadAllShading = async () => {
    setIsUploadingAll(true);
    try {
      const res = await saveAllAyahBoxesToServer();
      if (res.pages === 0) {
        toast({
          title: "لا يوجد تظليل للرفع",
          description: "ظلّل آية واحدة على الأقل ثم اضغط «حفظ التظليل بالسيرفر» أولاً.",
          variant: "destructive",
        });
        return;
      }
      setServerSavedStatus(true);
      computeSurahBoxCounts();
      setPagesVersion((v) => v + 1);
      toast({
        title: "تم رفع كل التظليل إلى السيرفر",
        description: `${res.pages} صفحة و ${res.boxes} مربع تظليل — ${
          res.localOk ? "ملفات المشروع: نجاح" : "ملفات المشروع: فشل"
        } · ${res.cloudOk ? "السحابة: نجاح" : "السحابة: فشل (المفتاح غير مفعّل)"}`,
      });
    } catch (err: any) {
      toast({
        title: "تعذر رفع التظليل",
        description: err?.message || "تأكد من تشغيل السيرفر ثم أعد المحاولة",
        variant: "destructive",
      });
    } finally {
      setIsUploadingAll(false);
    }
  };

  // الآية التالية المعروضة في شريط التظليل السريع وفي معاينة السحب
  const nextAyahPreview = nextAyahForSelection();

  const activeBoxColorHex = selectedBox?.color || customColor;
  const activeBg = hexToRgba(activeBoxColorHex, opacity);
  const activeBorder = hexToRgba(activeBoxColorHex, 0.95);
  const activeGlow = hexToRgba(activeBoxColorHex, 0.45);

  return (
    <div
      className="min-h-[100dvh] bg-[#09090b] text-stone-200 flex flex-col lg:flex-row overflow-hidden select-none font-sans"
      dir="rtl"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {/* الشريط الجانبي (الأدوات والإعدادات) */}
      <aside className="w-full lg:w-[340px] flex-shrink-0 bg-[#111113] border-b lg:border-b-0 lg:border-l border-white/5 flex flex-col max-h-[46dvh] lg:max-h-none lg:h-[100dvh] shadow-2xl relative z-40 order-2 lg:order-1">
        {/* Header */}
        <div className="p-4 border-b border-white/5 bg-black/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="w-8 h-8 flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 transition-colors shadow-sm"
              title="العودة"
            >
              <ArrowRight className="w-4 h-4 text-stone-300" />
            </button>
            <div className="flex flex-col">
              <h1 className="font-bold text-sm text-stone-100 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                محرر التظليل
              </h1>
              <span className="text-[10px] text-stone-500">مزامنة سحابية نشطة</span>
            </div>
          </div>
          <div 
            className={`flex items-center justify-center px-2 py-1 rounded-full text-[10px] font-bold border transition-all ${serverSavedStatus ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border-amber-500/20 animate-pulse'}`}
            title={serverSavedStatus ? 'مزامنة مع السيرفر' : 'توجد تعديلات غير محفوظة'}
          >
            {serverSavedStatus ? <Check className="w-3 h-3 mr-1" /> : <Save className="w-3 h-3 mr-1" />}
            {serverSavedStatus ? "محفوظ" : "غير محفوظ"}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5 custom-scrollbar">
          
          {/* Section: Surah & Page */}
          <div className="space-y-2.5">
            <h2 className="text-[10px] font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" /> الصفحة المعروضة
            </h2>
            
            
            {/* السورة المستهدفة: تحدد لأي سورة تُضاف مربعات التظليل الجديدة */}
            <label className="block text-[10px] font-bold text-stone-400 mb-1">السورة المستهدفة بالتظليل</label>
            <div className="relative group">
              <select
                value={selectedSurahNum}
                onChange={(e) => handleTargetSurahChange(Number(e.target.value))}
                title="اختر السورة التي ستُضاف لها مربعات التظليل الجديدة"
                className="w-full bg-black/40 border border-white/5 rounded-xl text-xs font-bold text-stone-300 p-2.5 pr-8 pl-3 outline-none appearance-none cursor-pointer focus:border-amber-500/50 transition-colors"
              >
                {surahsList.map((s) => (
                  <option key={s.number} value={s.number} className="bg-stone-900">
                    {s.number}. {s.name}{surahBoxCounts[s.number] ? ` · ${surahBoxCounts[s.number]} آية مظللة` : ""}
                  </option>
                ))}
              </select>
              <BookOpen className="w-4 h-4 text-stone-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none group-hover:text-amber-500 transition-colors" />
            </div>

            <div className="relative group">
              <select value={activePageSrc} onChange={(e) => loadPage(e.target.value)} className="w-full bg-black/40 border border-white/5 rounded-xl text-xs font-bold text-stone-300 p-2.5 pl-8 pr-3 outline-none appearance-none cursor-pointer focus:border-amber-500/50 transition-colors">
                {(() => {
                  let customCount = 0;
                  let extCount = 0;
                  const seenLabels = new Set<string>();
                  const options = [];
                  
                  for (const src of allPages) {
                    let label = "";
                    if (isFatihaSrc(src)) label = "الفاتحة (صفحة 0)";
                    else if (src.startsWith("custom:")) {
                      const cp = getCustomPages().find((p) => p.src === src);
                      if (cp && cp.name) {
                        label = `${cp.name}`;
                      } else {
                        customCount++;
                        label = `صورة مخصصة ${customCount}`;
                      }
                    }
                    else if (src.startsWith("http") || src.startsWith("data:")) {
                      extCount++;
                      label = `صورة خارجية ${extCount}`;
                    }
                    else label = `صفحة ${src.replace("/pages/", "").replace(".jpg", "")}`;
                    if (!isPageAvailable(src)) label = `[غير متوفر] ${label}`;
                    
                    let coreName = "";
                    if (isFatihaSrc(src)) coreName = "fatiha";
                    else if (label.match(/\d+/)) coreName = label.match(/\d+/)?.[0] || label;
                    else coreName = label;
                    
                    // منع تكرار نفس رقم الصفحة في القائمة المنسدلة (مثلاً: "📄 صفحة 581" و "🖼️ 581")
                    if (seenLabels.has(coreName)) continue;
                    seenLabels.add(coreName);
                    
                    options.push(
                      <option key={src} value={src} className="bg-stone-900" disabled={!isPageAvailable(src)}>
                        {label}{isPageAvailable(src) ? "" : " — بلا صورة"}
                      </option>
                    );
                  }
                  return options;
                })()}
              </select>
              <Layers className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none group-hover:text-amber-500 transition-colors" />
            </div>
          </div>

          {/* Section: صفحات السورة — للسور الممتدة على أكثر من صفحة */}
          <div className="space-y-2">
            <h2 className="text-[10px] font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-500" /> صفحات سورة {currentSurah?.name || selectedSurahNum}
            </h2>
            <div className="bg-black/35 border border-white/5 rounded-xl p-3 space-y-2 shadow-inner">
              <div className="flex flex-wrap gap-1.5">
                {surahPages.map((src, i) => (
                  <button
                    key={src}
                    onClick={() => loadPage(src, selectedSurahNum)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${src === activePageSrc ? "bg-amber-500 text-black border-amber-500" : "bg-white/5 text-stone-300 border-white/10 hover:bg-white/10"}`}
                    title="عرض هذه الصفحة لتظليل الجزء الخاص بها من السورة"
                  >
                    {i + 1}. {pageLabel(src)}
                  </button>
                ))}
                {!surahPages.includes(activePageSrc) && (
                  <button
                    onClick={linkCurrentPageToSurah}
                    className="px-2 py-1 rounded-lg text-[10px] font-bold border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                    title="أضف الصفحة المعروضة إلى صفحات هذه السورة"
                  >
                    + ربط الصفحة المعروضة
                  </button>
                )}
              </div>
              <p className="text-[9px] leading-relaxed text-stone-500">
                {surahPages.length > 1
                  ? `السورة ممتدة على ${surahPages.length} صفحات — كل صفحة لها مربعاتها، وترقيم الآيات يكمل تلقائياً بين الصفحات.`
                  : "إن كانت السورة تمتد على صفحتين: «تعريف السورة» ← حدّد صفحة النهاية، ثم أكمل التظليل في كل صفحة."}
              </p>
              <div className="flex gap-1.5 pt-1">
                <button onClick={() => setShowGuide(true)} className="flex-1 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-[10px] font-bold text-stone-300 transition-colors">
                  دليل التظليل
                </button>
                <button onClick={() => navigate(`/sync-audio?surah=${selectedSurahNum}`)} className="px-2.5 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-[10px] font-bold text-purple-300 border border-purple-500/30 transition-colors" title="استوديو ضبط توقيت الصوت (الصوت يُدار هناك فقط)">
                  استوديو الصوت
                </button>
              </div>
            </div>
          </div>

          {/* Section: Appearance */}
          <div className="space-y-2.5">
            <h2 className="text-[10px] font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" /> المظهر
            </h2>
            <div className="bg-black/20 rounded-xl p-3 border border-white/5 space-y-3.5 shadow-inner">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-400">اللون المخصص</span>
                <div className="flex items-center gap-2 bg-white/5 p-1 rounded-lg">
                  <div className="relative w-5 h-5 rounded-md overflow-hidden border border-white/20 shadow-sm cursor-pointer">
                    <input type="color" value={customColor} onChange={(e) => applyColorToSelectedBox(e.target.value)} className="absolute inset-0 w-8 h-8 -top-1 -left-1 cursor-pointer" />
                  </div>
                  <span className="text-[10px] font-mono text-stone-400 px-1">{customColor.toUpperCase()}</span>
                </div>
              </div>
              
              <div className="flex gap-1.5 flex-wrap justify-between pt-1 border-t border-white/5">
                {COLOR_SWATCHES.map(swatch => (
                  <button key={swatch.hex} onClick={() => applyColorToSelectedBox(swatch.hex)} className={`w-5 h-5 rounded-full border transition-all hover:scale-125 ${customColor.toLowerCase() === swatch.hex.toLowerCase() ? 'border-white ring-2 ring-white/20' : 'border-black/50'}`} style={{ backgroundColor: swatch.hex }} title={swatch.name}>
                    {customColor.toLowerCase() === swatch.hex.toLowerCase() && <Check className="w-3 h-3 text-white m-auto drop-shadow-md" />}
                  </button>
                ))}
              </div>
              
              <div className="space-y-2 pt-2 border-t border-white/5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-stone-400">مستوى الشفافية</span>
                  <span className="text-[10px] font-mono font-bold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded">{Math.round(opacity * 100)}%</span>
                </div>
                <input type="range" min="0.10" max="0.85" step="0.05" value={opacity} onChange={(e) => setOpacity(parseFloat(e.target.value))} className="w-full accent-amber-500 cursor-pointer" />
              </div>
              
              <div className="flex items-center justify-between pt-2 border-t border-white/5">
                <span className="text-xs font-medium text-stone-400">توهج الإضاءة المحيطة</span>
                <button onClick={() => setGlowEnabled(v => !v)} className={`w-9 h-5 rounded-full relative transition-colors shadow-inner ${glowEnabled ? 'bg-amber-500' : 'bg-white/10'}`}>
                  <span className={`absolute top-1 w-3 h-3 rounded-full bg-white shadow-sm transition-all ${glowEnabled ? 'left-1' : 'right-1'}`} />
                </button>
              </div>
            </div>
          </div>

          {/* Section: Selected Box Editor */}
          <div className="space-y-2.5">
            <h2 className="text-[10px] font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5" /> الصندوق المحدد
            </h2>
            {selectedBox ? (
              <div className="bg-gradient-to-r from-amber-500/10 to-transparent border border-amber-500/20 rounded-xl p-3 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-500">رقم الآية المحددة</span>
                  <input type="number" min={0} value={selectedBox.ayah} onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    const val = isNaN(parsed) ? 0 : parsed;
                    setBoxes(list => list.map((b, i) => i === selectedIndex ? { ...b, ayah: val } : b));
                    markUnsaved();
                  }} className="w-16 h-8 bg-black/60 border border-amber-500/40 rounded-lg text-center text-sm font-bold text-amber-400 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all shadow-inner" />
                </div>
                <div className="flex items-center justify-between text-[10px] text-stone-500 bg-black/20 p-1.5 rounded-lg border border-white/5">
                   <span>إحداثيات الموضع:</span>
                   <span className="font-mono">X: {Math.round(selectedBox.x)} | Y: {Math.round(selectedBox.y)}</span>
                </div>
                <p className="text-[9px] leading-relaxed text-stone-500 bg-black/20 p-1.5 rounded-lg border border-white/5">
                   اسحب المربع من أي مكان داخله لتحريكه، أو استخدم الأسهم (1 بكسل) و <span className="font-mono">Shift + الأسهم</span> (10 بكسل). المقابض الأربعة لتغيير الحجم.
                </p>
              </div>
            ) : (
              <div className="text-[10px] text-stone-600 text-center py-4 bg-black/20 rounded-xl border border-white/5 border-dashed">
                لم يتم تحديد أي مربع تظليل
              </div>
            )}
          </div>

          {/* Section: Actions & Tools */}
          <div className="space-y-2.5">
            <h2 className="text-[10px] font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" /> تظليل سريع
            </h2>

            <div className="rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-500/15 to-transparent p-3 space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] font-extrabold text-amber-300">
                <Crosshair className="w-4 h-4" /> التظليل الذكي مفعّل دائماً
              </div>
              <p className="text-[10px] leading-relaxed text-stone-400">
                اسحب على أي سطر فارغ في الصفحة لتظليل الآية التالية تلقائياً، واسحب المربع الموجود لتحريكه — بدون أي أوضاع أو أزرار تفعيل.
              </p>
              <div className="flex items-center justify-between rounded-lg bg-black/40 px-2.5 py-1.5">
                <span className="text-[10px] text-stone-500">الآية التالية</span>
                <span className="text-[11px] font-extrabold text-amber-400">
                  {currentSurah?.name} · {nextAyahPreview}
                </span>
              </div>
            </div>

            <button
              onClick={shadeWholeSurah}
              className="w-full py-3 rounded-xl bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-black text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20 active:scale-95"
            >
              <Zap className="w-4 h-4" /> تظليل السورة كاملة تلقائياً
            </button>
            
            <div className="grid grid-cols-2 gap-2">
              <button onClick={addNewBox} className="py-2.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-xs font-bold text-emerald-400 flex flex-col items-center justify-center gap-1 transition-colors">
                <Plus className="w-4 h-4" /> <span>آية جديدة</span>
              </button>
              <button onClick={createBismillahBox} className="py-2.5 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 text-xs font-bold text-teal-400 flex flex-col items-center justify-center gap-1 transition-colors">
                <Sparkles className="w-4 h-4" /> <span>مربع بسملة</span>
              </button>
              <button onClick={splitAyahBox} className="py-2.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-xs font-bold text-indigo-400 flex flex-col items-center justify-center gap-1 transition-colors">
                <Layers className="w-4 h-4" /> <span>شطر ثاني</span>
              </button>
              <button onClick={duplicateSelectedBox} className="py-2.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 text-xs font-bold text-sky-400 flex flex-col items-center justify-center gap-1 transition-colors">
                <Copy className="w-4 h-4" /> <span>الآية التالية</span>
              </button>
            </div>
            
            <div className="flex gap-2 pt-2 border-t border-white/5">
              <button onClick={() => setShowBoxes(v => !v)} className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center transition-colors ${showBoxes ? 'bg-white/10 text-stone-200' : 'bg-white/5 text-stone-500 hover:bg-white/10'}`}>
                {showBoxes ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              </button>
              <button onClick={undo} disabled={history.length === 0} className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-30 text-xs text-stone-400 flex items-center justify-center transition-colors">
                <RotateCcw className="w-4 h-4" />
              </button>
              <button onClick={deleteSelectedBox} className="flex-1 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-xs text-red-400 flex items-center justify-center transition-colors">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-white/5 bg-black/40 space-y-2.5 shrink-0">
          <button onClick={handleSaveShading} disabled={isSaving} className={`w-full py-3.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50 active:scale-95 ${
            serverSavedStatus
              ? "bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300"
              : "bg-amber-500 hover:bg-amber-400 text-black shadow-[0_0_20px_rgba(245,158,11,0.25)]"
          }`}>
            <Save className="w-4 h-4" />
            {isSaving ? "جاري المزامنة..." : serverSavedStatus ? "محفوظ تلقائياً (حاسوب + سيرفر)" : "جاري الحفظ التلقائي..."}
          </button>
          <button
            onClick={handleUploadAllShading}
            disabled={isUploadingAll}
            className="w-full py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center justify-center gap-2 transition-all hover:text-white disabled:opacity-50"
            title="يرفع كل الصفحات المظللة المحفوظة في المتصفح وملف المشروع إلى السيرفر والسحابة مرة واحدة"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            {isUploadingAll ? "جاري رفع كل التظليل..." : "رفع كل التظليل إلى السيرفر"}
          </button>
          <button
            onClick={handleRestoreFromServer}
            disabled={isRestoringServer}
            className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 transition-all hover:text-white disabled:opacity-50"
            title="يقرأ ملف التظليل المحلي في المشروع ويعيده إلى المتصفح — استخدمه إذا اختفى تظليلك"
          >
            <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
            {isRestoringServer ? "جاري الاسترجاع..." : "استرجاع التظليل من الملفات المحلية"}
          </button>
          <button 
            onClick={() => navigate(`/sync-audio?surah=${selectedSurahNum}`)}
            className="w-full py-2.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 text-xs font-bold flex items-center justify-center gap-2 transition-all hover:text-white shadow-sm"
            title="الانتقال إلى استوديو ضبط توقيت الصوت ومواقع التظليل بالثواني"
          >
            <Volume2 className="w-3.5 h-3.5 text-purple-400" /> استوديو ربط التظليل بالصوت
          </button>
          <button onClick={() => openDefineSurah()} className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-stone-400 text-xs font-medium flex items-center justify-center gap-2 transition-all hover:text-stone-200">
            <Server className="w-3.5 h-3.5" /> تعريف السورة في السجل
          </button>
        </div>
      </aside>

      {/* Main Canvas Area */}
      <main className="flex-1 min-h-[54dvh] lg:min-h-0 relative flex bg-stone-950/80 overflow-auto bg-grid-pattern order-1 lg:order-2" id="canvas-container">
        
        {/* Floating Controls */}
        <div className="absolute top-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-black/60 backdrop-blur-md border border-white/10 p-2 rounded-2xl shadow-2xl">
           <button onClick={() => setScale(s => clamp(s + 0.05, 0.25, 2.0))} className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 transition-colors"><ZoomIn className="w-5 h-5" /></button>
           <span className="w-14 text-center text-[12px] font-mono font-bold text-stone-400 bg-black/40 py-1.5 rounded-lg border border-white/5">{Math.round(scale * 100)}%</span>
           <button onClick={() => setScale(s => clamp(s - 0.05, 0.25, 2.0))} className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 transition-colors"><ZoomOut className="w-5 h-5" /></button>
           
           <div className="w-px h-6 bg-white/10 mx-1" />
           
           <button onClick={() => setShowGuide(true)} title="دليل التظليل (خطوة بخطوة)" className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 transition-colors">
              <BookOpen className="w-5 h-5" />
           </button>
        </div>

        {/* The Document Canvas */}
        <div
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          className="relative m-auto shadow-[0_0_40px_rgba(0,0,0,0.4)] rounded-xl overflow-hidden ring-1 ring-white/10 transition-transform cursor-crosshair"
          style={{ width: PAGE_IMAGE_SIZE.width * scale, height: PAGE_IMAGE_SIZE.height * scale, transformOrigin: 'center center' }}
        >
          <img
            src={activeImageFinal}
            alt="صفحة المصحف"
            className={`absolute inset-0 w-full h-full object-fill pointer-events-none opacity-95 ${imgFailed ? "hidden" : ""}`}
            draggable={false}
            onError={(e) => {
              const t = e.currentTarget;
              if (!t.src.includes(activePageSrc)) { t.src = activePageSrc; return; }
              setImgFailed(true);
            }}
          />

          {imgFailed && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-stone-900 text-center p-8">
              <ImageIcon className="w-10 h-10 text-stone-600" />
              <p className="text-sm font-extrabold text-stone-300">لا توجد صورة لـ{pageLabel(activePageSrc)}</p>
              <p className="text-xs leading-relaxed text-stone-500 max-w-xs">
                ملف الصورة غير موجود في مجلد «صفحة قران». ضع الملف بنفس الاسم ثم أعد تحميل الصفحة، أو اختر صفحة أخرى من القائمة.
              </p>
              <button
                onClick={() => loadPage(nearestAvailablePage(activePageSrc))}
                className="px-4 py-2 rounded-xl bg-amber-500 text-black font-extrabold text-xs hover:bg-amber-400 transition-colors"
              >
                افتح أقرب صفحة متاحة
              </button>
            </div>
          )}
          
          {showBoxes && boxes.length === 0 && !imgFailed && (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none px-5 py-4 rounded-2xl bg-black/70 backdrop-blur-md border border-amber-500/30 text-center shadow-2xl max-w-[320px]">
              <div className="text-xl mb-1 font-bold">[T]</div>
              <p className="text-sm font-extrabold text-amber-300">اسحب على أول سطر لتظليل الآية {nextAyahPreview}</p>
              <p className="text-[11px] text-stone-400 mt-1 leading-relaxed">لا يوجد تظليل محفوظ لهذه الصفحة — كل سحب يظلل الآية التالية تلقائياً.</p>
            </div>
          )}

          {!showBoxes && (
            <button onClick={() => setShowBoxes(true)} className="absolute top-6 left-1/2 -translate-x-1/2 z-30 px-6 py-3 rounded-full bg-black/80 backdrop-blur-md border border-white/10 text-white font-bold text-sm flex items-center gap-2 shadow-xl hover:bg-black transition-colors animate-in slide-in-from-top-4">
              <Eye className="w-5 h-5 text-amber-400" /> عرض مربعات التظليل
            </button>
          )}

          {drawStart && drawCurrent && (
            <div className="absolute border-2 border-dashed rounded-lg pointer-events-none z-30" style={{ left: Math.min(drawStart.x, drawCurrent.x) * scale, top: Math.min(drawStart.y, drawCurrent.y) * scale, width: Math.abs(drawCurrent.x - drawStart.x) * scale, height: Math.abs(drawCurrent.y - drawStart.y) * scale, backgroundColor: hexToRgba(customColor, 0.35), borderColor: customColor, boxShadow: `0 0 15px ${hexToRgba(customColor, 0.7)}` }}>
              <span className="absolute -top-8 right-1/2 translate-x-1/2 px-3 py-1 rounded-full bg-white text-black text-[11px] font-extrabold shadow-lg whitespace-nowrap">
                الآية {nextAyahPreview} · {currentSurah?.name}
              </span>
            </div>
          )}

          {tempSurahHighlight && (
            <div key={tempSurahHighlight.id} className="absolute z-40 rounded-xl border-4 pointer-events-none transition-all duration-700 animate-pulse" style={{ left: tempSurahHighlight.x * scale, top: tempSurahHighlight.y * scale, width: tempSurahHighlight.width * scale, height: tempSurahHighlight.height * scale, borderColor: customColor, backgroundColor: hexToRgba(customColor, 0.45), boxShadow: `0 0 35px ${customColor}, inset 0 0 25px ${customColor}` }}>
               <div className="absolute -top-10 right-1/2 translate-x-1/2 px-4 py-1.5 rounded-full bg-amber-500 text-black font-extrabold text-xs shadow-xl flex items-center gap-1.5 whitespace-nowrap border border-white/20">
                  <Sparkles className="w-3.5 h-3.5 animate-spin" /> {tempSurahHighlight.text}
               </div>
            </div>
          )}

          {showBoxes && boxes.map((box, index) => {
            const isSelected = index === selectedIndex;
            const isSingleHighlight = singleAyahHighlight && singleAyahHighlight.surah === box.surah && singleAyahHighlight.ayah === box.ayah;
            const boxColorHex = box.color || customColor;
            const boxBg = isSingleHighlight ? hexToRgba(boxColorHex, 0.85) : (isSelected ? hexToRgba(boxColorHex, opacity) : hexToRgba(boxColorHex, 0.15));
            const boxBorder = isSingleHighlight ? hexToRgba(boxColorHex, 1.0) : (isSelected ? hexToRgba(boxColorHex, 0.95) : hexToRgba(boxColorHex, 0.4));
            return (
              <div
                key={`box-${box.surah}-${box.ayah}-${index}`}
                onPointerDown={(e) => {
                  // مزامنة السورة المستهدفة مع المربع المضغوط (صفحة قد تضم أكثر من سورة)
                  if (box.surah !== selectedSurahNum) setSelectedSurahNum(box.surah);
                  handleSingleAyahHighlight(box.surah, box.ayah);
                  // بدء السحب فوراً — النقر على مربع يحوّله، والنقر على فراغ يرسم مربعاً جديداً
                  handlePointerDownDrag(e, index);
                }}
                style={{ left: box.x * scale, top: box.y * scale, width: box.width * scale, height: box.height * scale, backgroundColor: boxBg, borderColor: boxBorder, boxShadow: isSingleHighlight ? `0 0 30px ${hexToRgba(boxColorHex, 0.8)}, inset 0 0 15px ${hexToRgba(boxColorHex, 0.5)}` : (isSelected && glowEnabled ? `0 0 20px ${hexToRgba(boxColorHex, 0.5)}, inset 0 0 10px ${hexToRgba(boxColorHex, 0.3)}` : "none") }}
                className={`absolute z-20 rounded-lg border-2 cursor-move touch-none select-none transition-shadow ${isSingleHighlight ? "border-solid ring-2 ring-white/50" : (isSelected ? "border-solid ring-1 ring-white/30" : "border-dashed hover:border-white/40 hover:bg-white/5")}`}
              >
                <span style={{ backgroundColor: isSingleHighlight ? "#fff" : (isSelected ? boxColorHex : "rgba(0, 0, 0, 0.75)") }} className={`absolute -top-3.5 right-2 px-2.5 py-0.5 rounded-full text-[10px] font-bold shadow-md flex items-center gap-1 backdrop-blur-sm ${isSingleHighlight ? 'text-black font-extrabold' : (isSelected ? 'text-black' : 'text-stone-200')}`}>
                  {box.ayah === 0 ? "بسملة" : `آية ${box.ayah}`}
                </span>

                {isSingleHighlight && (
                  <button
                    onClick={(e) => { e.stopPropagation(); clearSingleAyahHighlight(); }}
                    className="absolute -top-8 right-2 w-6 h-6 rounded-full bg-red-500 text-white text-xs font-bold flex items-center justify-center shadow-lg hover:bg-red-600 transition-colors"
                    title="إلغاء تظليل الآية"
                  >
                    إغلاق
                  </button>
                )}

                {isSelected && (
                  <>
                    <div onPointerDown={(e) => handlePointerDownResize("se", e)} className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 bg-white border-2 border-amber-500 rounded-full cursor-se-resize shadow-lg touch-none hover:scale-125 transition-transform" />
                    <div onPointerDown={(e) => handlePointerDownResize("sw", e)} className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 bg-white border-2 border-amber-500 rounded-full cursor-sw-resize shadow-lg touch-none hover:scale-125 transition-transform" />
                    <div onPointerDown={(e) => handlePointerDownResize("ne", e)} className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 bg-white border-2 border-amber-500 rounded-full cursor-ne-resize shadow-lg touch-none hover:scale-125 transition-transform" />
                    <div onPointerDown={(e) => handlePointerDownResize("nw", e)} className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 bg-white border-2 border-amber-500 rounded-full cursor-nw-resize shadow-lg touch-none hover:scale-125 transition-transform" />
                    <div onPointerDown={(e) => handlePointerDownResize("e", e)} className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2 h-5 bg-white border-2 border-amber-500 rounded cursor-e-resize shadow-lg touch-none hover:scale-y-125 transition-transform" />
                    <div onPointerDown={(e) => handlePointerDownResize("w", e)} className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2 h-5 bg-white border-2 border-amber-500 rounded cursor-w-resize shadow-lg touch-none hover:scale-y-125 transition-transform" />
                    <div onPointerDown={(e) => handlePointerDownResize("s", e)} className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-5 h-2 bg-white border-2 border-amber-500 rounded cursor-s-resize shadow-lg touch-none hover:scale-x-125 transition-transform" />
                    <div onPointerDown={(e) => handlePointerDownResize("n", e)} className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-5 h-2 bg-white border-2 border-amber-500 rounded cursor-n-resize shadow-lg touch-none hover:scale-x-125 transition-transform" />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </main>



      {/* 📋 نافذة تعريف السورة: النظام يطلب الرقم والاسم وعدد الآيات والصفحة — كل شيء معلوم */}
      {/* 📖 دليل التظليل — الخطوات وحل السورة الممتدة على صفحتين */}
      {showGuide && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={() => setShowGuide(false)}>
          <div className="w-full max-w-lg max-h-[86vh] overflow-y-auto rounded-3xl border border-amber-500/30 bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex items-center justify-between bg-gradient-to-l from-amber-500/20 via-amber-500/5 to-transparent">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
                  <BookOpen className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-foreground">دليل التظليل</h3>
                  <p className="text-xs text-muted-foreground">خطوات مختصرة — وهذه الصفحة لا تشغّل أي صوت</p>
                </div>
              </div>
              <button onClick={() => setShowGuide(false)} className="w-8 h-8 rounded-full bg-secondary hover:bg-secondary/80 flex items-center justify-center transition-all">
                <X className="w-4 h-4 text-foreground" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-foreground/90">
              <ol className="space-y-2 list-decimal pr-5 text-[13px] leading-relaxed">
                <li>افتح «تعريف السورة في السجل» واختر السورة فقط — اسمها وعدد آياتها وصفحتها تُملأ تلقائياً.</li>
                <li>اختر صفحتها من قائمة الصفحات (أو استخدم «تعريف السورة» لتحديدها).</li>
                <li><b>اسحب بإصبعك/الفأرة مباشرة على أي سطر فارغ</b> — يُظلَّل تلقائياً بالآية التالية (لا حاجة لأي وضع رسم).</li>
                <li>أو اضغط <b>«تظليل السورة كاملة تلقائياً»</b> لتوليد مربع لكل آية دفعة واحدة، ثم اسحب أي مربع لضبط موضعه.</li>
                <li>اسحب المربع من داخله لتحريكه، أو استخدم المقابض لتغيير حجمه، والأسهم للتحريك الدقيق (بكسل واحد، ومع Shift عشرة).</li>
                <li>اضغط «حفظ التظليل بالسيرفر» — ويُفضّل بعد كل صفحة.</li>
              </ol>

              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
                <h4 className="font-extrabold text-emerald-300 text-sm">الحل: سورة تمتد على صفحتين — ماذا أفعل؟</h4>
                <p className="text-[12px] leading-relaxed text-emerald-100/90">
                  لا تقسّم السورة ولا تكرّر أرقام الآيات. اضغط «تعريف السورة في السجل» ثم:
                </p>
                <ul className="space-y-1.5 text-[12px] leading-relaxed text-emerald-100/90 list-disc pr-5">
                  <li>«صفحة المصحف» تظهر لك مباشرة (زر «تغيير» إن أردت اختيار صفحة أخرى).</li>
                  <li>«آخر صفحة للسورة» داخل «خيارات إضافية» فقط إن كانت السورة على صفحتين.</li>
                  <li>سيظهر في الأعلى زرّ لكل صفحة (١، ٢) — اضغط الصفحة الثانية وأكمل مربعات بقية الآيات.</li>
                  <li>الترقيم يكمل تلقائياً: لو انتهت الأولى عند الآية ٥، فأول مربع في الثانية يأخذ ٦.</li>
                  <li>إن نسيت الربط: انتقل إلى الصفحة، وظّللها، ثم اضغط «+ ربط الصفحة المعروضة».</li>
                  <li>اضغط «حفظ التظليل بالسيرفر» في كل صفحة، لأن لكل صفحة إحداثياتها المستقلة.</li>
                </ul>
              </div>

              <div className="rounded-xl bg-secondary/60 border border-border p-3 text-[11px] leading-relaxed text-muted-foreground">
                التلاوة والتحكم بالصوت في صفحة «استوديو ربط التظليل بالصوت» فقط — محرر التظليل لا يشغّل صوتاً حتى يبقى سريعاً ومركّزاً على الإحداثيات.
              </div>
            </div>

            <div className="p-5 pt-0 flex gap-2">
              <button onClick={() => { setShowGuide(false); openDefineSurah(); }} className="flex-1 h-11 rounded-xl bg-gradient-to-l from-amber-500 to-amber-400 text-black font-extrabold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all">
                <Sparkles className="w-4 h-4" /> تعريف السورة الآن
              </button>
              <button onClick={() => setShowGuide(false)} className="h-11 px-4 rounded-xl bg-secondary hover:bg-secondary/80 font-bold text-sm text-foreground transition-all">
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {defineOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setDefineOpen(false)}>          <div className="w-full max-w-md rounded-3xl border border-violet-500/30 bg-card shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* رأس النافذة */}
            <div className="relative p-5 bg-gradient-to-l from-violet-600/30 via-purple-600/20 to-transparent border-b border-border">
              <button
                onClick={() => setDefineOpen(false)}
                className="absolute top-3 left-3 w-8 h-8 rounded-full bg-secondary hover:bg-secondary/80 flex items-center justify-center transition-all"
              >
                <X className="w-4 h-4 text-foreground" />
              </button>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-violet-500/25 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-violet-300" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-foreground">تعريف السورة</h3>
                  <p className="text-xs text-muted-foreground">خطوة واحدة: اختر السورة — والباقي يُملأ تلقائياً</p>
                </div>
              </div>
            </div>

            {/* النموذج */}
            <div className="p-5 space-y-4">
{/* 1) الاختيار الوحيد المطلوب: اختيار السورة */}
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1.5">اختر السورة *</label>
                <select
                  value={defSurahNum}
                  onChange={(e) => handleDefineSurahChange(e.target.value)}
                  className="w-full h-12 rounded-xl bg-background border border-border px-3 font-extrabold text-base text-foreground focus:outline-none focus:border-violet-500"
                >
                  {surahsList.map((s) => (
                    <option key={s.number} value={String(s.number)}>
                      {s.number}. {s.name}{s.ayahCount ? ` · ${s.ayahCount} آية` : ""}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[10px] text-muted-foreground leading-relaxed">
                  الاسم وعدد الآيات وصفحة السورة تُملأ تلقائياً — عدّلها من «خيارات إضافية» عند الحاجة.
                </p>
              </div>

              {/* 2) الصفحة كبطاقة واضحة — التغيير مخفيّ حتى يطلبه المستخدم */}
              <div className="rounded-xl bg-background border border-border p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-muted-foreground font-bold mb-0.5">صفحة المصحف</div>
                  <div className={`text-sm font-extrabold truncate ${defPage ? "text-foreground" : "text-amber-500"}`}>
                    {defPage ? pageLabel(defPage) : "لم تُحدَّد بعد"}
                  </div>
                </div>
                <button
                  onClick={() => setShowPageSelect((v) => !v)}
                  className="shrink-0 px-3 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-xs font-bold text-foreground transition-all"
                >
                  {showPageSelect ? "إخفاء" : "تغيير"}
                </button>
              </div>

              {showPageSelect && (
                <select
                  value={defPage}
                  onChange={(e) => setDefPage(e.target.value)}
                  className="w-full h-10 rounded-xl bg-background border border-border px-3 font-bold text-sm focus:outline-none focus:border-violet-500"
                >
                  <option value="">— اختر الصفحة —</option>
                  {Array.from(new Set(allPages.map((s) => (isFatihaSrc(s) ? "/pages/0.jpg" : s)))).map((src) => (
                    <option key={src} value={src} disabled={!isPageAvailable(src)}>
                      {(isFatihaSrc(src) ? "الفاتحة (صفحة 0)" : pageLabel(src))}
                      {isPageAvailable(src) ? "" : " — بلا صورة"}
                    </option>
                  ))}
                </select>
              )}

              {defPage && !isPageAvailable(defPage) && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-[11px] text-red-300 leading-relaxed">
                  لا توجد صورة لـ{pageLabel(defPage)} في مجلد الصفحات.{" "}
                  <button
                    onClick={() => setDefPage(nearestAvailablePage(defPage))}
                    className="underline font-extrabold"
                  >
                    استخدم {pageLabel(nearestAvailablePage(defPage))} بدلاً منها
                  </button>
                </div>
              )}

              {/* 3) خيارات إضافية مطوية — لا تشتت المستخدم */}
              <div className="rounded-xl border border-border bg-black/20 overflow-hidden">
                <button
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
                >
                  <span>خيارات إضافية{defPageEnd ? " · سورة على صفحتين" : ""}</span>
                  <ChevronRight className={`w-4 h-4 transition-transform ${showAdvanced ? "rotate-90" : ""}`} />
                </button>
                {showAdvanced && (
                  <div className="p-3 pt-0 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-muted-foreground mb-1.5">عدد الآيات</label>
                        <input
                          type="number"
                          min={1}
                          value={defAyahCount}
                          onChange={(e) => setDefAyahCount(e.target.value)}
                          placeholder="مثال: 6"
                          className="w-full h-10 rounded-xl bg-background border border-border px-3 font-bold text-sm focus:outline-none focus:border-violet-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-muted-foreground mb-1.5">اسم مخصص</label>
                        <input
                          type="text"
                          value={defName}
                          onChange={(e) => setDefName(e.target.value)}
                          placeholder="مثال: الناس"
                          className="w-full h-10 rounded-xl bg-background border border-border px-3 font-bold text-sm focus:outline-none focus:border-violet-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-muted-foreground mb-1.5">
                        آخر صفحة للسورة <span className="font-normal text-muted-foreground/70">(إن كانت السورة على صفحتين)</span>
                      </label>
                      <select
                        value={defPageEnd}
                        onChange={(e) => setDefPageEnd(e.target.value)}
                        className="w-full h-10 rounded-xl bg-background border border-border px-3 font-bold text-sm focus:outline-none focus:border-violet-500"
                      >
                        <option value="">— صفحة واحدة فقط —</option>
                        {Array.from(new Set(allPages.map((s) => (isFatihaSrc(s) ? "/pages/0.jpg" : s))))
                          .filter((src) => src !== defPage && isPageAvailable(src))
                          .map((src) => (
                            <option key={src} value={src}>{pageLabel(src)}</option>
                          ))}
                      </select>
                      <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">
                        لو كانت السورة ممتدة على صفحتين: حدد هنا الصفحة الأخيرة — تظهر أزرار لكل صفحة، والترقيم يكمل تلقائياً.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* 4) ملخص حي */}
              <div className="rounded-xl bg-violet-500/10 border border-violet-500/20 p-3 text-[11px] text-violet-200/90 leading-relaxed">
                <b>الملخص:</b> سورة {defName || "—"} · {defAyahCount || "?"} آية · {defPage ? pageLabel(defPage) : "بدون صفحة"}
                {defPageEnd ? ` ← ${pageLabel(defPageEnd)}` : ""} — يُحفظ في السجل المركزي بالسيرفر.
              </div>
            </div>

            {/* أزرار النافذة */}
            <div className="p-5 pt-0 flex items-center gap-2">
              <button
                onClick={handleDefineSave}
                className="flex-1 h-11 rounded-xl bg-gradient-to-l from-violet-600 to-purple-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all hover:opacity-90"
              >
                <Save className="w-4 h-4" />
                <span>حفظ التعريف وإنشاء المربع</span>
              </button>
              <button
                onClick={() => setDefineOpen(false)}
                className="h-11 px-4 rounded-xl bg-secondary hover:bg-secondary/80 font-bold text-sm text-foreground transition-all"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
