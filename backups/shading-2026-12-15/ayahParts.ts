import type { AyahBox, AyahPart } from "./ayahCoordinates";
import { splitSpanByQuiet } from "./audioSilence";

/**
 * ayahParts.ts — دعم الآيات الطويلة المقسومة بين المعلم والطفل داخل الآية الواحدة.
 *
 * في التسجيلات الحقيقية (مثل سورة البينة) لا يستطيع المعلم قراءة الآية الطويلة
 * دفعة واحدة، فيقرأها على أجزاء: المعلم الجزء 1 ← الطفل الجزء 1 ← المعلم الجزء 2 …
 *
 * كل جزء يُحفظ داخل مربّع الآية في `parts`، وتبقى `audioStart/audioEnd` و
 * `kidsStart/kidsEnd` محدَّثة كمدى كامل للآية حتى تعمل بقية الأدوات القديمة.
 */

export type Speaker = "teacher" | "kids";

const validRange = (start?: number, end?: number): boolean =>
  start !== undefined && end !== undefined && isFinite(start) && isFinite(end) && end > start + 0.05;

/** أجزاء المربّع المحفوظة، أو جزء واحد مبني على توقيت الآية الكامل */
export const boxParts = (box?: AyahBox | null): AyahPart[] => {
  if (!box) return [];
  const saved = (box.parts || [])
    .filter((p) => validRange(p.tStart, p.tEnd) || validRange(p.kStart, p.kEnd))
    .slice()
    .sort((a, b) => (a.tStart || 0) - (b.tStart || 0));
  if (saved.length > 0) return saved;
  if (validRange(box.audioStart, box.audioEnd)) {
    return [{
      id: `${box.surah}-${box.ayah}-single`,
      tStart: box.audioStart!,
      tEnd: box.audioEnd!,
      kStart: validRange(box.kidsStart, box.kidsEnd) ? box.kidsStart : undefined,
      kEnd: validRange(box.kidsStart, box.kidsEnd) ? box.kidsEnd : undefined,
      label: box.label,
    }];
  }
  return [];
};

export const hasMultipleParts = (box?: AyahBox | null): boolean => {
  if (!box) return false;
  if ((box.parts || []).length > 1) return true;
  return box.parts !== undefined && box.parts.length === 1 && validRange(box.parts[0].kStart, box.parts[0].kEnd);
};

/** مدى تلاوة متحدث واحد داخل جزء */
export const partRange = (part: AyahPart, speaker: Speaker): { start: number; end: number } | null => {
  if (speaker === "kids") {
    return validRange(part.kStart, part.kEnd) ? { start: part.kStart!, end: part.kEnd! } : null;
  }
  return validRange(part.tStart, part.tEnd) ? { start: part.tStart, end: part.tEnd } : null;
};

/** خطوة تشغيل واحدة: متحدث + مدى + رقم الجزء */
export interface PartStep {
  speaker: Speaker;
  start: number;
  end: number;
  partIndex: number;
}

/**
 * ترتيب التشغيل المتناوب لأجزاء الآية:
 * معلم(1) ← طفل(1) ← معلم(2) ← طفل(2) …
 * يُستثنى المتحدث الذي لا يوجد له مدى في الجزء، ويُستثنى الطفل إن لم يُطلب.
 */
export const partSequence = (
  box: AyahBox | null | undefined,
  options: { kids?: boolean } = {},
): PartStep[] => {
  const withKids = options.kids !== false;
  const steps: PartStep[] = [];
  boxParts(box).forEach((part, index) => {
    const teacher = partRange(part, "teacher");
    if (teacher) steps.push({ speaker: "teacher", ...teacher, partIndex: index });
    if (!withKids) return;
    const kids = partRange(part, "kids");
    if (kids) steps.push({ speaker: "kids", ...kids, partIndex: index });
  });
  return steps;
};

/** موضع الخطوة داخل خط تشغيل الأجزاء لمربّع معيّن */
export const findPartStep = (
  box: AyahBox | null | undefined,
  speaker: Speaker,
  partIndex: number | undefined,
  options: { kids?: boolean } = {},
): PartStep | null => {
  if (!box || partIndex === undefined) return null;
  const steps = partSequence(box, options);
  return steps.find((s) => s.partIndex === partIndex && s.speaker === speaker) || null;
};

/** أول موضع يُشغَّل عند الضغط على الآية (أول جزء للمتحدث المطلوب) */
export const firstPartIndex = (box: AyahBox | null | undefined, speaker: Speaker): number | undefined => {
  const steps = partSequence(box, { kids: true }).filter((s) => s.speaker === speaker);
  return steps.length > 0 ? steps[0].partIndex : undefined;
};

let partIdSeed = 0;
const nextPartId = () => `part_${Date.now().toString(36)}_${(partIdSeed += 1)}`;

/**
 * يعيد ضبط المدى الكامل للمربّع من أجزائه (لتوافق الأدوات القديمة).
 *
 * المبدأ: `audioStart/audioEnd` (والطفل مثلهما) يعبّران عن ***أول*** مقطع فقط
 * للمتحدث، لا عن المدى المدموج من أول مقطع لآخر مقطع.
 * لأن المدى المدموج يمرّ فوق مقطع المتحدث الآخر في المنتصف:
 * معلم1 (10→15) ← طفل1 (18→22) ← معلم2 (25→30)
 * المدموج (10→30) يجعل التشغيل والتظليل يعاملان طفل1 كأنه جزء من صوت المعلم.
 * أما الأدوات التي تحتاج نهاية تلاوة المتحدث الكاملة فتقرأ الأجزاء نفسها
 * (`boxParts`/`partSequence`) وتصل لآخر مقطع من هناك.
 */
export const boxWithParts = (box: AyahBox, parts: AyahPart[]): AyahBox => {
  const clean = parts
    .filter((p) => validRange(p.tStart, p.tEnd) || validRange(p.kStart, p.kEnd))
    .map((p) => ({ ...p, label: p.label }))
    .sort((a, b) => a.tStart - b.tStart);
  if (clean.length === 0) {
    const rest: AyahBox = { ...box };
    delete rest.parts;
    return rest;
  }
  const teacherParts = clean.filter((p) => validRange(p.tStart, p.tEnd));
  const kidsParts = clean.filter((p) => validRange(p.kStart, p.kEnd));
  return {
    ...box,
    parts: clean,
    audioStart: teacherParts.length ? teacherParts[0].tStart : box.audioStart,
    // أول مقطع للمعلم فقط — لا ندمج معلم1 ومعلم2 عبر طفل1 في المنتصف
    audioEnd: teacherParts.length ? teacherParts[0].tEnd : box.audioEnd,
    kidsStart: kidsParts.length ? kidsParts[0].kStart : box.kidsStart,
    // أول مقطع للطفل فقط — نفس المبدأ، حتى لا يبتلع طفل2 صوتَ معلم2 بينهما
    kidsEnd: kidsParts.length ? kidsParts[0].kEnd : box.kidsEnd,
  };
};

/** يقسم مدى الآية (معلم وطفل) إلى عدد أجزاء متساوية — تقسيم سريع بنقرة واحدة */
export const splitBoxParts = (box: AyahBox, count = 2): AyahPart[] => {
  const current = boxParts(box);
  const teacherFrom = current.length ? current[0].tStart : box.audioStart;
  const teacherTo = current.length ? current[current.length - 1].tEnd : box.audioEnd;
  const kidsFrom = current.find((p) => p.kStart !== undefined)?.kStart ?? box.kidsStart;
  const kidsTo = [...current].reverse().find((p) => p.kEnd !== undefined)?.kEnd ?? box.kidsEnd;

  const teacherOk = validRange(teacherFrom, teacherTo);
  const kidsOk = validRange(kidsFrom, kidsTo);
  if (!teacherOk && !kidsOk) return current;

  const parts: AyahPart[] = [];
  for (let i = 0; i < count; i++) {
    const part: AyahPart = {
      id: nextPartId(),
      tStart: teacherOk ? Number((teacherFrom! + ((teacherTo! - teacherFrom!) / count) * i).toFixed(2)) : 0,
      tEnd: teacherOk ? Number((teacherFrom! + ((teacherTo! - teacherFrom!) / count) * (i + 1)).toFixed(2)) : 0,
      label: undefined,
    };
    if (kidsOk) {
      part.kStart = Number((kidsFrom! + ((kidsTo! - kidsFrom!) / count) * i).toFixed(2));
      part.kEnd = Number((kidsFrom! + ((kidsTo! - kidsFrom!) / count) * (i + 1)).toFixed(2));
    }
    parts.push(part);
  }
  return parts;
};

/** جزء جديد يبدأ من نهاية آخر جزء */
export const appendBoxPart = (box: AyahBox, atTime: number): AyahPart[] => {
  const current = boxParts(box);
  const last = current[current.length - 1];
  const start = Number((last?.tEnd ?? atTime).toFixed(2));
  return [
    ...current,
    {
      id: nextPartId(),
      tStart: start,
      tEnd: Number((start + 3).toFixed(2)),
      label: undefined,
    },
  ];
};

/**
 * تقسيم ذكي على الوقفات: كل حدّ بين جزأين يقع عند أخفض طاقة صوتية داخل
 * مدى تلاوة المعلم (موضع وقف/نَفَس حقيقي)، ومدى الطفل يُقسَّم تناسبياً
 * مع أطوال أجزاء المعلم كي يبقى التناوب معلّم←طفل متطابقاً.
 * بدون منحنى طاقة (rms) يرجع إلى التقسيم المتساوي.
 */
export const splitBoxPartsSmart = (
  box: AyahBox,
  count = 2,
  rms?: number[] | null,
  frameSec = 0.02,
): AyahPart[] => {
  const current = boxParts(box);
  if (current.length === 0 || count < 2) return current;

  const teacherFrom = current[0].tStart;
  const teacherTo = current[current.length - 1].tEnd;
  const kidsFrom = current.find((p) => p.kStart !== undefined)?.kStart ?? box.kidsStart;
  const kidsTo = [...current].reverse().find((p) => p.kEnd !== undefined)?.kEnd ?? box.kidsEnd;

  const teacherOk = validRange(teacherFrom, teacherTo);
  const kidsOk = validRange(kidsFrom, kidsTo);
  if (!teacherOk && !kidsOk) return current;

  // 1) حدود المعلم: أخفض طاقة داخل المدى إن توفر المنحنى، وإلا تقسيم متساوٍ
  const teacherSpans = Array.from({ length: count }, (_, i) => {
    const start = teacherOk ? teacherFrom! + ((teacherTo! - teacherFrom!) / count) * i : 0;
    const end = teacherOk ? teacherFrom! + ((teacherTo! - teacherFrom!) / count) * (i + 1) : 0;
    return { start: Number(start.toFixed(2)), end: Number(end.toFixed(2)) };
  });
  if (teacherOk && rms && rms.length > 0) {
    // لا نقسّم على المنحنى إلا إذا وُجد تباين حقيقي (وقفة) داخل المدى،
    // وإلا فالمنحنى الموحّد سيجعل الحدّ عند الهامش بدل المنتصف
    const from = Math.max(0, Math.round(teacherFrom! / frameSec));
    const to = Math.min(rms.length, Math.round(teacherTo! / frameSec));
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let f = from; f < to; f++) {
      if (rms[f] < min) min = rms[f];
      if (rms[f] > max) max = rms[f];
    }
    if (max - min > 1e-4) {
      // أقل طول مقبول للجزء (20% من المدى وبحد أقصى ثانيتين)
      // حتى لا يقع الحدّ على نَفَس قرب بداية الآية أو نهايتها
      const minPartSec = Math.min(2, (teacherTo! - teacherFrom!) * 0.2);
      const quiet = splitSpanByQuiet(rms, teacherFrom!, teacherTo!, count, frameSec, minPartSec);
      quiet.forEach((s, i) => {
        teacherSpans[i] = { start: Number(s.start.toFixed(2)), end: Number(s.end.toFixed(2)) };
      });
    }
  }

  // 2) مدى الطفل: تناسبي مع أطوال أجزاء المعلم (نفس نسب التقدم الزمني)
  const teacherTotal = teacherOk ? teacherTo! - teacherFrom! : 0;
  const kidsSpans = kidsOk && teacherTotal > 0
    ? teacherSpans.map((s) => {
        const ratio0 = (s.start - teacherFrom!) / teacherTotal;
        const ratio1 = (s.end - teacherFrom!) / teacherTotal;
        return {
          start: Number((kidsFrom! + (kidsTo! - kidsFrom!) * ratio0).toFixed(2)),
          end: Number((kidsFrom! + (kidsTo! - kidsFrom!) * ratio1).toFixed(2)),
        };
      })
    : [];

  return Array.from({ length: count }, (_, i) => {
    const part: AyahPart = {
      id: nextPartId(),
      tStart: teacherSpans[i]?.start ?? 0,
      tEnd: teacherSpans[i]?.end ?? 0,
      label: undefined,
    };
    if (kidsSpans[i]) {
      part.kStart = kidsSpans[i].start;
      part.kEnd = kidsSpans[i].end;
    }
    return part;
  });
};

/** عدد الأجزاء المقترح حسب طول تلاوة المعلم (الآيات القصيرة لا يُقترح تقسيمها) */
export const suggestedPartCount = (box: AyahBox | null | undefined): number | null => {
  const parts = boxParts(box);
  if (parts.length === 0) return null;
  const teacherFrom = parts[0].tStart;
  const teacherTo = parts[parts.length - 1].tEnd;
  if (!validRange(teacherFrom, teacherTo)) return null;
  const span = teacherTo! - teacherFrom!;
  if (span >= 15) return 3;
  if (span >= 8) return 2;
  return null;
};
