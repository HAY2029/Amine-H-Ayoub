// مسح شامل مضبوط: يقارن حافة حبر السطر (top/bot) بحافة المربع.
//   topDelta = band.top - box.y   (سالب = حبر مقطوع أعلى المربع ⇒ المربع منخفض)
//   botDelta = band.bot - box.bottom
// يطبع فقط المربعات التي تُقطع فيها الآية أو تنزاح عن السطر.
// node tools/scan-all.mjs [topTol] [botTol]
import { Jimp } from "jimp";
import fs from "node:fs";

const TOP_TOL = Number(process.argv[2] || 10);
const BOT_TOL = Number(process.argv[3] || 15);
const LUM = 150, MIN_INK = 2, GAP_STOP = 9, PAD_Y = 4, MAX_H = 165;
const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const pages = Object.keys(data).filter((k) => k.startsWith("/pages/"));

let total = 0, flagged = 0, bridged = 0;
const out = {};

for (const key of pages) {
  const page = key.match(/(\d+)\.jpg/)[1];
  let img;
  try { img = await Jimp.read(`public/pages/${page}.jpg`); } catch { continue; }
  const { width: W, height: H } = img.bitmap;
  const boxes = data[key];
  const cache = new Map();
  const profOf = (x0, x1) => {
    const k = x0 + ":" + x1;
    if (cache.has(k)) return cache.get(k);
    const p = new Int32Array(H);
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = x0; x <= x1; x++) {
        const q = img.getPixelColor(x, y);
        const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
        if (0.299 * r + 0.587 * g + 0.114 * b < LUM) n++;
      }
      p[y] = n;
    }
    cache.set(k, p);
    return p;
  };
  for (const b of boxes) {
    total++;
    if (b.height > MAX_H) { bridged++; continue; }
    const x0 = Math.max(2, b.x), x1 = Math.min(W - 3, b.x + b.width - 1);
    const prof = profOf(x0, x1);
    const isInk = (y) => prof[y] >= MIN_INK;
    const cy = Math.round(b.y + b.height / 2);
    let start = cy, d = 0;
    while (d < 90 && !isInk(start)) { start = isInk(cy - d) ? cy - d : (isInk(cy + d) ? cy + d : start); d++; }
    let top = start, bot = start, gap = 0;
    for (let y = start - 1; y >= 40; y--) { if (isInk(y)) { top = y; gap = 0; } else if (++gap > GAP_STOP) break; }
    gap = 0;
    for (let y = start + 1; y < H - 40; y++) { if (isInk(y)) { bot = y; gap = 0; } else if (++gap > GAP_STOP) break; }
    const bandH = bot - top + 1;
    if (bandH > MAX_H) { bridged++; continue; }
    const bott = b.y + b.height - 1;
    const topDelta = top - b.y, botDelta = bot - bott;
    // نُبلّغ فقط عند "قطع" السطر: حبر أعلى المربع أو أسفله (لا عند كونه فسيحاً).
    const clip = topDelta <= -TOP_TOL || botDelta >= BOT_TOL;
    if (!clip) continue;
    flagged++;
    (out[page] ||= []).push({ surah: b.surah, ayah: b.ayah, x: b.x, w: b.width, y: b.y, h: b.height, top, bot, bandH, topDelta, botDelta });
  }
}

console.log(`total=${total} flagged=${flagged} bridged/skip=${bridged}`);
for (const [page, list] of Object.entries(out).sort((a, b) => Number(a[0]) - Number(b[0]))) {
  console.log(`\n— صفحة ${page} (${list.length})`);
  for (const c of list) {
    console.log(`   س${c.surah}:${c.ayah} x=${c.x} w=${c.w} box[y=${c.y},h=${c.h}] band[y=${c.top}..${c.bot}] h=${c.bandH}  topΔ=${c.topDelta} botΔ=${c.botDelta} → new[y=${Math.max(0, c.top - PAD_Y)},h=${c.bandH + PAD_Y * 2}]`);
  }
}
