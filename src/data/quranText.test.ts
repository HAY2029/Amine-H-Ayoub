import { describe, expect, it } from "vitest";
import { ensureCorpus, matchedWordIndices, normalizeArabic, searchWord } from "./quranText";

describe("Arabic Normalization & Quran Search Tests", () => {
  it("normalizes Warsh marks, Yeh Barree (ے/ۓ), and alef/hamza variants", () => {
    expect(normalizeArabic("فِے")).toBe("في");
    expect(normalizeArabic("اَ۬لذِے")).toBe("الذي");
    expect(normalizeArabic("نَارࣰا")).toBe("نارا");
    expect(normalizeArabic("قُلْ هُوَ ٱللَّهُ أَحَدٌ")).toBe("قل هو الله احد");
  });

  it("performs whole-word and multi-word search cleanly across local corpus", async () => {
    const corpus = await ensureCorpus();
    expect(corpus.length).toBeGreaterThan(30);

    const ahadWhole = searchWord("احد", corpus);
    expect(ahadWhole.some((h) => h.app === 112 && h.ayah === 1)).toBe(true);

    const samadHits = searchWord("الصمد", corpus);
    expect(samadHits.some((h) => h.app === 112 && h.ayah === 2)).toBe(true);

    const masadHits = searchWord("مسد", corpus);
    expect(masadHits.some((h) => h.app === 111 && h.ayah === 5)).toBe(true);

    const alladhiHits = searchWord("الذي", corpus);
    expect(alladhiHits.some((h) => h.app === 114 && h.ayah === 5)).toBe(true);

    const fiWhole = searchWord("في", corpus);
    expect(fiWhole.some((h) => h.app === 111 && h.ayah === 5)).toBe(true);
    expect(fiWhole.some((h) => h.app === 114 && h.ayah === 5)).toBe(true);
    // Whole-word "في" must not match "فئة" or words containing "في" as substring unless whole word
    const nasPhrase = searchWord("برب الناس", corpus);
    expect(nasPhrase.some((h) => h.app === 114 && h.ayah === 1)).toBe(true);
  });

  it("distinguishes whole-word matching vs partial matching", async () => {
    const corpus = await ensureCorpus();
    const whole = searchWord("ناس", corpus, { partial: false });
    const partial = searchWord("ناس", corpus, { partial: true });
    expect(partial.length).toBeGreaterThanOrEqual(whole.length);
    expect(partial.some((h) => h.app === 114)).toBe(true);
  });

  it("highlights exact matching word indices for single words and phrases", () => {
    const line = "اَ۬لذِے يُوَسْوِسُ فِے صُدُورِ اِ۬لنَّاسِ";
    const singleIdx = matchedWordIndices(line, "في");
    expect(Array.from(singleIdx)).toEqual([2]);

    const phraseIdx = matchedWordIndices(line, "يوسوس في");
    expect(Array.from(phraseIdx)).toEqual([1, 2]);
  });
});

