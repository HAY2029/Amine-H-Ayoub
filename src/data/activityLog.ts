/**
 * سجل نشاط يومي مؤرّخ لتقدّم الطفل.
 *
 * السبب: بيانات التقدّم الحالية (النجوم، الآيات المسموعة، السلسلة) بلا تواريخ،
 * فيستحيل معرفة «ماذا حدث الأسبوع الماضي» بأثر رجعي. هذا الملف يبني سجلاً صغيراً
 * بمفتاح لكل يوم (YYYY-MM-DD) لتغذية تقرير الوالدين الأسبوعي، ويحتفظ بستّين يوماً فقط.
 */

const LOG_KEY = "mushaf:activityLog:v1";
const KEEP_DAYS = 60;

/** مفتاح تخزين لكل طفل (سجل منفصل)، مع مفتاح قديم موحّد للملفات التي سبقت الفصل. */
const keyFor = (profileId?: string): string =>
  profileId ? `${LOG_KEY}:p:${profileId}` : LOG_KEY;

export interface DayActivity {
  minutes: number;
  ayahs: number;
  games: number;
  stars: number;
}

export interface DatedActivity extends DayActivity {
  date: string;
  weekday: string;
}

type ActivityBucket = Record<string, DayActivity>;

const EMPTY_DAY: DayActivity = { minutes: 0, ayahs: 0, games: 0, stars: 0 };

export type ActivityKind = keyof DayActivity;

const ARABIC_WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** مفتاح اليوم بالتوقيت المحلي (لا UTC) حتى يوافق يوم الطفل الحقيقي. */
export const dayKey = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

function readLog(profileId?: string): ActivityBucket {
  if (typeof localStorage === "undefined") return {};
  try {
    let raw = localStorage.getItem(keyFor(profileId));
    // ترحيل: إن لم يوجد سجل لهذا الطفل بعد، يُقرأ السجل القديم الموحّد
    if (!raw && profileId) raw = localStorage.getItem(LOG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as ActivityBucket;
  } catch {
    return {};
  }
}

function writeLog(log: ActivityBucket, profileId?: string): void {
  if (typeof localStorage === "undefined") return;
  // إبقاء آخر KEEP_DAYS يوماً مرتبةً تصاعدياً
  const keys = Object.keys(log).sort();
  const trimmed: ActivityBucket = {};
  for (const key of keys.slice(-KEEP_DAYS)) trimmed[key] = log[key];
  try {
    localStorage.setItem(keyFor(profileId), JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
}

/**
 * يسجّل نشاطاً في يوم اليوم — لملف الطفل النشِط عند تمرير معرّفه.
 * آمن للاستدعاء المتكرر: يزيد العدّاد فقط.
 * `amount` تسمح بتسجيل دفعة (مثل دقائق)، والقيمة الافتراضية ١.
 */
export function logActivity(kind: ActivityKind, amount = 1, profileId?: string): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  const log = readLog(profileId);
  const key = dayKey();
  const today = log[key] ?? { ...EMPTY_DAY };
  today[kind] = Math.max(0, Math.round((today[kind] + amount) * 100) / 100);
  log[key] = today;
  writeLog(log, profileId);
}

/** آخر `days` يوماً (بما فيها اليوم) مع تعبئة الأيام الفارغة بأصفار. */
export function getRecentActivity(days = 7, now = new Date(), profileId?: string): DatedActivity[] {
  const log = readLog(profileId);
  const result: DatedActivity[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = dayKey(date);
    const entry = log[key] ?? EMPTY_DAY;
    result.push({
      date: key,
      weekday: ARABIC_WEEKDAYS[date.getDay()],
      minutes: entry.minutes,
      ayahs: entry.ayahs,
      games: entry.games,
      stars: entry.stars,
    });
  }
  return result;
}

export interface WeeklySummary {
  days: DatedActivity[];
  totals: DayActivity;
  activeDays: number;
  bestDay: DatedActivity | null;
  /** نسبة نشاط الأسبوع مقارنة بالأسبوع الذي قبله (null إن لا بيانات سابقة). */
  changePercent: number | null;
}

export function summarizeWeek(now = new Date(), profileId?: string): WeeklySummary {
  const days = getRecentActivity(7, now, profileId);
  const previous = getRecentActivity(14, now, profileId).slice(0, 7);

  const totals = days.reduce<DayActivity>(
    (acc, day) => ({
      minutes: acc.minutes + day.minutes,
      ayahs: acc.ayahs + day.ayahs,
      games: acc.games + day.games,
      stars: acc.stars + day.stars,
    }),
    { ...EMPTY_DAY },
  );

  const activeDays = days.filter((day) => day.minutes > 0 || day.ayahs > 0 || day.games > 0).length;

  const bestDay = days.reduce<DatedActivity | null>((best, day) => {
    const score = day.minutes + day.ayahs + day.games;
    if (score <= 0) return best;
    if (!best) return day;
    const bestScore = best.minutes + best.ayahs + best.games;
    return score > bestScore ? day : best;
  }, null);

  const previousScore = previous.reduce((sum, day) => sum + day.minutes + day.ayahs + day.games, 0);
  const currentScore = totals.minutes + totals.ayahs + totals.games;
  const changePercent =
    previousScore > 0 ? Math.round(((currentScore - previousScore) / previousScore) * 100) : null;

  return { days, totals, activeDays, bestDay, changePercent };
}

/** نصّ جاهز للمشاركة (واتساب/نسخ) — بلا أي شبكة أو مكتبات خارجية. */
export function formatWeeklyReportText(childName?: string, profileId?: string): string {
  const { days, totals, activeDays, bestDay, changePercent } = summarizeWeek(new Date(), profileId);
  const lines: string[] = [];
  lines.push(`تقرير الأسبوع${childName ? ` — ${childName}` : ""}`);
  lines.push("");
  lines.push(`• أيام المتابعة: ${activeDays} من 7`);
  lines.push(`• وقت التلاوة: ${Math.round(totals.minutes)} دقيقة`);
  lines.push(`• آيات مسموعة: ${Math.round(totals.ayahs)}`);
  if (totals.games > 0) lines.push(`• ألعاب مكتملة: ${Math.round(totals.games)}`);
  lines.push(`• نجوم مكتسبة: ${Math.round(totals.stars)}`);
  if (bestDay) lines.push(`• أفضل يوم: ${bestDay.weekday} (${bestDay.date})`);
  if (changePercent !== null) {
    lines.push(`• مقارنة بالأسبوع السابق: ${changePercent >= 0 ? "+" : ""}${changePercent}%`);
  }
  lines.push("");
  for (const day of days) {
    const score = day.minutes > 0 || day.ayahs > 0;
    lines.push(`${score ? "[+]" : "[-]"} ${day.weekday}: ${Math.round(day.minutes)} د · ${Math.round(day.ayahs)} آية`);
  }
  return lines.join("\n");
}

/**
 * ملاحظة: دقائق التلاوة تُسجَّل الآن من مسار حفظ التقدّم نفسه
 * (addReadingMinutes في kidsProfile) وليس بعدّاد ظهور منفصل،
 * حتى يكون التقرير دقيقاً ولا يُحتسب الوقت مرّتين.
 */
