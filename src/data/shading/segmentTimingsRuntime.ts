import { AYAH_COORDINATES, type AyahBox, type AyahPart } from "../ayahCoordinates";
import segmentTimings from "./segment-timings.json";

type SegmentRange = [number, number];
interface SegmentAyahTiming {
  teacher: SegmentRange[];
  child?: SegmentRange[];
}
interface SegmentSurahTiming {
  basmala?: SegmentAyahTiming;
  ayahs: Record<string, SegmentAyahTiming>;
}

const SEGMENT_TIMINGS = ((segmentTimings as unknown as { surahs?: Record<string, SegmentSurahTiming> }).surahs) || {};

/**
 * دمج توقيتات مقاطع «صوتي» في مربع تظليل:
 * audioStart/audioEnd لتلاوة المعلم، kidsStart/kidsEnd لتلاوة الطفل،
 * و parts للآيات الطويلة (معلم1 ← طفل1 ← معلم2 ← طفل2).
 * مربع البسملة (ayah = 0) يأخذ توقيت البسملة.
 */
export const withSegmentTimings = (box: AyahBox): AyahBox => {
  const surahTiming = SEGMENT_TIMINGS[String(box.surah)];
  if (!surahTiming) return box;
  const timing = box.ayah === 0 ? surahTiming.basmala : surahTiming.ayahs[String(box.ayah)];
  if (!timing || !Array.isArray(timing.teacher) || timing.teacher.length === 0) return box;
  const teacherRanges = timing.teacher;
  const childRanges = timing.child || [];
  const partsList: AyahPart[] = teacherRanges.map((range, i) => {
    const kid = childRanges[i];
    return {
      id: `seg_${box.surah}_${box.ayah}_${i + 1}`,
      tStart: range[0],
      tEnd: range[1],
      ...(kid ? { kStart: kid[0], kEnd: kid[1] } : {}),
    };
  });
  const firstKid = childRanges[0];
  return {
    ...box,
    audioStart: teacherRanges[0][0],
    audioEnd: teacherRanges[0][1],
    ...(firstKid ? { kidsStart: firstKid[0], kidsEnd: firstKid[1] } : {}),
    ...(partsList.length > 1 ? { parts: partsList } : {}),
  };
};

export const applySegmentTimingsToBoxes = (boxes: AyahBox[]): AyahBox[] =>
  boxes.map((box) => withSegmentTimings(box));

// 1) المربعات المدمجة (boxes-dump.json): ندمج التوقيتات في الكائن المشترك AYAH_COORDINATES
for (const src of Object.keys(AYAH_COORDINATES)) {
  const boxes = AYAH_COORDINATES[src];
  if (Array.isArray(boxes)) AYAH_COORDINATES[src] = applySegmentTimingsToBoxes(boxes);
}

// 2) المربعات المحفوظة محلياً على الأجهزة (localStorage): نضيف التوقيتات لصفحات السور المرتبطة
const CALIBRATION_STORAGE_KEY = "mushaf:ayahCoordinates:v6";
try {
  if (typeof window !== "undefined") {
    const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, AyahBox[]>;
      let changed = false;
      for (const src of Object.keys(parsed)) {
        const boxes = parsed[src];
        if (!Array.isArray(boxes)) continue;
        const mapped = applySegmentTimingsToBoxes(boxes);
        if (mapped.some((b, i) => b !== boxes[i])) {
          parsed[src] = mapped;
          changed = true;
        }
      }
      if (changed) localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(parsed));
    }
  }
} catch { /* ignore */ }
