import { supabase, hasValidSupabaseKey } from "../lib/supabase";
import timingsDump from "./shading/timings-dump.json";
import segmentTimings from "./shading/segment-timings.json";
import localCorpus from "./localQuranCorpus.json";

/**
 * توقيتات الآيات اليدوية لكل سورة (بالثواني).
 *
 * البنية الكاملة (الموصى بها) لكل سورة:
 *   {
 *     teacher: [t0, t1, t2, ...],   // بداية كل آية في قسم المعلم
 *     kidsStart: number,            // (اختياري) ثانية بداية قسم الطفل في نفس الملف
 *     kids: [t0, t1, t2, ...],      // (اختياري) بداية كل آية في قسم الطفل (محسوبة من بداية الملف)
 *   }
 *
 * الصيغة المختصرة (للتوافق مع القديم): مصفوفة أرقام = توقيتات المعلم فقط.
 */

export interface AudioSegment {
  id: string;
  start: number;
  end: number;
  speaker: "teacher" | "kids";
  ayah?: number;
  label?: string;
}

export interface SurahTimings {
  teacher: number[];          // start time of each ayah during teacher recitation
  kidsStart?: number;         // start of kids section in the SAME file (if combined)
  kids?: number[];            // start time of each ayah during kids recitation
  segments?: AudioSegment[];  // (optional) custom audio segments with start/end bounds
  teacherAudioUrl?: string;   // uploaded teacher recording
  kidsAudioUrl?: string;      // uploaded kids recording
}

const dumpTimings = Object.fromEntries(
  Object.entries(timingsDump as unknown as Record<string, SurahTimings>).map(([k, v]) => [Number(k), v]),
);

type SegmentRange = [number, number];
interface SegmentAyahData {
  teacher: SegmentRange[];
  child?: SegmentRange[];
}
interface SegmentSurahData {
  basmala?: SegmentAyahData;
  ayahs: Record<string, SegmentAyahData>;
}

/**
 * توقيتات مقاطع ملفات «صوتي» (teacher_N.json / child_N.json):
 * teacher = ثانية بداية كل آية (أول جزء للآيات الطويلة)، وkids = نفسها لتلاوة الطفل،
 * وsegments = مقطع لكل آية بمتحدثها (مع البسملة كآية 0) لمزامنة التظليل مع الصوت.
 */
const segmentTimingsBySurah: Record<number, SurahTimings> = (() => {
  const out: Record<number, SurahTimings> = {};
  const source = ((segmentTimings as unknown as { surahs?: Record<string, SegmentSurahData> }).surahs) || {};
  for (const [key, data] of Object.entries(source)) {
    const surahNumber = Number(key);
    const ayahNums = Object.keys(data.ayahs || {}).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
    if (!Number.isFinite(surahNumber) || ayahNums.length === 0) continue;
    const teacher: number[] = [];
    const kids: number[] = [];
    const segments: AudioSegment[] = [];
    const pushSegments = (ayah: number, entry: SegmentAyahData | undefined) => {
      if (!entry) return;
      const tRanges = entry.teacher || [];
      const kRanges = entry.child || [];
      const label = ayah === 0 ? "البسملة" : `آية ${ayah}`;
      if (tRanges.length > 0) {
        segments.push({
          id: `seg_teacher_${surahNumber}_${ayah}`,
          start: tRanges[0][0],
          end: tRanges[tRanges.length - 1][1],
          speaker: "teacher",
          ayah,
          label,
        });
      }
      if (kRanges.length > 0) {
        segments.push({
          id: `seg_kids_${surahNumber}_${ayah}`,
          start: kRanges[0][0],
          end: kRanges[kRanges.length - 1][1],
          speaker: "kids",
          ayah,
          label,
        });
      }
    };
    pushSegments(0, data.basmala);
    ayahNums.forEach((ayah) => {
      const entry = data.ayahs[String(ayah)];
      const tRanges = entry?.teacher || [];
      const kRanges = entry?.child || [];
      if (tRanges.length > 0) teacher.push(tRanges[0][0]);
      if (kRanges.length > 0) kids.push(kRanges[0][0]);
      pushSegments(ayah, entry);
    });
    if (teacher.length === 0) continue;
    const built: SurahTimings = { teacher, segments };
    if (kids.length > 0) {
      built.kidsStart = kids[0];
      built.kids = kids;
    }
    out[surahNumber] = built;
  }
  return out;
})();

export const AYAH_TIMINGS: Record<number, SurahTimings | number[]> = {
  1: {
    teacher: [0, 5.5, 12.0, 18.0, 24.5, 31.0, 37.0],
    kidsStart: 43.0,
    kids: [43.0, 48.5, 55.0, 61.0, 67.5, 74.0, 80.0],
  },
  ...dumpTimings,
  ...segmentTimingsBySurah,
};


// === LocalStorage overrides (saved from /timings tool) ===
const TIMINGS_STORAGE_KEY = "mushaf:ayahTimings:v1";

const stripTransientBlobUrls = (entry: Partial<SurahTimings>): Partial<SurahTimings> => {
  const clean = { ...entry };
  if (clean.teacherAudioUrl?.startsWith("blob:")) delete clean.teacherAudioUrl;
  if (clean.kidsAudioUrl?.startsWith("blob:")) delete clean.kidsAudioUrl;
  return clean;
};

export const syncTimingsFromServer = async () => {
  if (typeof window === "undefined") return;
  
  // 1. مزامنة من ملفات السيرفر المحلي أولاً (الحاسوب)
  try {
    const res = await fetch("/api/save-timings", { cache: "no-store" });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && ct.includes("application/json")) {
      const localData = await res.json();
      if (localData && Object.keys(localData).length > 0) {
        const cur = getSavedTimings();
        const merged = { ...cur, ...localData };
        localStorage.setItem(TIMINGS_STORAGE_KEY, JSON.stringify(merged));
        window.dispatchEvent(new Event("mushaf:sync_complete"));
      }
    }
  } catch (err) {
    console.debug("Local timings fetch skipped:", err);
  }

  // 2. مزامنة من Supabase السحابي
  if (typeof navigator !== "undefined" && !navigator.onLine) return; // offline
  if (!hasValidSupabaseKey()) return; // skip sync when no valid API key
  try {
    const { data } = await supabase.from("store").select("value").eq("key", TIMINGS_STORAGE_KEY).maybeSingle();
    if (data && data.value) {
      const cur = getSavedTimings();
      const merged = { ...cur, ...data.value };
      localStorage.setItem(TIMINGS_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new Event("mushaf:sync_complete"));
    }
  } catch (e) {
    console.error("Supabase sync timings error:", e);
  }
};

export function getSavedTimings(): Record<number, SurahTimings> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(TIMINGS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

export async function saveSurahTimings(surahNumber: number, timings: Partial<SurahTimings>) {
  if (typeof window === "undefined") return;
  const sanitized = stripTransientBlobUrls(timings);
  const all = getSavedTimings();
  const prev = stripTransientBlobUrls(all[surahNumber] || { teacher: [] });
  all[surahNumber] = {
    teacher: [],
    ...prev,
    ...sanitized,
  };
  localStorage.setItem(TIMINGS_STORAGE_KEY, JSON.stringify(all));
  
  // 1. الحفظ في ملفات الحاسوب والمشروع عبر السيرفر المحلي
  try {
    await fetch("/api/save-timings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(all),
    });
  } catch (err) {
    console.debug("Local server timings save skipped:", err);
  }

  // 2. الحفظ في سيرفر Supabase السحابي
  try {
    await supabase.from("store").upsert({ key: TIMINGS_STORAGE_KEY, value: all });
  } catch (e) {
    console.error("Supabase save timings error:", e);
  }
}

export async function clearSavedSurahTimings(surahNumber: number) {
  if (typeof window === "undefined") return;
  const all = getSavedTimings();
  delete all[surahNumber];
  localStorage.setItem(TIMINGS_STORAGE_KEY, JSON.stringify(all));
  
  try {
    await supabase.from("store").upsert({ key: TIMINGS_STORAGE_KEY, value: all });
  } catch (e) {
    console.error("Supabase delete timings error:", e);
  }
}

import { surahs } from "./surahs";

export function getSurahAyahTotal(surahNumber: number): number {
  const s = surahs.find(item => item.number === surahNumber);
  return s?.ayahCount || AYAH_COUNTS[surahNumber] || 7;
}

/**
 * عدد آيات كل سورة بالترقيم القياسي للمصحف (1 = الفاتحة، 114 = الناس).
 * يُشتق من النص المخزَّن نفسه حتى لا ينحرف عن الترقيم القياسي الذي تستخدمه
 * التوقيتات ومربعات التظليل وروابط الصوت.
 */
export const AYAH_COUNTS: Record<number, number> = (() => {
  const map: Record<number, number> = {};
  for (const surah of localCorpus as Array<{ std?: number; ayahs?: unknown[] }>) {
    if (surah?.std && Array.isArray(surah.ayahs) && surah.ayahs.length > 0) {
      map[surah.std] = surah.ayahs.length;
    }
  }
  if (!map[1]) map[1] = 7; // الفاتحة
  return map;
})();

/** Normalize stored timings to the full SurahTimings shape. */
function normalize(entry: SurahTimings | number[] | undefined): SurahTimings | null {
  if (!entry) return null;
  if (Array.isArray(entry)) return { teacher: entry };
  return entry;
}

/** Resolve timings: prefer saved (LocalStorage) over hardcoded. */
function resolveTimings(surahNumber: number): SurahTimings | null {
  const saved = getSavedTimings()[surahNumber];
  if (saved && ((saved.teacher && saved.teacher.length > 0) || (saved.kids && saved.kids.length > 0) || (saved.segments && saved.segments.length > 0))) return saved;
  return normalize(AYAH_TIMINGS[surahNumber]);
}

/**
 * أوزان أطوال آيات السورة (رواية حفص) لتحسين التقدير الزمني عند غياب توقيتات يدوية.
 * الآية الطويلة تُعطى زمناً أكبر من القصيرة بدل القسمة المتساوية.
 */
const AYAH_LENGTHS: Record<number, number[]> = (() => {
  const map: Record<number, number[]> = {};
  for (const surah of localCorpus as Array<{ std?: number; ayahs?: Array<{ text?: string }> }>) {
    if (!surah?.std || !Array.isArray(surah.ayahs)) continue;
    map[surah.std] = surah.ayahs.map((a) => {
      const clean = (a?.text || "").replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08FF]/g, "");
      return Math.max(8, clean.length);
    });
  }
  return map;
})();

/**
 * حدود زمنية تراكمية لكل آية داخل ملف السورة (0 → duration).
 * تُستخدم كتقدير ذكي عندما لا توجد توقيتات مسجّلة، فيبقى التظليل ملاصقاً للآية المسموعة.
 */
export function getAyahTimeBounds(
  surahNumber: number,
  duration: number,
  ayahCount?: number,
): number[] {
  const total = Math.max(1, ayahCount || AYAH_COUNTS[surahNumber] || 1);
  const lengths = AYAH_LENGTHS[surahNumber];
  const weights = Array.from({ length: total }, (_, i) => {
    const len = lengths?.[i];
    return len && Number.isFinite(len) ? len : 1;
  });
  const sum = weights.reduce((a, b) => a + b, 0) || total;
  const bounds = [0];
  let acc = 0;
  for (const w of weights) {
    acc += w;
    bounds.push((acc / sum) * duration);
  }
  return bounds;
}

export function getSurahTimings(surahNumber: number): SurahTimings | null {
  return resolveTimings(surahNumber);
}

/** True if surah has any precise teacher timings. */
export function hasManualTimings(surahNumber: number): boolean {
  const t = resolveTimings(surahNumber);
  return !!t && t.teacher.length > 0;
}

/** True if surah has a combined teacher+kids file with split point defined. */
export function hasKidsSection(surahNumber: number): boolean {
  const t = resolveTimings(surahNumber);
  return !!t && typeof t.kidsStart === "number";
}

/**
 * Determine which speaker is active at a given time in the audio file.
 * Used when a single file contains teacher then kids.
 */
export function getSpeakerAtTime(surahNumber: number, currentTime: number): "teacher" | "kids" | null {
  const t = resolveTimings(surahNumber);
  if (!t || typeof t.kidsStart !== "number") return null;
  return currentTime >= t.kidsStart ? "kids" : "teacher";
}

/**
 * Compute the current ayah (1-based) at a given playback time.
 * Returns 0 if not determinable.
 */
export function getCurrentAyahAtTime(
  surahNumber: number,
  currentTime: number,
  audioDuration: number,
): { ayah: number; speaker: "teacher" | "kids" | null } {
  const total = getSurahAyahTotal(surahNumber);
  const t = resolveTimings(surahNumber);

  // Manual timings path
  if (t && t.teacher.length > 0) {
    const speaker = getSpeakerAtTime(surahNumber, currentTime);
    const list = speaker === "kids" && t.kids && t.kids.length > 0 ? t.kids : t.teacher;
    // find last index whose start <= currentTime
    let idx = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i] <= currentTime + 0.05) idx = i;
      else break;
    }
    return { ayah: Math.min(idx + 1, total), speaker };
  }

  // Fallback: linear estimation across the whole duration
  if (audioDuration > 0 && isFinite(audioDuration)) {
    const ayahDur = audioDuration / total;
    const est = Math.floor(currentTime / ayahDur) + 1;
    return { ayah: Math.min(Math.max(est, 1), total), speaker: null };
  }
  return { ayah: 0, speaker: null };
}

/** Get start time for a specific ayah (used when jumping). */
export function getAyahStartTime(
  surahNumber: number,
  ayahIndex: number,
  audioDuration: number,
  speaker: "teacher" | "kids" = "teacher",
): number {
  const t = resolveTimings(surahNumber);
  if (t) {
    const list = speaker === "kids" && t.kids ? t.kids : t.teacher;
    if (list[ayahIndex - 1] !== undefined) return list[ayahIndex - 1];
  }
  const total = getSurahAyahTotal(surahNumber);
  if (total <= 0 || !isFinite(audioDuration)) return 0;
  return (audioDuration / total) * (ayahIndex - 1);
}
