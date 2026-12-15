import type { AyahBox } from "./ayahCoordinates";
import type { AudioSegment } from "./ayahTimings";
import { alignSegmentsToCount, computeSilenceThreshold } from "./audioSilence";

/**
 * surahAutoLink.ts — منطق «ربط السورة كاملة» المستقل عن الواجهة.
 *
 * هذه الدوال نقية (بلا شبكة أو تخزين) حتى يمكن اختبارها مباشرة:
 *  - collectSurahAyahTargets : أي آيات السورة لها مربّع تظليل أصلاً.
 *  - buildAyahTimingMap      : تحويل مقاطع الصوت الموزّعة إلى توقيت لكل آية.
 *  - applyAyahTimingsToBoxes : كتابة التوقيت على مربّعات الآية (معلم أو طفل).
 *  - buildSurahTimingPayload : بناء مصفوفات التوقيتات والمقاطع من كل الصفحات.
 */

export interface AyahTiming {
  start: number;
  end: number;
}

export interface SpeechSpan {
  start: number;
  end: number;
}

export type LinkSpeaker = "teacher" | "kids";

const round2 = (v: number) => Math.round(v * 100) / 100;

/** أرقام الآيات (والبسملة 0 إن كان لها مربّع) لهذه السورة، مرتّبة تصاعدياً */
export const collectSurahAyahTargets = (boxes: AyahBox[], surah: number): number[] =>
  Array.from(new Set(boxes.filter((b) => b.surah === surah).map((b) => b.ayah))).sort((a, b) => a - b);

/** خريطة رقم الآية → مدى صالح؛ المقاطع غير الصالحة تُهمل بدل أن تُكتب توقيتات خاطئة */
export const buildAyahTimingMap = (
  segments: { start: number; end: number }[],
  targets: number[],
): Map<number, AyahTiming> => {
  const map = new Map<number, AyahTiming>();
  targets.forEach((ayah, i) => {
    const seg = segments[i];
    if (!seg) return;
    const start = round2(seg.start);
    const end = round2(seg.end);
    if (!isFinite(start) || !isFinite(end) || end <= start + 0.05) return;
    map.set(ayah, { start, end });
  });
  return map;
};

/** كتابة التوقيت على مربّعات السورة فقط، وإرجاع عدد المربّعات التي تغيّرت */
export const applyAyahTimingsToBoxes = (
  boxes: AyahBox[],
  surah: number,
  timing: Map<number, AyahTiming>,
  speaker: LinkSpeaker,
): { boxes: AyahBox[]; changed: number } => {
  let changed = 0;
  const next = boxes.map((b) => {
    if (b.surah !== surah) return b;
    const t = timing.get(b.ayah);
    if (!t) return b;
    changed += 1;
    return speaker === "kids"
      ? { ...b, kidsStart: t.start, kidsEnd: t.end }
      : { ...b, audioStart: t.start, audioEnd: t.end };
  });
  return { boxes: next, changed };
};

/** التوقيتات الموجودة فعلاً في مربّعات السورة لمتحدث معيّن (لا تُمسّ) */
export const existingTimingsFromBoxes = (
  boxes: AyahBox[],
  surah: number,
  speaker: LinkSpeaker,
): Map<number, AyahTiming> => {
  const map = new Map<number, AyahTiming>();
  boxes
    .filter((b) => b.surah === surah)
    .forEach((b) => {
      if (map.has(b.ayah)) return;
      const start = speaker === "kids" ? b.kidsStart : b.audioStart;
      const end = speaker === "kids" ? b.kidsEnd : b.audioEnd;
      if (start === undefined || end === undefined) return;
      if (!isFinite(start) || !isFinite(end) || end <= start + 0.05) return;
      map.set(b.ayah, { start, end });
    });
  return map;
};

/**
 * يُكمل الآيات التي لا توقيت لها فقط، ويحترم ما هو مربوط مسبقاً (ضبط يدوي مؤكَّد).
 * كل آية ناقصة تُوزَّع داخل المنطقة الحرة بين جارتيها المعروفتين، والحدود تقع
 * على فواصل الصمت الفعلية داخل تلك المنطقة — فلا يتحرّك أي توقيت معتمد.
 */
export const fillMissingTimings = (
  targets: number[],
  existing: Map<number, AyahTiming>,
  spans: SpeechSpan[],
  rms?: number[] | null,
  frameSec = 0.02,
  takeGapSec = 0.9,
): Map<number, AyahTiming> => {
  const filled = new Map<number, AyahTiming>();
  if (targets.length === 0 || spans.length === 0) return filled;

  let i = 0;
  while (i < targets.length) {
    if (existing.has(targets[i])) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < targets.length && !existing.has(targets[j])) j += 1;

    const before = i > 0 ? existing.get(targets[i - 1]) : undefined;
    const after = j < targets.length ? existing.get(targets[j]) : undefined;
    const regionStart = before ? before.end : spans[0].start;
    const regionEnd = after ? after.start : spans[spans.length - 1].end;
    const count = j - i;

    if (count > 0 && regionEnd > regionStart + 0.1) {
      const local = spans
        .filter((s) => s.start >= regionStart - 0.05 && s.end <= regionEnd + 0.05)
        .map((s) => ({ start: Math.max(s.start, regionStart), end: Math.min(s.end, regionEnd) }))
        .filter((s) => s.end > s.start + 0.05);

      // «الأخذات» = مجموعات كلام متصل؛ الفاصل الطويل (توقف معلّم/طفل) يفصل بينها
      const takes: SpeechSpan[] = [];
      local.forEach((s) => {
        const prev = takes[takes.length - 1];
        if (prev && s.start - prev.end <= takeGapSec) prev.end = s.end;
        else takes.push({ ...s });
      });

      if (takes.length === count) {
        // كل آية ناقصة لها أخذة مستقلة (تسجيل معلّم ← طفل)
        takes.forEach((t, k) => filled.set(targets[i + k], { start: round2(t.start), end: round2(t.end) }));
      } else if (count === 1 && takes.length > 1) {
        // آية واحدة ناقصة أمامها عدة أخذات: الأولى هي تلاوة المعلم، والباقي تكرار
        filled.set(targets[i], { start: round2(takes[0].start), end: round2(takes[0].end) });
      } else {
        const pieces = local.length > 0 ? alignSegmentsToCount(local, count, frameSec, rms ?? undefined) : [];
        if (pieces.length === count) {
          pieces.forEach((p, k) => {
            if (!p || !(p.end > p.start + 0.05)) return;
            filled.set(targets[i + k], { start: round2(p.start), end: round2(p.end) });
          });
        }
      }
    }
    i = j;
  }
  return filled;
};

/**
 * فحص موضوعي لكل حدّ: هل يقع في صمت فعلي (طاقة منخفضة حوله) أم وسط الكلام؟
 * يُستخدم لتقرير نتيجة الربط بصدق بدل الادعاء بأن كل الحدود صحيحة.
 */
export const boundariesInSilence = (rms: number[], times: number[], frameSec = 0.02): boolean[] => {
  if (rms.length === 0) return times.map(() => false);
  const threshold = computeSilenceThreshold(rms, { frameSec });
  const half = Math.max(1, Math.round(0.12 / frameSec));
  return times.map((t) => {
    const f = Math.max(0, Math.min(rms.length - 1, Math.round(t / frameSec)));
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, f - half); k <= Math.min(rms.length - 1, f + half); k++) {
      sum += rms[k];
      n += 1;
    }
    return n > 0 && sum / n <= threshold;
  });
};

/** مربّعات السورة المكرّرة (آية ممتدة على أكثر من سطر) يجب أن تحمل نفس التوقيت */
export const uniqueAyahsWithField = (
  boxes: AyahBox[],
  surah: number,
  field: "teacher" | "kids",
): number[] => {
  const has = (b: AyahBox) =>
    field === "teacher"
      ? b.audioStart !== undefined && b.audioEnd !== undefined
      : b.kidsStart !== undefined && b.kidsEnd !== undefined;
  return Array.from(
    new Set(boxes.filter((b) => b.surah === surah && b.ayah > 0 && has(b)).map((b) => b.ayah)),
  ).sort((a, b) => a - b);
};

/**
 * مصفوفات توقيتات السورة كما يتوقعها المشغّل: تبدأ من الآية 1 (البسملة خارج المصفوفة)،
 * وكل مصفوفة مُحاذاة لترتيب الآيات. والآية بلا توقيت تأخذ آخر نهاية معروفة.
 */
export const buildSurahTimingPayload = (
  boxes: AyahBox[],
  surah: number,
): { teacher: number[]; kids: number[]; segments: AudioSegment[]; ayahs: number[] } => {
  const ayahs = Array.from(
    new Set(boxes.filter((b) => b.surah === surah && b.ayah > 0).map((b) => b.ayah)),
  ).sort((a, b) => a - b);

  const teacher: number[] = [];
  const kids: number[] = [];
  const segments: AudioSegment[] = [];
  let lastTeacherEnd = 0;
  let lastKidsEnd = 0;

  ayahs.forEach((ayah) => {
    const tb = boxes.find(
      (b) => b.surah === surah && b.ayah === ayah && b.audioStart !== undefined && b.audioEnd !== undefined,
    );
    if (tb) {
      const end = tb.audioEnd ?? tb.audioStart!;
      teacher.push(tb.audioStart!);
      lastTeacherEnd = end;
      segments.push({
        id: `seg_teacher_${surah}_${ayah}`,
        start: tb.audioStart!,
        end,
        speaker: "teacher",
        ayah,
        label: tb.label || `آية ${ayah}`,
      });
    } else if (teacher.length > 0) {
      teacher.push(lastTeacherEnd);
    }

    const kb = boxes.find(
      (b) => b.surah === surah && b.ayah === ayah && b.kidsStart !== undefined && b.kidsEnd !== undefined,
    );
    if (kb) {
      const end = kb.kidsEnd ?? kb.kidsStart!;
      kids.push(kb.kidsStart!);
      lastKidsEnd = end;
      segments.push({
        id: `seg_kids_${surah}_${ayah}`,
        start: kb.kidsStart!,
        end,
        speaker: "kids",
        ayah,
        label: kb.label || `آية ${ayah}`,
      });
    } else if (kids.length > 0) {
      kids.push(lastKidsEnd);
    }
  });

  return { teacher, kids, segments, ayahs };
};
