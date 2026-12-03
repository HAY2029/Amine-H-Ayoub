// تحقق مستقل ثانٍ: نطاق الحبر داخل عرض المربع، بعتبة "أي حبر" وفجوة إيقاف
// صغيرة (لا تقطع التشكيل) وحدّ أقصى لارتفاع السطر لمنع عبور سطرين.
// node tools/_verify-boxes2.mjs [page]
import { Jimp } from "jimp";
import fs from "node:fs";

const only = process.argv[2] || null;
const PAD_Y = 4;
const INK_MIN = 1;     // أي بكسل داكن يُعدّ حبراً
const LUM = 165;       // عتبة الدكن
const GAP_STOP = 6;    // صفوف فارغة متتالية = نهاية السطر
const MAX_H = 165;     // أقصى ارتفاع سطر مقبول

const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const pages = Object.keys(data).filter((k) => k.startsWith("/pages/"));
const targets = only ? pages.filter((k) => k.includes(`/${only}.`)) : pages;

for (const key of targets) {
  const page = key.match(/(\d+)\.jpg/)[1];
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  const { width: W, height: H } = img.bitmap;
  const boxes = data[key];
  console.log(`\n=== page ${page} (${boxes.length} boxes) ===`);
  for (const b of boxes) {
    if (b.height > MAX_H) { console.log(`  س${b.surah}:${b.ayah} LARGE h=${b.height}`); continue; }
    const x0 = Math.max(2, b.x), x1 = Math.min(W - 3, b.x + b.width - 1);
    const prof = new Int32Array(H);
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = x0; x <= x1; x++) {
        const p = img.getPixelColor(x, y);
        const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, bb = (p >> 8) & 0xff;
        if (0.299 * r + 0.587 * g + 0.114 * bb < LUM) n++;
      }
      prof[y] = n;
    }
    const isInk = (y) => prof[y] >= INK_MIN;
    const cy = Math.round(b.y + b.height / 2);
    // تأكد أن المركز داخل حبر؛ وإلا ابحث عن أقرب صف فيه حبر
    let start = cy;
    if (!isInk(start)) {
      let d = 1;
      while (d < 80 && !isInk(start - d) && !isInk(start + d)) d++;
      start = isInk(start - d) ? start - d : start + d;
    }
    let top = start, bot = start, gap = 0;
    for (let y = start - 1; y >= 40; y--) { if (isInk(y)) { top = y; gap = 0; } else if (++gap > GAP_STOP) break; }
    gap = 0;
    for (let y = start + 1; y < H - 40; y++) { if (isInk(y)) { bot = y; gap = 0; } else if (++gap > GAP_STOP) break; }
    const bandH = bot - top + 1;
    const detY = Math.max(0, top - PAD_Y), detH = Math.min(H - detY, bandH + PAD_Y * 2);
    const dCen = Math.round((detY + detH / 2) - cy);
    const bridge = bandH > MAX_H ? "  [bridge?]" : "";
    const bad = Math.abs(dCen) >= 9 && bandH <= MAX_H;
    console.log(
      `  س${b.surah}:${b.ayah} x=${b.x} w=${b.width}  box[y=${b.y},h=${b.height}]  band[y=${top}..${bot}] h=${bandH}  ${
        bad ? `→ new[y=${detY},h=${detH}] Δc=${dCen} ⚠` : `ok Δc=${dCen}`
      }${bridge}`,
    );
  }
}
