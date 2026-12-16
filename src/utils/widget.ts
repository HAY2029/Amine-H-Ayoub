/**
 * بيانات ودجت «آية اليوم» — مشتركة بين واجهة الودجت داخل التطبيق
 * والودجت الأصلية على أنظمة التشغيل.
 */
import { getProfile, getProgress } from "@/data/kidsProfile";
import { getStreakDays } from "@/data/dailyRewards";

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
  return {
    childName,
    stars,
    streak,
    minutes,
    goal,
    progressPct,
    verse: getDailyVerse(now),
    dateLabel,
  };
}

/** مفتاح التنقّل بين نافذة الودجت والنافذة الرئيسية. */
export const WIDGET_NAV_KEY = "mushaf:widgetNav";
