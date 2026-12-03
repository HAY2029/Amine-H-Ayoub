// تحقق ثالث (المرجع): شبكة أسطر الصفحة من قمم الحبر القوية (جسم السطر)،
// وحدود كل سطر = منتصف المسافة بين قمتين متجاورتين، ثم تُضيّق على الحبر الفعلي.
// هذا المنهج لا يتأثر بالتشكيل (قمم ضعيفة) ولا بالميداليات (تمتد بين الأسطر).
// node tools/_grid-verify.mjs [page]
import { Jimp } from "jimp";
import fs from "node:fs";

const only = process.argv[2] || null;
const LUM = 140;      // عتبة الحبر
const INK_MIN = 6;    // أدنى حبر لاعتبار الصف "حبراً" عند التضييق
const PEK_MIN = 160;  // أدنى قيمة قمة لاعتبارها جسم سطر
const PEK_MERGE = 55; // دمج قمم متقاربة (سطر واحد)
const PAD_Y = 4;

const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const pages = Object.keys(data).filter((k) => k.startsWith("/pages/"));
const targets = only ? pages.filter((k) => k.includes(`/${only}.`)) : pages;

for (const key of targets) {
  const page = key.match(/(\d+)\.jpg/)[1];
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  const { width: W, height: H } = img.bitmap;
  const prof = new Int32Array(H);
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = 40; x <= 1220; x++) {
      const p = img.getPixelColor(x, y);
      const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, b = (p >> 8) & 0xff;
      if (0.299 * r + 0.587 * g + 0.114 * b < LUM) n++;
    }
    prof[y] = n;
  }
  // قمم قوية
  const raw = [];
  for (let y = 1; y < H - 1; y++) {
    if (prof[y] >= PEK_MIN && prof[y] >= prof[y - 1] && prof[y] >= prof[y + 1]) raw.push({ y, v: prof[y] });
  }
  const peaks = [];
  for (const p of raw) {
    const last = peaks[peaks.length - 1];
    if (last && p.y - last.y < PEK_MERGE) { if (p.v > last.v) { last.y = p.y; last.v = p.v; } continue; }
    peaks.push({ ...p });
  }
  // حدود كل سطر
  const cells = peaks.map((p, i) => {
    const prev = peaks[i - 1], next = peaks[i + 1];
    let top = prev ? Math.round((prev.y + p.y) / 2) : Math.max(0, p.y - 55);
    let bot = next ? Math.round((p.y + next.y) / 2) : Math.min(H - 1, p.y + 55);
    // تضييق على الحبر الفعلي
    while (top < p.y && prof[top] < INK_MIN) top++;
    while (bot > p.y && prof[bot] < INK_MIN) bot--;
    return { top, bot, peak: p.y, v: p.v };
  });

  const curBoxes = data[key];
  console.log(`\n=== page ${page} peaks=${peaks.length} boxes=${curBoxes.length} ===`);
  const used = new Set();
  for (const b of curBoxes) {
    if (b.height > 165) { console.log(`  س${b.surah}:${b.ayah} LARGE h=${b.height}`); continue; }
    const cy = b.y + b.height / 2;
    // أقرب قمة
    let best = null, bd = Infinity;
    for (const c of cells) { const d = Math.abs((c.top + c.bot) / 2 - cy); if (d < bd) { bd = d; best = c; } }
    const detY = Math.max(0, best.top - PAD_Y), detH = Math.min(H - detY, best.bot - best.top + 1 + PAD_Y * 2);
    const dCen = Math.round((detY + detH / 2) - cy);
    const bad = Math.abs(dCen) >= 9;
    used.add(best.peak);
    console.log(`  س${b.surah}:${b.ayah} box[y=${b.y},h=${b.height}] → cell[top=${best.top},bot=${best.bot}] peak@${best.peak}  ${
      bad ? `new[y=${detY},h=${detH}] Δc=${dCen} ⚠` : `ok Δc=${dCen}`
    }`);
  }
}
