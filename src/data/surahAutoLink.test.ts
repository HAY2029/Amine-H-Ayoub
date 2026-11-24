import { describe, expect, it } from "vitest";
import type { AyahBox } from "./ayahCoordinates";
import {
  applyAyahTimingsToBoxes,
  boundariesInSilence,
  buildAyahTimingMap,
  buildSurahTimingPayload,
  collectSurahAyahTargets,
  existingTimingsFromBoxes,
  fillMissingTimings,
  uniqueAyahsWithField,
} from "./surahAutoLink";

const box = (ayah: number, extra: Partial<AyahBox> = {}): AyahBox => ({
  surah: 98,
  ayah,
  x: 10,
  y: ayah * 100,
  width: 400,
  height: 60,
  ...extra,
});

describe("surahAutoLink", () => {
  it("يجمع أرقام الآيات الفريدة للسورة فقط (مع البسملة) مرتّبة", () => {
    const boxes = [box(2), box(0), box(1), box(1), { ...box(3), surah: 99 }];
    expect(collectSurahAyahTargets(boxes, 98)).toEqual([0, 1, 2]);
  });

  it("يحوّل المقاطع إلى خريطة توقيت ويُهمل المدى غير الصالح", () => {
    const segments = [
      { start: 0.5, end: 3.2 },
      { start: 3.4, end: 3.4 },
      { start: 4, end: 7.25 },
    ];
    const map = buildAyahTimingMap(segments, [0, 1, 2]);
    expect([...map.keys()]).toEqual([0, 2]);
    expect(map.get(0)).toEqual({ start: 0.5, end: 3.2 });
    expect(map.get(2)).toEqual({ start: 4, end: 7.25 });
  });

  it("يكتب التوقيت على مربّعات الآية المتطابقة فقط ويترك غيرها كما هو", () => {
    const boxes = [box(1), box(1, { x: 500 }), box(2), { ...box(1), surah: 99 }];
    const changed = applyAyahTimingsToBoxes(boxes, 98, new Map([[1, { start: 1, end: 5 }]]), "teacher");
    expect(changed.changed).toBe(2);
    expect(changed.boxes[0]).toMatchObject({ audioStart: 1, audioEnd: 5 });
    expect(changed.boxes[1]).toMatchObject({ audioStart: 1, audioEnd: 5 });
    expect(changed.boxes[2].audioStart).toBeUndefined();
    expect(changed.boxes[3].audioStart).toBeUndefined();
  });

  it("يكتب على حقل الطفل دون المساس بتوقيت المعلم", () => {
    const boxes = [box(1, { audioStart: 0.2, audioEnd: 1.8 })];
    const out = applyAyahTimingsToBoxes(boxes, 98, new Map([[1, { start: 2, end: 6 }]]), "kids");
    expect(out.boxes[0]).toMatchObject({ audioStart: 0.2, audioEnd: 1.8, kidsStart: 2, kidsEnd: 6 });
  });

  it("يبني مصفوفات المعلم والطفل محاذاة لترتيب الآيات من كل الصفحات", () => {
    const boxes = [
      box(1, { audioStart: 0.5, audioEnd: 4 }),
      box(1, { audioStart: 0.5, audioEnd: 4, x: 500 }),
      box(2, { audioStart: 4, audioEnd: 9, kidsStart: 9, kidsEnd: 14 }),
      box(3, { audioStart: 9, audioEnd: 12 }),
      // بسملة: لا تدخل مصفوفات التوقيتات
      box(0, { audioStart: 0, audioEnd: 0.4 }),
    ];
    const payload = buildSurahTimingPayload(boxes, 98);
    expect(payload.ayahs).toEqual([1, 2, 3]);
    expect(payload.teacher).toEqual([0.5, 4, 9]);
    // الطفل يبدأ من الآية 2 (4 ثوانٍ) ثم تُكرَّر آخر نهاية للآية 3
    expect(payload.kids).toEqual([9, 14]);
    expect(payload.segments.map((s) => `${s.speaker}:${s.ayah}`)).toEqual([
      "teacher:1",
      "teacher:2",
      "kids:2",
      "teacher:3",
    ]);
  });

  it("يجمع التوقيتات الموجودة فقط ولا يعتبر المدى الفارغ توقيتاً", () => {
    const boxes = [
      box(1, { audioStart: 1, audioEnd: 4 }),
      box(2, { kidsStart: 4, kidsEnd: 7 }),
      box(3, { audioStart: 9, audioEnd: 9 }),
      { ...box(4), surah: 99, audioStart: 0, audioEnd: 2 },
    ];
    expect([...existingTimingsFromBoxes(boxes, 98, "teacher").keys()]).toEqual([1]);
    expect([...existingTimingsFromBoxes(boxes, 98, "kids").keys()]).toEqual([2]);
  });

  it("يُكمل الآيات الناقصة فقط ويترك المعتمدة كما هي", () => {
    const existing = new Map([[1, { start: 5, end: 9 }]]);
    const spans = [
      { start: 3, end: 4.8 },
      { start: 9.2, end: 12 },
      { start: 12.4, end: 14 },
    ];
    const filled = fillMissingTimings([0, 1, 2], existing, spans);
    expect(filled.has(1)).toBe(false);
    expect(filled.get(0)).toEqual({ start: 3, end: 4.8 });
    expect(filled.get(2)).toEqual({ start: 9.2, end: 14 });
    expect(existing.get(1)).toEqual({ start: 5, end: 9 });
  });

  it("يعطي كل آية أخذتها المستقلة عند وجود فواصل طويلة (معلّم ← طفل)", () => {
    const spans = [
      { start: 1, end: 5 },
      { start: 5.3, end: 8 }, // نفس الأخذة (فاصل قصير)
      { start: 12, end: 16 },
      { start: 23, end: 27 },
    ];
    const filled = fillMissingTimings([1, 2, 3], new Map(), spans);
    expect(filled.get(1)).toEqual({ start: 1, end: 8 });
    expect(filled.get(2)).toEqual({ start: 12, end: 16 });
    expect(filled.get(3)).toEqual({ start: 23, end: 27 });
  });

  it("يأخذ الأخذة الأولى فقط للآية الواحدة الناقصة أمامها تكرار", () => {
    const spans = [
      { start: 0.3, end: 6.8 },
      { start: 8.1, end: 14.3 },
      { start: 15.3, end: 20.6 },
    ];
    const filled = fillMissingTimings([0], new Map(), spans);
    expect(filled.get(0)).toEqual({ start: 0.3, end: 6.8 });
  });

  it("يميّز الحدّ الواقع في صمت عن الحدّ الواقع وسط الكلام", () => {
    const rms = Array.from({ length: 100 }, () => 0.2);
    for (let i = 45; i <= 60; i++) rms[i] = 0.001;
    expect(boundariesInSilence(rms, [1.0, 0.2])).toEqual([true, false]);
  });

  it("يعيد الآيات المرتبطة فعلاً لكل متحدث", () => {
    const boxes = [box(1, { audioStart: 0, audioEnd: 2 }), box(2, { kidsStart: 2, kidsEnd: 5 }), box(3)];
    expect(uniqueAyahsWithField(boxes, 98, "teacher")).toEqual([1]);
    expect(uniqueAyahsWithField(boxes, 98, "kids")).toEqual([2]);
  });
});
