/**
 * بيانات ودجت «آية اليوم» — مشتركة بين واجهة الودجت داخل التطبيق
 * والودجت الأصلية على أنظمة التشغيل.
 */
import { getProfile, getProgress } from "@/data/kidsProfile";
import { getStreakDays } from "@/data/dailyRewards";
import { getDailyPlan, planProgress, isTaskDone } from "@/data/dailyPlan";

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
