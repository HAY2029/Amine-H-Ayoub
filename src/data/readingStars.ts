import { addCoins, getActiveId } from "./kidsProfile";
import { calculateStreak } from "./kidsBadges";

/** النجوم الأساسية لكل دقيقة استماع/قراءة. */
export const READING_STARS_PER_MINUTE = 2;

const CARRY_PREFIX = "mushaf:readingStarsCarry:v1";

const carryKey = (id: string) => `${CARRY_PREFIX}:${id}`;

/** مضاعف سرّي يزيد مع أيام الالتزام المتتالية (حتى 2x عند 10 أيام). */
function streakMultiplier(): number {
  try {
    const streak = calculateStreak().currentStreak || 0;
    return 1 + Math.min(Math.max(streak, 0), 10) * 0.1;
  } catch {
    return 1;
  }
}

/**
 * يمنح نجوم القراءة/الاستماع بدقة حسب الثواني الفعلية، بلا فقدان أي جزء.
 * الجزء المتبقي يُحفظ للدفعة القادمة، والمكافأة الإضافية لسلسلة الأيام سرّية بلا رسالة.
 */
export function awardReadingStars(elapsedSeconds: number): number {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 0;
  const id = getActiveId();
  if (!id) return 0;

  let carry = 0;
  try {
    const raw = localStorage.getItem(carryKey(id));
    carry = raw ? Number(raw) : 0;
    if (!Number.isFinite(carry) || carry < 0) carry = 0;
  } catch {
    carry = 0;
  }

  const total = carry + elapsedSeconds * streakMultiplier();
  const stars = Math.floor((total / 60) * READING_STARS_PER_MINUTE);
  const remainder = total - (stars * 60) / READING_STARS_PER_MINUTE;

  try {
    localStorage.setItem(carryKey(id), String(remainder));
  } catch {
    /* ignore */
  }

  if (stars > 0) addCoins(stars);
  return stars;
}
