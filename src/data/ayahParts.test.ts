import { describe, expect, it } from "vitest";
import type { AyahBox } from "./ayahCoordinates";
import {
  boxParts,
  splitBoxParts,
  splitBoxPartsSmart,
  suggestedPartCount,
} from "./ayahParts";

/** مربّع آية نموذجي: معلم 10→20 ثانية، طفل 30→45 ثانية */
const makeBox = (overrides: Partial<AyahBox> = {}): AyahBox => ({
  surah: 98,
  ayah: 1,
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  audioStart: 10,
  audioEnd: 20,
  kidsStart: 30,
  kidsEnd: 45,
  ...overrides,
});

/** منحنى طاقة بطول `seconds` (بمعدل 20ms) بقيمة موحّدة مع انخفاضات عند نقاط محددة */
const buildRms = (seconds: number, dips: Record<number, number>, level = 0.1): number[] => {
  const frames = Math.round(seconds / 0.02);
  return Array.from({ length: frames }, (_, i) => dips[Number((i * 0.02).toFixed(2))] ?? level);
};

describe("splitBoxPartsSmart", () => {
  it("يضع الحدّ عند أخفض طاقة داخل مدى المعلم ويقسم الطفل تناسبياً", () => {
    const box = makeBox();
    // وقفة حقيقية عند 16s (الإطار 800) داخل مدى المعلم 10→20
    const dips: Record<number, number> = {};
    dips[16] = 0.001;
    const rms = buildRms(25, dips);

    const parts = splitBoxPartsSmart(box, 2, rms);
    expect(parts).toHaveLength(2);

    // حد المعلم عند الوقفة: الجزء الأول 10→16 والثاني 16→20
    expect(parts[0].tStart).toBeCloseTo(10, 1);
    expect(parts[0].tEnd).toBeCloseTo(16, 1);
    expect(parts[1].tStart).toBeCloseTo(16, 1);
    expect(parts[1].tEnd).toBeCloseTo(20, 1);

    // الطفل تناسبي: نسبة المعلم الأول 6/10 من 30→45 = 30→39
    expect(parts[0].kStart).toBeCloseTo(30, 1);
    expect(parts[0].kEnd).toBeCloseTo(39, 1);
    expect(parts[1].kStart).toBeCloseTo(39, 1);
    expect(parts[1].kEnd).toBeCloseTo(45, 1);
  });

  it("يقسم ثلاثة أجزاء عند أخفض نقطتين مع تباعد بين الحدود", () => {
    const box = makeBox();
    const dips: Record<number, number> = {};
    dips[13.5] = 0.002;
    dips[16.8] = 0.001;
    const rms = buildRms(25, dips);

    const parts = splitBoxPartsSmart(box, 3, rms);
    expect(parts).toHaveLength(3);
    const cuts = parts.slice(1).map((p) => p.tStart);
    expect(cuts[0]).toBeCloseTo(13.5, 1);
    expect(cuts[1]).toBeCloseTo(16.8, 1);
    // تغطية كاملة بلا فراغات
    expect(parts[0].tStart).toBeCloseTo(10, 1);
    expect(parts[2].tEnd).toBeCloseTo(20, 1);
  });

  it("يرجع للتقسيم المتساوي عندما لا يتوفر منحنى الطاقة", () => {
    const box = makeBox();
    const smart = splitBoxPartsSmart(box, 2, null);
    const equal = splitBoxParts(box, 2);
    for (let i = 0; i < 2; i++) {
      expect(smart[i].tStart).toBeCloseTo(equal[i].tStart, 1);
      expect(smart[i].tEnd).toBeCloseTo(equal[i].tEnd, 1);
      expect(smart[i].kStart).toBeCloseTo(equal[i].kStart!, 1);
      expect(smart[i].kEnd).toBeCloseTo(equal[i].kEnd!, 1);
    }
  });

  it("يتجاهل النَّفَس القريب من حافة الآية ولا ينتج جزءاً قصيراً بلا فائدة", () => {
    const box = makeBox(); // معلم 10→20
    const dips: Record<number, number> = {};
    dips[10.4] = 0.0005; // نَفَس أهدأ لكنه قرب البداية (0.4s فقط)
    dips[16] = 0.001;    // وقفة حقيقية في المنتصف
    const rms = buildRms(25, dips);

    const parts = splitBoxPartsSmart(box, 2, rms);
    expect(parts).toHaveLength(2);
    // الحدّ عند الوقفة الوسطى لا عند النَّفَس الحافّي
    expect(parts[0].tEnd).toBeCloseTo(16, 1);
    expect(parts[1].tStart).toBeCloseTo(16, 1);
    // لا جزء أقصر من الحد الأدنى (20% من المدى = 2s)
    expect(parts[0].tEnd - parts[0].tStart).toBeGreaterThanOrEqual(1.9);
    expect(parts[1].tEnd - parts[1].tStart).toBeGreaterThanOrEqual(1.9);
  });

  it("يرجع للتقسيم المتساوي عندما لا توجد وقفة واضحة في المنحنى", () => {
    const box = makeBox();
    const rms = buildRms(25, {}); // طاقة موحّدة بلا انخفاضات
    const parts = splitBoxPartsSmart(box, 2, rms);
    expect(parts).toHaveLength(2);
    expect(parts[0].tEnd).toBeCloseTo(15, 1); // منتصف المدى تماماً
    expect(parts[1].tStart).toBeCloseTo(15, 1);
  });

  it("لا يغير شيئاً لعدد أجزاء أقل من اثنين أو لمدى غير صالح", () => {
    const box = makeBox();
    const single = splitBoxPartsSmart(box, 1, null);
    expect(single).toHaveLength(1);
    expect(single[0].tStart).toBeCloseTo(10, 1);

    const invalid = splitBoxPartsSmart(makeBox({ audioStart: 5, audioEnd: 5, kidsStart: undefined, kidsEnd: undefined }), 2, null);
    expect(invalid).toHaveLength(0);
  });
});

describe("suggestedPartCount", () => {
  it("يقترح عدداً حسب طول تلاوة المعلم", () => {
    expect(suggestedPartCount(makeBox({ audioStart: 10, audioEnd: 15 }))).toBeNull(); // 5s قصيرة
    expect(suggestedPartCount(makeBox({ audioStart: 10, audioEnd: 20 }))).toBe(2); // 10s
    expect(suggestedPartCount(makeBox({ audioStart: 10, audioEnd: 27 }))).toBe(3); // 17s
    expect(suggestedPartCount(null)).toBeNull();
  });
});

describe("boxParts", () => {
  it("يبني جزءاً واحداً من المدى الكامل عندما لا توجد أجزاء محفوظة", () => {
    const parts = boxParts(makeBox());
    expect(parts).toHaveLength(1);
    expect(parts[0].tStart).toBe(10);
    expect(parts[0].tEnd).toBe(20);
    expect(parts[0].kStart).toBe(30);
    expect(parts[0].kEnd).toBe(45);
  });
});
