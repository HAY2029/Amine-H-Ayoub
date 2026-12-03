// تحقق نهائي مستقل: لكل مربع، نطاق الحبر داخل عرضه نفسه (x-range) بعتبة متوسطة
// وفجوة إيقاف مضبوطة على فجوات الأسطر الحقيقية (~11-17px). مع قياس حبر الهامش
// أعلى/أسفل المربع للتأكد من عدم بقاء حبر الخط خارج المربع.
// node tools/_verify-boxes3.mjs [page] [lum] [gap] [minink]
import { Jimp } from "jimp";
import fs from "node:fs";

const only = process.argv[2] || null;
const LUM = Number(process.argv[3] || 150);
const GAP_STOP = Number(process.argv[4] || 8);
const MIN_INK = Number(process.argv[5] || 2);
const PAD_Y = 4, MAX_H = 165;

const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const pages = Object.keys(data).filter((k) => k.startsWith("/pages/"));
const targets = only ? pages.filter((k) => k.includes(`/${only}.`)) : pages;

for (const key of targets) {
  const page = key.match(/(\d+)\.jpg/)[1];
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  const { width: W, height: H } = img.bitmap;
  const boxes = data[key];
  console.log(`\n=== page ${page} (${boxes.length} boxes) lum=${LUM} gap=${GAP_STOP} minInk=${MIN_INK} ===`);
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
    const isInk = (y) => prof[y] >= MIN_INK;
    const cy = Math.round(b.y + b.height / 2);
    let start = cy, d = 0;
    while (d < 90 && !isInk(start)) { start = isInk(cy - d) ? cy - d : (isInk(cy + d) ? cy + d : start); d++; }
    let top = start, bot = start, gap = 0;
    for (let y = start - 1; y >= 40; y--) { if (isInk(y)) { top = y; gap = 0; } else if (++gap > GAP_STOP) break; }
    gap = 0;
    for (let y = start + 1; y < H - 40; y++) { if (isInk(y)) { bot = y; gap = 0; } else if (++gap > GAP_STOP) break; }
    const bandH = bot - top + 1;
    // حبر الهامش مباشرة أعلى/أسفل المربع (10px)
    const sum = (a, z) => { let n = 0; for (let y = a; y <= z; y++) n += prof[y]; return n; };
    const upEdge = sum(Math.max(0, b.y - 10), b.y - 1);
    const dnEdge = sum(b.y + b.height, b.y + b.height + 9);
    const detY = Math.max(0, top - PAD_Y), detH = Math.min(H - detY, bandH + PAD_Y * 2);
    const dCen = Math.round((detY + detH / 2) - cy);
    const bad = Math.abs(dCen) >= 9 && bandH <= MAX_H;
    const note = bandH > MAX_H ? " [bridge]" : "";
    console.log(
      `  س${b.surah}:${b.ayah} x=${b.x} w=${b.width} box[y=${b.y},h=${b.height}] band[y=${top}..${bot}] h=${bandH} edge↑=${upEdge}↓=${dnEdge} ${
        bad ? `→ new[y=${detY},h=${detH}] Δc=${dCen} ⚠` : `ok Δc=${dCen}`
      }${note}`,
    );
  }
}
