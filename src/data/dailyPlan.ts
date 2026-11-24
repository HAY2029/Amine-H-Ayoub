/**
 * مولّد «خطة اليوم» — ٢–٤ مهام قصيرة (٥–٨ دقائق) تُبنى من معطيات موجودة أصلاً:
 * عمر الطفل (birthDate/profileAge)، وقت اللعب المسموح (kidsSchedule)، السورة
 * الحالية وما تبقّى منها، وآيات محرّك الإتقان المستحقّة للمراجعة.
 *
 * لا شبكة ولا خدمة خارجية: كل شيء من التخزين المحلي، فالخطة تعمل أوفلاين.
 */
import { getActiveId, getProfile, profileAge } from "./kidsProfile";
import { getKidsSchedule, isTimeAllowed } from "./kidsSchedule";
import { getAllSurahs, getSurahAyahCount } from "./quranData";
import { boostAyahs, dueAyahs, masterySummary, parseAyahKey } from "./mastery";
import { dayKey } from "./activityLog";

export type PlanTaskKind = "listen" | "review" | "game" | "record";

export interface PlanTask {
  id: string;
  kind: PlanTaskKind;
  title: string;
  hint: string;
  minutes: number;
  surah: number;
  fromAyah: number;
  toAyah: number;
  /** مُعرّف اللعبة المقترحة (game) — يُفتح من صفحة الألعاب. */
  gameEngine?: string;
}

export interface DailyPlan {
  date: string;
  profileId: string;
  tasks: PlanTask[];
  totalMinutes: number;
  surah: number;
  surahName: string;
  remainingAyahs: number;
  mastered: number;
  totalAyahs: number;
  /** تنبيه جدول اللعب (إن كان مقفلاً الآن). */
  scheduleNote: string | null;
  generatedAt: string;
}

const PLAN_KEY = (id: string) => `mushaf:dailyPlan:v1:p:${id}`;
const DONE_KEY = (id: string) => `mushaf:planDone:v1:p:${id}`;

const FALLBACK_START_SURAH = 78; // النبأ — أول جزء عمّ

const nameOf = (n: number) => getAllSurahs().find((s) => s.number === n)?.name ?? `سورة ${n}`;

const along = (a: number, b: number) => (a === b ? `الآية ${a}` : `الآيات ${a}–${b}`);

/** ما سمعه الطفل فعلاً (من مشغّل التلاوة) لسورة معيّنة. */
function listenedAyahs(surah: number): Set<number> {
  const out = new Set<number>();
  if (typeof localStorage === "undefined") return out;
  try {
    const raw = localStorage.getItem("quran-progress");
    if (!raw) return out;
    const parsed = JSON.parse(raw) as { listenedAyahs?: Record<string, number[]> };
    for (const n of parsed.listenedAyahs?.[String(surah)] ?? []) out.add(n);
  } catch {
    /* ignore */
  }
  return out;
}

/** الآيات غير المبدوءة بعد في السورة الحالية (الأولى أولاً). */
function freshAyahs(surah: number, limit: number): number[] {
  const total = getSurahAyahCount(surah);
  const heard = listenedAyahs(surah);
  const result: number[] = [];
  for (let n = 1; n <= total && result.length < limit; n++) {
    if (!heard.has(n)) result.push(n);
  }
  return result;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** ميزانية الدقائق: من نافذة الجدول إن كان مفعّلاً، وإلا من هدف الطفل اليومي. */
function minutesBudget(): { budget: number; scheduleNote: string | null } {
  const schedule = getKidsSchedule();
  if (!schedule.enabled) {
    const goal = getProfile().goalMinutes || 5;
    return { budget: clamp(Math.round(goal), 5, 8), scheduleNote: null };
  }
  const [sh, sm] = schedule.startTime.split(":").map(Number);
  const [eh, em] = schedule.endTime.split(":").map(Number);
  const windowMinutes = eh * 60 + em - (sh * 60 + sm);
  const allowed = isTimeAllowed();
  return {
    budget: clamp(Math.round(windowMinutes || 5), 5, 8),
    scheduleNote: allowed.allowed ? null : allowed.reason ?? null,
  };
}

function buildTasks(surah: number, age: number, budget: number): PlanTask[] {
  const tasks: PlanTask[] = [];
  const total = getSurahAyahCount(surah);
  const next = freshAyahs(surah, age < 8 ? 2 : 3);

  if (next.length > 0) {
    tasks.push({
      id: `listen-${surah}-${next[0]}`,
      kind: "listen",
      title: `استمع إلى سورة ${nameOf(surah)}`,
      hint: `${along(next[0], next[next.length - 1])} · استمع مرتين وركّز على آخر كل آية`,
      minutes: 3,
      surah,
      fromAyah: next[0],
      toAyah: next[next.length - 1],
    });
  }

  // المراجعة: توصية الوالد أولاً ثم ما استحقّه المحرّك.
  const boost = boostAyahs();
  const due = dueAyahs(undefined, 6);
  const review = boost.length > 0 ? boost.slice(0, 3) : due.slice(0, 3);
  if (review.length > 0) {
    const first = review[0];
    const sameSurah = review.filter((r) => r.surah === first.surah);
    const from = Math.min(...sameSurah.map((r) => r.ayah));
    const to = Math.max(...sameSurah.map((r) => r.ayah));
    tasks.push({
      id: `review-${first.surah}-${from}-${to}`,
      kind: "review",
      title: boost.length > 0 ? "راجع ما أوصى به والدك" : "راجع آيات الأمس",
      hint: `${along(from, to)} من سورة ${nameOf(first.surah)} · المراجعة تثبّت الحفظ`,
      minutes: 2,
      surah: first.surah,
      fromAyah: from,
      toAyah: to,
    });
  }

  // اللعبة تُختار من مستوى الطفل وحاجته: تصحيح النطق للصغار، والاختبار للكبار.
  const game =
    age < 7
      ? { engine: "listenkids", title: "لعبة: اسمع وأكمِل", hint: "تسمع الآية ثم تُكمل كلمتها الناقصة" }
      : review.length > 0
        ? { engine: "ayahfinal", title: "لعبة: خاتمة الآية", hint: "تختبر بها الآيات التي راجعتها للتوّ" }
        : { engine: "missingword", title: "لعبة: الكلمة الناقصة", hint: "تختبر بها الآيات التي سمعتها اليوم" };

  tasks.push({
    id: `game-${game.engine}-${surah}`,
    kind: "game",
    title: game.title,
    hint: game.hint,
    minutes: 3,
    surah,
    fromAyah: next[0] ?? 1,
    toAyah: next[next.length - 1] ?? total,
    gameEngine: game.engine,
  });

  // إن كانت السورة مكتملة السمع، نُغلق الخطة بأداء صوتي بدل سماع جديد.
  if (next.length === 0) {
    tasks.push({
      id: `record-${surah}`,
      kind: "record",
      title: `سجّل صوتك في سورة ${nameOf(surah)}`,
      hint: "اقرأها بصوتك ليتحقّق التطبيق من حفظك",
      minutes: 2,
      surah,
      fromAyah: 1,
      toAyah: total,
    });
  }

  // توزيع الدقائق على الميزانية المطلوبة (٥–٨ دقائق) بلا كسور.
  const count = tasks.length;
  const base = Math.floor(budget / count);
  let remainder = budget - base * count;
  return tasks.map((t) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    return { ...t, minutes: base + extra };
  });
}

function persist(plan: DailyPlan): void {
  try {
    localStorage.setItem(PLAN_KEY(plan.profileId), JSON.stringify(plan));
  } catch {
    /* ignore */
  }
}

/** خطة اليوم: تُولَّد مرة واحدة كل يوم لكل طفل ثم تُقرأ كما هي. */
export function getDailyPlan(profileId?: string, regenerate = false): DailyPlan {
  const id = profileId || getActiveId() || "default";
  const profile = getProfile();
  if (!regenerate && typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(PLAN_KEY(id));
      if (raw) {
        const cached = JSON.parse(raw) as DailyPlan;
        if (cached?.date === dayKey() && Array.isArray(cached.tasks)) {
          // المهام نفسها ثابتة خلال اليوم، لكن أرقام الإتقان تتحدّث مع كل لعبة/استماع.
          const summary = masterySummary(id);
          const heard = listenedAyahs(cached.surah).size;
          const fresh: DailyPlan = {
            ...cached,
            mastered: summary.mastered,
            totalAyahs: summary.total,
            remainingAyahs: Math.max(0, getSurahAyahCount(cached.surah) - heard),
          };
          persist(fresh);
          return fresh;
        }
      }
    } catch {
      /* ignore */
    }
  }

  const age = profileAge(profile);
  const surah = profile.currentSurah && profile.currentSurah > 0 ? profile.currentSurah : FALLBACK_START_SURAH;
  const total = getSurahAyahCount(surah);
  const heard = listenedAyahs(surah).size;
  const { budget, scheduleNote } = minutesBudget();
  const maxTasks = age < 7 ? 2 : age < 10 ? 3 : 4;
  const tasks = buildTasks(surah, age, budget).slice(0, maxTasks);
  const summary = masterySummary(id);

  const plan: DailyPlan = {
    date: dayKey(),
    profileId: id,
    tasks,
    totalMinutes: tasks.reduce((sum, t) => sum + t.minutes, 0),
    surah,
    surahName: nameOf(surah),
    remainingAyahs: Math.max(0, total - heard),
    mastered: summary.mastered,
    totalAyahs: summary.total,
    scheduleNote,
    generatedAt: new Date().toISOString(),
  };
  persist(plan);
  return plan;
}

/** يُعيد توليد خطة اليوم بنفس مدخلات اللحظة (زرّ «خطة أخرى»). */
export const regenerateDailyPlan = (profileId?: string): DailyPlan => getDailyPlan(profileId, true);

interface DoneState {
  date: string;
  ids: string[];
}

function readDone(profileId: string): DoneState {
  if (typeof localStorage === "undefined") return { date: dayKey(), ids: [] };
  try {
    const raw = localStorage.getItem(DONE_KEY(profileId));
    const parsed = raw ? (JSON.parse(raw) as DoneState) : null;
    if (parsed?.date === dayKey() && Array.isArray(parsed.ids)) return parsed;
  } catch {
    /* ignore */
  }
  return { date: dayKey(), ids: [] };
}

export function isTaskDone(taskId: string, profileId?: string): boolean {
  const id = profileId || getActiveId() || "default";
  return readDone(id).ids.includes(taskId);
}

export function markTaskDone(taskId: string, profileId?: string): void {
  const id = profileId || getActiveId() || "default";
  const state = readDone(id);
  if (state.ids.includes(taskId)) return;
  const next: DoneState = { date: state.date, ids: [...state.ids, taskId] };
  try {
    localStorage.setItem(DONE_KEY(id), JSON.stringify(next));
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:plan"));
}

export function clearTaskDone(taskId: string, profileId?: string): void {
  const id = profileId || getActiveId() || "default";
  const state = readDone(id);
  const next: DoneState = { date: state.date, ids: state.ids.filter((x) => x !== taskId) };
  try {
    localStorage.setItem(DONE_KEY(id), JSON.stringify(next));
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:plan"));
}

/** ملخّص إنجاز خطة اليوم — للشريط العلوي والاحتفال عند الإكمال. */
export function planProgress(plan: DailyPlan): { done: number; total: number; complete: boolean } {
  const done = plan.tasks.filter((t) => isTaskDone(t.id, plan.profileId)).length;
  return { done, total: plan.tasks.length, complete: plan.tasks.length > 0 && done === plan.tasks.length };
}

/** هل الآية مبدوءة في المحرّك (لعرض علامة الإتقان داخل الخطة لاحقاً). */
export const isAyahTracked = (surah: number, ayah: number): boolean =>
  parseAyahKey(`${surah}:${ayah}`) !== null;
