import { describe, expect, it } from "vitest";
import {
  boxToPercentRect,
  COORDINATES_DATA_VERSION,
  generateDefaultBoxesForPage,
  getPageAyahBoxes,
  getPageSurahNumbers,
  getSavedAyahCoordinates,
  getSurahFirstPage,
  getSurahPageList,
  isSurahOnPage,
} from "./ayahCoordinates";
import { CODE_QURAN_PAGES } from "./staticPages";
import { getSurahTimings } from "./ayahTimings";

describe("Ayah Shading & Boxes Tests", () => {
  it("covers every ayah of Al-Fatiha (page 0 / fatiha)", () => {
    const boxes = getPageAyahBoxes("/pages/0.jpg");
    // قد تُقسم الآية الطويلة إلى أكثر من مربع (شطرين)، لكن يجب ألا تغيب أي آية
    expect(boxes.length).toBeGreaterThanOrEqual(8);
    const ayahs = Array.from(new Set(boxes.map((b) => b.ayah))).sort((a, b) => a - b);
    expect(ayahs).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(boxes.every((b) => b.surah === 1)).toBe(true);
  });

  it("provides full Surah An-Naba on page 581 (file numbering)", () => {
    const boxes = getPageAyahBoxes("/pages/581.jpg");
    // الآية الطويلة تُظلَّل بمربع لكل سطر تشغله، فيتكرر رقمها بين المربعات
    const surah78Ayahs = Array.from(
      new Set(boxes.filter((b) => b.surah === 78 && b.ayah > 0).map((b) => b.ayah)),
    ).sort((a, b) => a - b);
    expect(surah78Ayahs).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(boxes.filter((b) => b.surah === 78 && b.ayah > 0).length).toBeGreaterThanOrEqual(30);
    // صفحة 582 تكمل النبأ 31-40 ثم تبدأ النازعات (التوليد يغطّي الصفحة كاملة)
    const generated582 = generateDefaultBoxesForPage("/pages/582.jpg");
    expect(generated582.filter((b) => b.surah === 78 && b.ayah > 0)).toHaveLength(10);
    expect(generated582.filter((b) => b.surah === 79 && b.ayah > 0)).toHaveLength(15);
    // وأي تظليل محفوظ لهذه الصفحة يجب أن يكون لسورة موجودة عليها فقط
    const saved582 = getPageAyahBoxes("/pages/582.jpg");
    expect(saved582.length).toBeGreaterThan(0);
    expect(saved582.every((b) => getPageSurahNumbers("/pages/582.jpg").includes(b.surah))).toBe(true);
  });

  it("maps the last pages to the surahs actually printed on their images", () => {
    expect(getPageSurahNumbers("/pages/602.jpg")).toEqual([109, 110, 111]);
    expect(getPageSurahNumbers("/pages/603.jpg")).toEqual([112, 113, 114]);
    expect(getSurahFirstPage(112)).toBe("/pages/603.jpg");
    expect(getSurahFirstPage(100)).toBe("/pages/598.jpg");
    expect(getSurahPageList(78)).toEqual(["/pages/581.jpg", "/pages/582.jpg"]);
  });

  it("never shades a page with boxes belonging to another surah", () => {
    for (const page of CODE_QURAN_PAGES) {
      const allowed = getPageSurahNumbers(page.src);
      if (allowed.length === 0) continue;
      for (const box of getPageAyahBoxes(page.src)) {
        expect(allowed).toContain(box.surah);
        expect(isSurahOnPage(page.src, box.surah)).toBe(true);
      }
    }
  });

  it("ensures all loaded Quran pages have valid, non-empty boxes", () => {
    expect(CODE_QURAN_PAGES.length).toBeGreaterThan(0);
    for (const page of CODE_QURAN_PAGES) {
      expect(page.surahs.length).toBeGreaterThan(0);
      const boxes = getPageAyahBoxes(page.src);
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("keeps Surahs 108-114 boxes properly separated on pages 601, 602, and 603", () => {
    const boxes601 = getPageAyahBoxes("/pages/601.jpg");
    const surah108 = boxes601.filter((b) => b.surah === 108 && b.ayah > 0);
    expect(Array.from(new Set(surah108.map((b) => b.ayah))).sort((a, b) => a - b)).toEqual([1, 2, 3]);
    expect(boxes601.some((b) => b.surah === 107 && b.y >= 1520)).toBe(false);

    const boxes602 = getPageAyahBoxes("/pages/602.jpg");
    const surah111 = boxes602.filter((b) => b.surah === 111 && b.ayah > 0);
    expect(Array.from(new Set(surah111.map((b) => b.ayah))).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);

    const boxes603 = getPageAyahBoxes("/pages/603.jpg");
    const surah114 = boxes603.filter((b) => b.surah === 114 && b.ayah > 0);
    expect(Array.from(new Set(surah114.map((b) => b.ayah))).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
    const a4 = surah114.filter((b) => b.ayah === 4);
    const a5 = surah114.filter((b) => b.ayah === 5);
    expect(a4.every((b4) => a5.every((b5) => b4.y + b4.height <= b5.y + 40 || b4.x >= b5.x + b5.width - 10))).toBe(true);
  });

  it("rejects stale v3 localStorage and keeps versioned v4 coordinates + percent rects", () => {
    localStorage.setItem(
      "mushaf:ayahCoordinates:v3",
      JSON.stringify({ "/pages/603.jpg": [{ surah: 114, ayah: 1, x: 1, y: 1, width: 10, height: 10 }] }),
    );
    localStorage.setItem("mushaf:ayahCoordinates:version", String(COORDINATES_DATA_VERSION - 1));
    const saved = getSavedAyahCoordinates();
    expect(saved["/pages/603.jpg"]).toBeUndefined();
    const boxes603 = getPageAyahBoxes("/pages/603.jpg");
    expect(boxes603.length).toBeGreaterThanOrEqual(20);

    const rect = boxToPercentRect({ x: 126, y: 192.9, width: 630, height: 385.8 });
    expect(rect.leftPct).toBeCloseTo(10, 2);
    expect(rect.topPct).toBeCloseTo(10, 2);
    expect(rect.widthPct).toBeCloseTo(50, 2);
    expect(rect.heightPct).toBeCloseTo(20, 2);
  });

  it("keeps non-overlapping boxes across all 24 Mushaf pages and timings for surahs 78-114 & 1", () => {
    for (const page of CODE_QURAN_PAGES) {
      const boxes = getPageAyahBoxes(page.src);
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[i];
          const o = boxes[j];
          const ox = Math.min(b.x + b.width, o.x + o.width) - Math.max(b.x, o.x);
          const oy = Math.min(b.y + b.height, o.y + o.height) - Math.max(b.y, o.y);
          expect(ox > 8 && oy > 8).toBe(false);
        }
      }
    }
    for (const s of [1, ...Array.from({ length: 37 }, (_, i) => 78 + i)]) {
      const t = getSurahTimings(s);
      expect(t).not.toBeNull();
      expect(t!.teacher.length).toBeGreaterThan(0);
    }
  });
});
