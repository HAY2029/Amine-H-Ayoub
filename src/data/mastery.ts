/**
 * محرّك إتقان الآيات — القلب الذي يحوّل «سمعتُ» إلى «أتقنتُ».
 *
 * المشكلة: `quran-progress` يسجّل الآيات المسموعة كأرقام فقط (سُمعت / لم تُسمع)،
 * فلا يعرف التطبيق ما رسخ في ذاكرة الطفل ولا متى يجب مراجعته. هنا لكل آية حالة
 * وموعد مراجعة، تُغذّى من الاستماع ومن نتائج الألعاب، ويُبنى عليها «تعلّم اليوم»
 * وتقرير الوالد الأسبوعي.
 *
 * كل شيء محلي (localStorage) ويعمل أوفلاين، والمفاتيح تُلتقط تلقائياً في النسخة
 * الاحتياطية لأنها لا تبدأ بأي بادئة مستثناة في kidsBackup.
 */
import { getActiveId, getProfiles } from "./kidsProfile";
import { getAllSurahs } from "./quranData";
import { dayKey } from "./activityLog";

export type MasteryState = "heard" | "recalled" | "mastered";

export interface AyahMastery {
  state: MasteryState;
  correct: number;
  wrong: number;
  streak: number;
  /** يوم المراجعة القادم YYYY-MM-DD */
  due: string;
  lastSeen: string;
  lastResult: "correct" | "wrong";
}

interface MasteryStore {
  v: 1;
  ayahs: Record<string, AyahMastery>;
  /** آيات أوصى الوالد بمراجعتها غداً. */
  boost: Record<string, string>;
}

const KEY_BASE = "mushaf:mastery:v1";
const KEY = (profileId: string) => `${KEY_BASE}:p:${profileId}`;

/** الجزء الأخير (عمّ) — منه يُحسب شريط التقدّم. */
export const JUZ_AMMA_FROM = 78;
export const JUZ_AMMA_TO = 114;

const EMPTY_STORE: MasteryStore = { v: 1, ayahs: {}, boost: {} };

const ayahKey = (surah: number, ayah: number) => `${surah}:${ayah}`;

export const parseAyahKey = (key: string): { surah: number; ayah: number } | null => {
  const [s, a] = key.split(":").map(Number);
  return Number.isFinite(s) && Number.isFinite(a) ? { surah: s, ayah: a } : null;
};

export const surahName = (surah: number): string =>
  getAllSurahs().find((s) => s.number === surah)?.name ?? `سورة ${surah}`;

const addDays = (days: number, from = new Date()): string => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  return dayKey(d);
};

/** معرّف الطفل الذي نعمل عليه: النشِط افتراضياً، أو ملف بعينه في لوحة الوالدين. */
const resolveId = (profileId?: string): string =>
  profileId || getActiveId() || getProfiles()[0]?.id || "default";

function readStore(profileId?: string): MasteryStore {
  if (typeof localStorage === "undefined") return { ...EMPTY_STORE };
  try {
    const raw = localStorage.getItem(KEY(resolveId(profileId)));
    if (!raw) return { ...EMPTY_STORE };
    const parsed = JSON.parse(raw) as Partial<MasteryStore> | null;
    if (!parsed || typeof parsed !== "object") return { ...EMPTY_STORE };
    return {
      v: 1,
      ayahs: parsed.ayahs && typeof parsed.ayahs === "object" ? parsed.ayahs : {},
      boost: parsed.boost && typeof parsed.boost === "object" ? parsed.boost : {},
    };
  } catch {
    return { ...EMPTY_STORE };
  }
}

function writeStore(store: MasteryStore, profileId?: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(KEY(resolveId(profileId)), JSON.stringify(store));
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:mastery"));
}

/** الحالة الحالية لآية (أو null إن لم تبدأ بعد). */
export function getAyahMastery(surah: number, ayah: number, profileId?: string): AyahMastery | null {
  return readStore(profileId).ayahs[ayahKey(surah, ayah)] ?? null;
}

/** يسجّل أن الآية سُمعت (من مشغّل التلاوة) — يبدأ عدّاد الإتقان دون أن يرفعه. */
export function markAyahHeard(surah: number, ayah: number, profileId?: string): void {
  const store = readStore(profileId);
  const key = ayahKey(surah, ayah);
  if (store.ayahs[key]) return; // لا نُنزل حالة آية أتقنها الطفل لمجرد إعادة السماع
  store.ayahs[key] = {
    state: "heard",
    correct: 0,
    wrong: 0,
    streak: 0,
    due: addDays(1),
    lastSeen: dayKey(),
    lastResult: "correct",
  };
  writeStore(store, profileId);
}

/**
 * نتيجة سؤال أو لعبة عن آية معيّنة.
 *
 * الصحيح يرفع الحالة: heard ← recalled بعد مرتين، recalled ← mastered بعد مرتين،
 * ثم تُبعد المراجعة (٧ ثم ٢١ يوماً) بدل تكرارها كل يوم.
 * الخطأ يُنزل الحالة درجة ويُعيد الآية إلى مراجعة الغد.
 */
export function recordAyahResult(
  surah: number,
  ayah: number,
  correct: boolean,
  profileId?: string,
): AyahMastery {
  const store = readStore(profileId);
  const key = ayahKey(surah, ayah);
  const prev = store.ayahs[key];
  const base: AyahMastery = prev ?? {
    state: "heard",
    correct: 0,
    wrong: 0,
    streak: 0,
    due: dayKey(),
    lastSeen: dayKey(),
    lastResult: "correct",
  };

  let next: AyahMastery;
  if (correct) {
    const streak = base.streak + 1;
    let state: MasteryState = base.state;
    if (base.state === "heard" && streak >= 2) state = "recalled";
    if (base.state === "recalled" && streak >= 2) state = "mastered";
    const interval = state === "mastered" ? (streak >= 5 ? 21 : 7) : state === "recalled" ? 3 : 1;
    next = {
      ...base,
      state,
      streak,
      correct: base.correct + 1,
      due: addDays(interval),
      lastSeen: dayKey(),
      lastResult: "correct",
    };
  } else {
    const state: MasteryState =
      base.state === "mastered" ? "recalled" : base.state === "recalled" ? "heard" : "heard";
    next = {
      ...base,
      state,
      streak: 0,
      wrong: base.wrong + 1,
      due: addDays(1),
      lastSeen: dayKey(),
      lastResult: "wrong",
    };
  }

  store.ayahs[key] = next;
  delete store.boost[key]; // أُجيب عنها، فلا حاجة لتوصية الغد
  writeStore(store, profileId);
  return next;
}

/** آيات حان وقت مراجعتها (موعدها اليوم أو قبله)، الأقدم أولاً. */
export function dueAyahs(profileId?: string, limit = 12): Array<{ surah: number; ayah: number; due: string }> {
  const today = dayKey();
  const store = readStore(profileId);
  return Object.entries(store.ayahs)
    .filter(([, m]) => m.due <= today)
    .map(([key, m]) => {
      const parsed = parseAyahKey(key);
      return parsed ? { ...parsed, due: m.due } : null;
    })
    .filter((x): x is { surah: number; ayah: number; due: string } => x !== null)
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, limit);
}

/** آيات أوصى الوالد بمراجعتها، وحان وقتها. */
export function boostAyahs(profileId?: string): Array<{ surah: number; ayah: number }> {
  const today = dayKey();
  const store = readStore(profileId);
  return Object.entries(store.boost)
    .filter(([, date]) => date <= today)
    .map(([key]) => parseAyahKey(key))
    .filter((x): x is { surah: number; ayah: number } => x !== null);
}

/** يضيف آيات إلى خطة الغد (زرّ «أضفها لخطة الغد» في تقرير الوالد). */
export function addAyahsToTomorrowPlan(
  ayahs: Array<{ surah: number; ayah: number }>,
  profileId?: string,
): number {
  const store = readStore(profileId);
  const tomorrow = addDays(1);
  let added = 0;
  for (const { surah, ayah } of ayahs) {
    const key = ayahKey(surah, ayah);
    if (store.boost[key] === tomorrow) continue;
    store.boost[key] = tomorrow;
    added += 1;
  }
  if (added > 0) writeStore(store, profileId);
  return added;
}

export interface MasterySummary {
  heard: number;
  recalled: number;
  mastered: number;
  total: number;
}

/** عدد الآيات في نطاق سور (افتراضياً جزء عمّ) وحالاتها. */
export function masterySummary(profileId?: string, from = JUZ_AMMA_FROM, to = JUZ_AMMA_TO): MasterySummary {
  const store = readStore(profileId);
  let total = 0;
  for (const s of getAllSurahs()) {
    if (s.number < from || s.number > to) continue;
    total += s.ayahCount ?? 0;
  }
  const summary: MasterySummary = { heard: 0, recalled: 0, mastered: 0, total };
  for (const [key, m] of Object.entries(store.ayahs)) {
    const parsed = parseAyahKey(key);
    if (!parsed || parsed.surah < from || parsed.surah > to) continue;
    summary[m.state] += 1;
  }
  return summary;
}

/** كم آية أتقنها الطفل فعلاً في نطاق (لشريط «أتقنت ١٢ من ٣٠»). */
export function masteredCount(profileId?: string, from = JUZ_AMMA_FROM, to = JUZ_AMMA_TO): number {
  return masterySummary(profileId, from, to).mastered;
}

export interface Struggle {
  surah: number;
  from: number;
  to: number;
  ayahs: Array<{ surah: number; ayah: number }>;
  text: string;
}

/**
 * تشخيص واحد واضح للوالد: أين يتعثّر الطفل الآن؟
 * نبحث عن أطول سلسلة آيات متتالية في السورة نفسها أخطأ فيها ولم يتقنها بعد.
 */
export function diagnoseStruggle(profileId?: string): Struggle | null {
  const store = readStore(profileId);
  const bySurah = new Map<number, number[]>();

  for (const [key, m] of Object.entries(store.ayahs)) {
    if (m.state === "mastered" || m.wrong <= 0) continue;
    const parsed = parseAyahKey(key);
    if (!parsed) continue;
    const list = bySurah.get(parsed.surah) ?? [];
    list.push(parsed.ayah);
    bySurah.set(parsed.surah, list);
  }

  let best: number[] = [];
  let bestSurah = 0;
  for (const [surah, ayahs] of bySurah) {
    const sorted = [...new Set(ayahs)].sort((a, b) => a - b);
    let run: number[] = [];
    for (const n of sorted) {
      if (run.length === 0 || n === run[run.length - 1] + 1) run.push(n);
      else run = [n];
      if (run.length > best.length) {
        best = [...run];
        bestSurah = surah;
      }
    }
  }

  if (best.length === 0) return null;
  const from = best[0];
  const to = best[best.length - 1];
  const range = from === to ? `الآية ${from}` : `الآيات ${from}–${to}`;
  return {
    surah: bestSurah,
    from,
    to,
    ayahs: best.map((ayah) => ({ surah: bestSurah, ayah })),
    text: `يتعثّر في ${range} من سورة ${surahName(bestSurah)} — كرّرها معه مرتين`,
  };
}

/** عدد الآيات التي راجعها الطفل في آخر ٧ أيام (لتقرير الأسبوع). */
export function reviewedThisWeek(profileId?: string): number {
  const store = readStore(profileId);
  const start = addDays(-6);
  return Object.values(store.ayahs).filter((m) => m.lastSeen >= start).length;
}
