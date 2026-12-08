import {
  getActiveId,
  ensureDefaultProfiles,
  getProfile,
  addCoins,
  isGamesLocked,
  getRemainingStudyMinutes,
  ownItem,
  unlockItem,
  SHOP_FRAMES,
  SHOP_AVATARS,
  type ShopItem,
} from "./kidsProfile";

export interface WheelSegment {
  id: number;
  label: string;
  sublabel: string;
  stars: number;
  weight: number;
  type: "stars" | "jackpot" | "frame" | "avatar";
  color: string;
  textColor: string;
}

/**
 * فتح العجلة اليومية مؤقتاً للاختبار والتجربة المباشرة مع إضافة الجوائز الفعلية للحساب.
 * (عند التفعيل الكامل لقفل اليوم الواحد والورد يُضبط إلى false).
 */
export const WHEEL_OPEN_FOR_TESTING = true;

/** توزيع قطاعات العجلة اليومية (90 للنجوم و10 للإطارات والشخصيات داخلياً). */
export const WHEEL_SEGMENTS: WheelSegment[] = [
  { id: 1, label: "50 نجمة", sublabel: "بركة التلاوة", stars: 50, weight: 22, type: "stars", color: "#F59E0B", textColor: "#FFFFFF" },
  { id: 2, label: "100 نجمة", sublabel: "همة متألقة", stars: 100, weight: 22, type: "stars", color: "#10B981", textColor: "#FFFFFF" },
  { id: 3, label: "إطار ملكي!", sublabel: "هدية من المتجر", stars: 250, weight: 5, type: "frame", color: "#6366F1", textColor: "#FFFFFF" },
  { id: 4, label: "200 نجمة", sublabel: "كنز الحفظ", stars: 200, weight: 18, type: "stars", color: "#EC4899", textColor: "#FFFFFF" },
  { id: 5, label: "350 نجمة", sublabel: "رفعة وتفوق", stars: 350, weight: 13, type: "stars", color: "#8B5CF6", textColor: "#FFFFFF" },
  { id: 6, label: "صورة نادرة!", sublabel: "شخصية من المتجر", stars: 250, weight: 5, type: "avatar", color: "#0D9488", textColor: "#FFFFFF" },
  { id: 7, label: "500 نجمة", sublabel: "هدية الوقار", stars: 500, weight: 10, type: "stars", color: "#D97706", textColor: "#FFFFFF" },
  { id: 8, label: "1000 نجمة!", sublabel: "الجائزة الكبرى", stars: 1000, weight: 5, type: "jackpot", color: "#B45309", textColor: "#FEF08A" },
];

/** بذرة ثابتة (hash) — تضمن اختياراً يومياً واحداً لكل ملف طفل وقطاع. */
function dailySeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * جوائز اليوم لكل قطاع: الصورة/العنصر الفعلي الذي سيُمنح عند الوقوف عليه.
 * يتغيّر تلقائياً كل يوم (حسب التاريخ) ولكل ملف طفل على حدة، ويفضّل العناصر غير المملوكة.
 */
export function getDailyWheelItems(profileId?: string, dateStr: string = getTodayStr()): Record<number, ShopItem> {
  const prof = getProfile();
  const seedBase = `${dateStr}:${profileId || getActiveId() || "default"}:${prof.gender || "boy"}`;
  const result: Record<number, ShopItem> = {};

  // رقم اليوم منذ epoch: كل يوم يزيد الاختيار خطوة واحدة، فالصورة تتبدل يومياً مضموناً.
  const dayNumber = Math.floor(new Date(`${dateStr}T00:00:00`).getTime() / 86400000) || 0;
  const pickDaily = (pool: ShopItem[], kind: "frame" | "avatar", segId: number): ShopItem =>
    pool[(dayNumber + (dailySeed(`${seedBase}:${segId}:${kind}`) % pool.length)) % pool.length];

  WHEEL_SEGMENTS.forEach((seg) => {
    if (seg.type === "frame") {
      const paid = SHOP_FRAMES.filter((f) => f.cost > 0);
      const unowned = paid.filter((f) => !ownItem(f.id));
      const pool = unowned.length > 0 ? unowned : paid;
      if (pool.length > 0) result[seg.id] = pickDaily(pool, "frame", seg.id);
    } else if (seg.type === "avatar") {
      const genderPool = SHOP_AVATARS.filter((a) =>
        prof.gender === "girl" ? a.value.includes("girl") : a.value.includes("boy")
      );
      const paid = (genderPool.length > 0 ? genderPool : SHOP_AVATARS).filter((a) => a.cost > 0);
      const unowned = paid.filter((a) => !ownItem(a.id));
      const pool = unowned.length > 0 ? unowned : paid;
      if (pool.length > 0) result[seg.id] = pickDaily(pool, "avatar", seg.id);
    }
  });

  return result;
}

/** اختيار قطاع العجلة حسب الأوزان المعتمدة. */
export function pickWeightedWheelSegment(): { index: number; segment: WheelSegment } {
  const totalWeight = WHEEL_SEGMENTS.reduce((sum, s) => sum + s.weight, 0);
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < WHEEL_SEGMENTS.length; i++) {
    roll -= WHEEL_SEGMENTS[i].weight;
    if (roll <= 0) {
      return { index: i, segment: WHEEL_SEGMENTS[i] };
    }
  }
  return { index: 0, segment: WHEEL_SEGMENTS[0] };
}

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
  // فحص احتياطي خفيف كل 5 دقائق فقط أثناء نشاط التطبيق (لأن المراقب الدقيق وvisibilitychange يعملان فورياً)
  setInterval(() => {
    if (!document.hidden) checkMidnightRollover();
  }, 5 * 60 * 1000);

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
  if (typeof window === "undefined" || WHEEL_OPEN_FOR_TESTING) return false;
  checkMidnightRollover();
  try {
    return localStorage.getItem(getWheelStorageKey(profileId)) !== null;
  } catch {
    return false;
  }
}

export function getWheelSeenKey(profileId?: string): string {
  const id = profileId || getActiveId() || "default";
  return `mushaf:wheelSeen:${getTodayStr()}:${id}`;
}

/** هل فتح الطفل العجلة اليوم؟ تُستخدم لإخفاء شارة «جاهزة» بعد الاستخدام. */
export function hasSeenWheelToday(profileId?: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(getWheelSeenKey(profileId)) !== null;
  } catch {
    return false;
  }
}

export function markWheelSeenToday(profileId?: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getWheelSeenKey(profileId), "1");
    window.dispatchEvent(new Event("mushaf:wheel_spun"));
  } catch {
    /* ignore storage error */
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
  if (WHEEL_OPEN_FOR_TESTING) {
    return { canSpin: true, reason: "ready" };
  }
  if (hasSpunWheelToday()) {
    return { canSpin: false, reason: "already_spun" };
  }
  if (isGamesLocked()) {
    return { canSpin: false, reason: "locked_by_study", remainingMinutes: getRemainingStudyMinutes() };
  }
  return { canSpin: true, reason: "ready" };
}

export interface ClaimedWheelResult {
  rewardItem?: ShopItem;
  bonusStars: number;
}

export function previewRewardItemForSegment(prize: WheelSegment): ShopItem | undefined {
  // نفس العنصر المعروض على العجلة اليوم — فما يراه الطفل هو ما يحصل عليه فعلاً.
  const daily = getDailyWheelItems()[prize.id];
  if (daily) return daily;
  const prof = getProfile();
  if (prize.type === "frame") {
    const unowned = SHOP_FRAMES.filter((f) => f.cost > 0 && !ownItem(f.id));
    const pool = unowned.length > 0 ? unowned : SHOP_FRAMES.filter((f) => f.cost > 0);
    return pool[Math.floor(Math.random() * pool.length)];
  }
  if (prize.type === "avatar") {
    const genderPool = SHOP_AVATARS.filter((a) =>
      prof.gender === "girl" ? a.value.includes("girl") : a.value.includes("boy")
    );
    const basePool = genderPool.length > 0 ? genderPool : SHOP_AVATARS;
    const unowned = basePool.filter((a) => a.cost > 0 && !ownItem(a.id));
    const pool = unowned.length > 0 ? unowned : basePool.filter((a) => a.cost > 0);
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return undefined;
}

export function claimWheelPrize(prize: WheelSegment): ClaimedWheelResult {
  let id = getActiveId();
  if (!id) {
    ensureDefaultProfiles();
    id = getActiveId();
  }
  if (!id) return { bonusStars: 0 };

  try {
    localStorage.setItem(getWheelStorageKey(id), JSON.stringify(prize));
  } catch {
    /* ignore storage error */
  }

  let rewardItem: ShopItem | undefined;
  let bonusStars = prize.stars;

  if (prize.type === "frame" || prize.type === "avatar") {
    const candidate = previewRewardItemForSegment(prize);
    if (candidate && !ownItem(candidate.id)) {
      const unlocked = unlockItem(candidate.id, 0);
      if (unlocked) {
        rewardItem = candidate;
        bonusStars = 0;
      } else {
        bonusStars = prize.stars || 250;
      }
    } else {
      // إن كان يملك جميع العناصر المدفوعة بالفعل، تُمنح له نجوم تعويضية في حسابه
      bonusStars = prize.stars || 250;
    }
  }

  if (bonusStars > 0) {
    addCoins(bonusStars);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("mushaf:coins"));
    window.dispatchEvent(new Event("mushaf:activeprofile"));
    window.dispatchEvent(new Event("mushaf:wheel_spun"));
  }

  return { rewardItem, bonusStars };
}
