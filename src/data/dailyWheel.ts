import { getActiveId, addCoins, isGamesLocked, getRemainingStudyMinutes, updateProfile } from "./kidsProfile";
import { logActivity } from "./activityLog";

export interface WheelSegment {
  id: number;
  label: string;
  sublabel: string;
  stars: number;
  title?: string;
  type: "stars" | "title" | "jackpot";
  color: string;
  textColor: string;
}

export const WHEEL_SEGMENTS: WheelSegment[] = [
  { id: 1, label: "50 نجمة", sublabel: "بركة التلاوة", stars: 50, type: "stars", color: "#F59E0B", textColor: "#FFFFFF" },
  { id: 2, label: "100 نجمة", sublabel: "همة متألقة", stars: 100, type: "stars", color: "#10B981", textColor: "#FFFFFF" },
  { id: 3, label: "قارئ اليوم المتميز", sublabel: "لقب + 100 ⭐", title: "قارئ اليوم المتميز", stars: 100, type: "title", color: "#6366F1", textColor: "#FFFFFF" },
  { id: 4, label: "250 نجمة", sublabel: "كنز الحفظ", stars: 250, type: "stars", color: "#EC4899", textColor: "#FFFFFF" },
  { id: 5, label: "فارس التلاوة والهمة", sublabel: "لقب + 150 ⭐", title: "فارس التلاوة والهمة", stars: 150, type: "title", color: "#8B5CF6", textColor: "#FFFFFF" },
  { id: 6, label: "500 نجمة ملكية", sublabel: "هدية الوقار", stars: 500, type: "stars", color: "#D97706", textColor: "#FFFFFF" },
  { id: 7, label: "نجم القرآن الساطع", sublabel: "لقب + 200 ⭐", title: "نجم القرآن الساطع", stars: 200, type: "title", color: "#065F46", textColor: "#FFFFFF" },
  { id: 8, label: "1000 نجمة!", sublabel: "💎 الجائزة الكبرى", stars: 1000, type: "jackpot", color: "#B45309", textColor: "#FEF08A" },
];

export function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ── مراقب منتصف الليل (Midnight Watcher) ──
// يستشعر تغير اليوم في الوقت الفعلي ويعيد ضبط العجلة والعدادات فور حلول اليوم الجديد
let lastObservedDate = getTodayStr();
let midnightTimer: any = null;

export function checkMidnightRollover(): boolean {
  const today = getTodayStr();
  if (today !== lastObservedDate) {
    lastObservedDate = today;
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mushaf:day_changed", { detail: { date: today } }));
      window.dispatchEvent(new Event("mushaf:wheel_spun"));
      window.dispatchEvent(new Event("mushaf:activeprofile"));
      window.dispatchEvent(new Event("mushaf:coins"));
      window.dispatchEvent(new Event("mushaf:reading_progress"));
    }
    scheduleNextMidnight();
    return true;
  }
  return false;
}

function scheduleNextMidnight(): void {
  if (typeof window === "undefined") return;
  if (midnightTimer) clearTimeout(midnightTimer);
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  const ms = Math.max(1000, nextMidnight.getTime() - now.getTime());
  midnightTimer = setTimeout(() => {
    checkMidnightRollover();
  }, ms);
}

// تشغيل مراقب منتصف الليل فوراً في بيئة المتصفح
if (typeof window !== "undefined") {
  scheduleNextMidnight();
  // فحص دوري كل 20 ثانية كأمان إضافي في حالة تعليق الجهاز أو السكون
  setInterval(() => {
    checkMidnightRollover();
  }, 20000);

  // فحص فوري عند إعادة تشغيل الشاشة أو رجوع التركيز للتطبيق
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkMidnightRollover();
  });
  window.addEventListener("focus", () => checkMidnightRollover());
}

export function getWheelStorageKey(profileId?: string): string {
  checkMidnightRollover();
  const id = profileId || getActiveId() || "default";
  return `mushaf:dailyWheel:${getTodayStr()}:${id}`;
}

export function hasSpunWheelToday(profileId?: string): boolean {
  if (typeof window === "undefined") return false;
  checkMidnightRollover();
  try {
    return localStorage.getItem(getWheelStorageKey(profileId)) !== null;
  } catch {
    return false;
  }
}

export function getTodayWheelPrize(profileId?: string): WheelSegment | null {
  if (typeof window === "undefined") return null;
  checkMidnightRollover();
  try {
    const data = localStorage.getItem(getWheelStorageKey(profileId));
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

export function canSpinWheelNow(): { canSpin: boolean; reason?: "locked_by_study" | "already_spun" | "ready"; remainingMinutes?: number } {
  checkMidnightRollover();
  if (hasSpunWheelToday()) {
    return { canSpin: false, reason: "already_spun" };
  }
  if (isGamesLocked()) {
    return { canSpin: false, reason: "locked_by_study", remainingMinutes: getRemainingStudyMinutes() };
  }
  return { canSpin: true, reason: "ready" };
}

export function claimWheelPrize(prize: WheelSegment): void {
  const id = getActiveId();
  if (!id) return;
  try {
    localStorage.setItem(getWheelStorageKey(id), JSON.stringify(prize));
  } catch {
    /* ignore storage error */
  }

  // إضافة النجوم المحصودة
  if (prize.stars > 0) {
    addCoins(prize.stars);
    logActivity("stars", prize.stars, id);
  }

  // منح اللقب التشجيعي اليومي إن وجد
  if (prize.title) {
    updateProfile(id, { honoraryTitle: prize.title });
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("mushaf:coins"));
    window.dispatchEvent(new Event("mushaf:activeprofile"));
    window.dispatchEvent(new Event("mushaf:wheel_spun"));
  }
}
