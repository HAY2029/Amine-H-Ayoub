// كشف نطاقات الحبر المتصلة (bands) لكل صفحة، مستقل عن walk/peaks.
// node tools/_bands.mjs 602 [x0 x1]
import { Jimp } from "jimp";

const page = process.argv[2] || "602";
const X0 = process.argv[3] ? Number(process.argv[3]) : 48;
const X1 = process.argv[4] ? Number(process.argv[4]) : 1212;
const DARK = 120;      // عتبة الحبر
const MIN_INK = 4;     // أقل عدد بكسلات ليُعدّ الصف فيه حبر
const MAX_GAP = 3;     // صفوف فارغة مسموحة داخل النطاق

const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;
const prof = new Int32Array(H);
for (let y = 0; y < H; y++) {
  let n = 0;
  for (let x = X0; x <= X1; x++) {
    const p = img.getPixelColor(x, y);
    const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, b = (p >> 8) & 0xff;
    if (0.299 * r + 0.587 * g + 0.114 * b < DARK) n++;
  }
  prof[y] = n;
}

const bands = [];
let s = -1, lastInk = -1, gap = 0;
for (let y = 0; y < H; y++) {
  const has = prof[y] >= MIN_INK;
  if (has) {
    if (s < 0) s = y;
    lastInk = y;
    gap = 0;
  } else if (s >= 0) {
    if (++gap > MAX_GAP) { bands.push({ top: s, bot: lastInk, peak: -1 }); s = -1; }
  }
}
if (s >= 0) bands.push({ top: s, bot: lastInk, peak: -1 });

for (const b of bands) {
  let pk = b.top, pv = -1;
  for (let y = b.top; y <= b.bot; y++) if (prof[y] > pv) { pv = prof[y]; pk = y; }
  b.peak = pk; b.pv = pv;
}

// استبعد نطاقات الزخرفة (عرض ممتلئ)
const contentW = X1 - X0 + 1;
console.log(`page ${page} H=${H} bands=${bands.length}`);
for (const b of bands.filter((b) => b.pv < contentW * 0.8)) {
  console.log(`  band y=${b.top}..${b.bot} (h=${b.bot - b.top + 1}) mid=${Math.round((b.top + b.bot) / 2)} peak@${b.peak} ink=${b.pv}`);
}
