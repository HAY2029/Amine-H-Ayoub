/**
 * بيانات ودجت «آية اليوم» — مشتركة بين واجهة الودجت داخل التطبيق
 * والودجت الأصلية على أنظمة التشغيل.
 */
import { getProfile, getProgress } from "@/data/kidsProfile";
import { getStreakDays } from "@/data/dailyRewards";
import { getDailyPlan, planProgress, isTaskDone } from "@/data/dailyPlan";
import { getSurahTimings, getAyahTimeBounds, AYAH_COUNTS } from "@/data/ayahTimings";
import { getSurahAudioCandidates } from "@/data/audioUrls";

export interface DailyVerse {
  surah: number;
  surahName: string;
  ayah: number;
  text: string;
}

/** آيات قصيرة مختارة تدور يومياً في الودجت. */
export const DAILY_VERSES: DailyVerse[] = [
  { surah: 1, surahName: "الفاتحة", ayah: 1, text: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ" },
  { surah: 20, surahName: "طه", ayah: 114, text: "وَقُل رَّبِّ زِدْنِي عِلْمًا" },
  { surah: 94, surahName: "الشرح", ayah: 6, text: "إِنَّ مَعَ الْعُسْرِ يُسْرًا" },
  { surah: 73, surahName: "المزمل", ayah: 4, text: "وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا" },
  { surah: 2, surahName: "البقرة", ayah: 152, text: "فَاذْكُرُونِي أَذْكُرْكُمْ" },
  { surah: 112, surahName: "الإخلاص", ayah: 1, text: "قُلْ هُوَ اللَّهُ أَحَدٌ" },
  { surah: 20, surahName: "طه", ayah: 25, text: "رَبِّ اشْرَحْ لِي صَدْرِي" },
  { surah: 2, surahName: "البقرة", ayah: 153, text: "إِنَّ اللَّهَ مَعَ الصَّابِرِينَ" },
  { surah: 65, surahName: "الطلاق", ayah: 2, text: "وَمَن يَتَّقِ اللَّهَ يَجْعَل لَّهُ مَخْرَجًا" },
  { surah: 17, surahName: "الإسراء", ayah: 24, text: "وَقُل رَّبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا" },
  { surah: 2, surahName: "البقرة", ayah: 155, text: "وَبَشِّرِ الصَّابِرِينَ" },
  { surah: 2, surahName: "البقرة", ayah: 286, text: "لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا" },
  { surah: 1, surahName: "الفاتحة", ayah: 2, text: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ" },
  { surah: 2, surahName: "البقرة", ayah: 201, text: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً" },
  { surah: 4, surahName: "النساء", ayah: 59, text: "وَأَطِيعُوا اللَّهَ وَأَطِيعُوا الرَّسُولَ" },
];

/** آية اليوم — تتغيّر تلقائياً كل يوم. */
export function getDailyVerse(date: Date = new Date()): DailyVerse {
  const start = new Date(date.getFullYear(), 0, 0);
  const day = Math.floor((date.getTime() - start.getTime()) / 86400000);
  return DAILY_VERSES[Math.abs(day) % DAILY_VERSES.length];
}

export interface VerseAudioHandle {
  stop: () => void;
}

/**
 * يشغّل آية اليوم بصوت القارئ من ملف السورة.
 * يعتمد على توقيتات الآية إن وُجدت، وإلا يقدّر موضعها من مدة السورة. يرجع null إن تعذّر التحميل.
 */
export async function playDailyVerseAudio(verse: DailyVerse): Promise<VerseAudioHandle | null> {
  if (typeof Audio === "undefined") return null;
  try {
    const audio = new Audio();
    audio.preload = "auto";
    const urls = getSurahAudioCandidates(verse.surah);
    let loaded = false;
    for (const url of urls) {
      try {
        await new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            audio.removeEventListener("loadedmetadata", onOk);
            audio.removeEventListener("error", onErr);
            window.clearTimeout(timer);
          };
          const onOk = () => { cleanup(); resolve(); };
          const onErr = () => { cleanup(); reject(new Error("audio-error")); };
          const timer = window.setTimeout(() => { cleanup(); reject(new Error("audio-timeout")); }, 5000);
          audio.addEventListener("loadedmetadata", onOk);
          audio.addEventListener("error", onErr);
          audio.src = url;
          audio.load();
        });
        loaded = true;
        break;
      } catch {
        /* جرّب الرابط التالي */
      }
    }
    if (!loaded) return null;

    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    const timings = getSurahTimings(verse.surah);
    const teacher = timings?.teacher ?? [];
    let start = 0;
    let end = duration;
    if (teacher.length >= verse.ayah) {
      start = teacher[verse.ayah - 1] ?? 0;
      const next = teacher[verse.ayah];
      end = typeof next === "number" ? next : Math.min(duration || start + 20, start + 20);
    } else if (duration > 0) {
      const bounds = getAyahTimeBounds(verse.surah, duration, AYAH_COUNTS[verse.surah]);
      start = bounds[verse.ayah - 1] ?? 0;
      end = bounds[verse.ayah] ?? duration;
    } else {
      end = start + 20;
    }
    start = Math.max(0, start - 0.15);
    try { audio.currentTime = start; } catch { /* ignore */ }

    const onTime = () => {
      if (audio.currentTime >= end) {
        audio.pause();
      }
    };
    audio.addEventListener("timeupdate", onTime);
    void audio.play().catch(() => { /* المتصفح منع التشغيل التلقائي */ });
    return {
      stop: () => {
        audio.removeEventListener("timeupdate", onTime);
        try { audio.pause(); audio.currentTime = 0; } catch { /* ignore */ }
      },
    };
  } catch {
    return null;
  }
}

export interface WidgetData {
  childName: string;
  stars: number;
  streak: number;
  minutes: number;
  goal: number;
  progressPct: number;
  verse: DailyVerse;
  dateLabel: string;
  dhikr: DailyDhikr;
  plan: WidgetPlanData;
}

/** يجمع كل ما يعرضه الودجت من التخزين المحلي (بلا شبكة). */
export function getWidgetData(now: Date = new Date()): WidgetData {
  let childName = "";
  let stars = 0;
  let minutes = 0;
  let goal = 5;
  try {
    const profile = getProfile();
    childName = (profile.name || "").trim();
    stars = Number(profile.coins) || 0;
    goal = Number(profile.goalMinutes) > 0 ? Number(profile.goalMinutes) : 5;
    const progress = getProgress();
    minutes = Math.max(0, Math.round(Number(progress?.minutes) || 0));
  } catch {
    /* ignore */
  }
  let streak = 0;
  try {
    streak = getStreakDays();
  } catch {
    /* ignore */
  }
  const progressPct = Math.max(0, Math.min(100, Math.round((minutes / goal) * 100)));
  let dateLabel = "";
  try {
    dateLabel = now.toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long" });
  } catch {
    dateLabel = now.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
  }
  let dhikr = getDailyDhikr(now);
  try {
    dhikr = getDailyDhikr(now);
  } catch { /* ignore */ }
  let plan: WidgetPlanData = { surahName: "", tasks: [], done: 0, total: 0, complete: false };
  try {
    const daily = getDailyPlan();
    const prog = planProgress(daily);
    const tasks = daily.tasks.slice(0, 3).map((t) => ({
      id: t.id,
      title: t.title,
      minutes: t.minutes,
      done: isTaskDone(t.id, daily.profileId),
    }));
    plan = {
      surahName: daily.surahName,
      tasks,
      done: prog.done,
      total: prog.total,
      complete: prog.complete,
    };
  } catch { /* ignore */ }
  return {
    childName,
    stars,
    streak,
    minutes,
    goal,
    progressPct,
    verse: getDailyVerse(now),
    dateLabel,
    dhikr,
    plan,
  };
}

/** مفتاح التنقّل بين نافذة الودجت والنافذة الرئيسية. */
export const WIDGET_NAV_KEY = "mushaf:widgetNav";

/** أنواع الودجت المتاحة (يختارها المستخدم في الشاشة العائمة أو المعاينة). */
export type WidgetType = "verse" | "stats" | "plan" | "dhikr";

export interface WidgetTypeMeta {
  id: WidgetType;
  label: string;
  description: string;
}

export const WIDGET_TYPES: WidgetTypeMeta[] = [
  { id: "verse", label: "آية اليوم", description: "آية من القرآن الكريم تتغيّر كل يوم" },
  { id: "stats", label: "نجومي ووردي", description: "النجوم والسلسلة والتقدّم اليومي" },
  { id: "plan", label: "ورد اليوم", description: "مهام خطة اليوم وإنجازها" },
  { id: "dhikr", label: "ذكر اليوم", description: "ذكر قصير يتجدّد كل يوم" },
];

/** مفتاح نوع الودجت المختار (يُشارَك بين النافذة الرئيسية والنافذة العائمة). */
export const WIDGET_TYPE_KEY = "mushaf:widgetType";

/** ستة أشكال (ثيمات) للودجت يختار منها المستخدم. */
export type WidgetStyleId = "emerald" | "night" | "rose" | "ocean" | "sand" | "royal";

export interface WidgetStyleMeta {
  id: WidgetStyleId;
  label: string;
  bg: string;
  glow: string;
  chip: string;
  accent: string;
  ring: string;
  frame: string;
  pattern: string;
}

export const WIDGET_STYLES: WidgetStyleMeta[] = [
  {
    id: "emerald",
    label: "زمردي ذهبي",
    bg: "from-[#06604a] via-[#053b33] to-[#081321]",
    glow: "rgba(253, 230, 138, 0.28)",
    chip: "bg-amber-300/15 text-amber-200 border-amber-300/30",
    accent: "text-amber-200",
    ring: "#fcd34d",
    frame: "rounded-[2rem] border-2 border-amber-300/55",
    pattern: "radial-gradient(circle, #fde68a 1.1px, transparent 1.2px), radial-gradient(circle, #fde68a 0.9px, transparent 1px)",
  },
  {
    id: "night",
    label: "ليل النجوم",
    bg: "from-[#1e1b4b] via-[#111633] to-[#060912]",
    glow: "rgba(165, 180, 252, 0.25)",
    chip: "bg-indigo-300/15 text-indigo-100 border-indigo-300/30",
    accent: "text-indigo-200",
    ring: "#a5b4fc",
    frame: "rounded-[2.6rem] border-2 border-indigo-300/40",
    pattern: "radial-gradient(circle, #e0e7ff 1.4px, transparent 1.5px), radial-gradient(circle, #c7d2fe 0.8px, transparent 0.9px)",
  },
  {
    id: "rose",
    label: "وردي أنيق",
    bg: "from-[#831843] via-[#4c1d45] to-[#140b1a]",
    glow: "rgba(249, 168, 212, 0.25)",
    chip: "bg-pink-300/15 text-pink-100 border-pink-300/30",
    accent: "text-pink-200",
    ring: "#f9a8d4",
    frame: "rounded-[1.4rem] border-2 border-pink-300/45",
    pattern: "radial-gradient(circle, #fbcfe8 1.1px, transparent 1.2px)",
  },
  {
    id: "ocean",
    label: "أزرق المحيط",
    bg: "from-[#0c4a6e] via-[#0b2f4a] to-[#050b14]",
    glow: "rgba(125, 211, 252, 0.25)",
    chip: "bg-sky-300/15 text-sky-100 border-sky-300/30",
    accent: "text-sky-200",
    ring: "#7dd3fc",
    frame: "rounded-[2rem] border-2 border-sky-300/45",
    pattern: "radial-gradient(circle, #bae6fd 1px, transparent 1.1px)",
  },
  {
    id: "sand",
    label: "ذهبي دافئ",
    bg: "from-[#78350f] via-[#4a2508] to-[#140c03]",
    glow: "rgba(253, 186, 116, 0.28)",
    chip: "bg-orange-200/15 text-orange-100 border-orange-200/30",
    accent: "text-orange-200",
    ring: "#fdba74",
    frame: "rounded-[2.6rem] border-2 border-orange-300/45",
    pattern: "radial-gradient(circle, #fed7aa 1.1px, transparent 1.2px)",
  },
  {
    id: "royal",
    label: "بنفسجي ملكي",
    bg: "from-[#4c1d95] via-[#2e1065] to-[#0b1020]",
    glow: "rgba(216, 180, 254, 0.25)",
    chip: "bg-violet-300/15 text-violet-100 border-violet-300/30",
    accent: "text-violet-200",
    ring: "#c4b5fd",
    frame: "rounded-[1.4rem] border-2 border-violet-300/45",
    pattern: "radial-gradient(circle, #ddd6fe 1.1px, transparent 1.2px)",
  },
];

/** أحجام الودجت المتاحة بأبعاد الخلايا على الشاشة الرئيسية للهاتف. */
export type WidgetSizeId = "3x3" | "4x3" | "3x4" | "4x4" | "4x2" | "5x3";

export interface WidgetSizeMeta {
  id: WidgetSizeId;
  label: string;
  cols: number;
  rows: number;
}

export const WIDGET_SIZES: WidgetSizeMeta[] = [
  { id: "3x3", label: "3×3", cols: 3, rows: 3 },
  { id: "4x3", label: "4×3", cols: 4, rows: 3 },
  { id: "3x4", label: "3×4", cols: 3, rows: 4 },
  { id: "4x4", label: "4×4", cols: 4, rows: 4 },
  { id: "4x2", label: "4×2", cols: 4, rows: 2 },
  { id: "5x3", label: "5×3", cols: 5, rows: 3 },
];

export const WIDGET_STYLE_KEY = "mushaf:widgetStyle";
export const WIDGET_SIZE_KEY = "mushaf:widgetSize";

export function getWidgetStyle(): WidgetStyleId {
  try {
    const raw = localStorage.getItem(WIDGET_STYLE_KEY);
    if (raw && WIDGET_STYLES.some((s) => s.id === raw)) return raw as WidgetStyleId;
  } catch { /* ignore */ }
  return "emerald";
}

export function setWidgetStyle(style: WidgetStyleId): void {
  try { localStorage.setItem(WIDGET_STYLE_KEY, style); } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent("mushaf:widgetStyle", { detail: style })); } catch { /* ignore */ }
}

export function getWidgetSize(): WidgetSizeId {
  try {
    const raw = localStorage.getItem(WIDGET_SIZE_KEY);
    if (raw && WIDGET_SIZES.some((s) => s.id === raw)) return raw as WidgetSizeId;
  } catch { /* ignore */ }
  return "3x3";
}

export function setWidgetSize(size: WidgetSizeId): void {
  try { localStorage.setItem(WIDGET_SIZE_KEY, size); } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent("mushaf:widgetSize", { detail: size })); } catch { /* ignore */ }
}
/** مفتاح تفعيل الشاشة العائمة على الحاسوب. */
export const FLOATING_WIDGET_KEY = "mushaf:floatingWidgetEnabled";

export function getWidgetType(): WidgetType {
  try {
    const raw = localStorage.getItem(WIDGET_TYPE_KEY);
    if (raw === "verse" || raw === "stats" || raw === "plan" || raw === "dhikr") return raw;
  } catch { /* ignore */ }
  return "verse";
}

export function setWidgetType(type: WidgetType): void {
  try {
    localStorage.setItem(WIDGET_TYPE_KEY, type);
  } catch { /* ignore */ }
  try {
    window.dispatchEvent(new CustomEvent("mushaf:widgetType", { detail: type }));
  } catch { /* ignore */ }
  try {
    // إعلام النوافذ الأخرى (النافذة العائمة) عبر حدث التخزين
    localStorage.setItem("mushaf:widgetType_ping", String(Date.now()));
  } catch { /* ignore */ }
}

export function isFloatingWidgetEnabled(): boolean {
  try {
    return localStorage.getItem(FLOATING_WIDGET_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setFloatingWidgetEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(FLOATING_WIDGET_KEY, enabled ? "1" : "0");
  } catch { /* ignore */ }
}

/** أذكار قصيرة تدور يومياً في ودجت «ذكر اليوم». */
export interface DailyDhikr {
  text: string;
  hint: string;
}

export const DAILY_ADHKAR: DailyDhikr[] = [
  { text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ", hint: "كلمتان خفيفتان على اللسان" },
  { text: "لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ", hint: "خير ما نقول في يومنا" },
  { text: "اللَّهُ أَكْبَرُ كَبِيرًا وَالْحَمْدُ لِلَّهِ كَثِيرًا", hint: "ذكر يملأ الميزان" },
  { text: "أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ", hint: "مفتاح الفرج والرزق" },
  { text: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ", hint: "كنز من كنوز الجنة" },
  { text: "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ", hint: "من صلّى عليّ صلاة صلّى الله عليه عشراً" },
  { text: "رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ", hint: "دعاء البرّ بوالديك" },
  { text: "حَسْبِيَ اللَّهُ وَنِعْمَ الْوَكِيلُ", hint: "طمأنينة القلب" },
];

export function getDailyDhikr(date: Date = new Date()): DailyDhikr {
  const start = new Date(date.getFullYear(), 0, 0);
  const day = Math.floor((date.getTime() - start.getTime()) / 86400000);
  return DAILY_ADHKAR[Math.abs(day) % DAILY_ADHKAR.length];
}

export interface WidgetPlanTask {
  id: string;
  title: string;
  minutes: number;
  done: boolean;
}

export interface WidgetPlanData {
  surahName: string;
  tasks: WidgetPlanTask[];
  done: number;
  total: number;
  complete: boolean;
}
