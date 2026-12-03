// يطبع ملف الحبر لكل صف في نطاق x، مع عدّاد الصفوف الفارغة (لتحديد الفجوات الحقيقية بين السطور).
// node tools/_prof.mjs 602 [x0] [x1] [y0] [y1] [dark]
import { Jimp } from "jimp";
const page = process.argv[2] || "602";
const X0 = Number(process.argv[3] || 48);
const X1 = Number(process.argv[4] || 1212);
const Y0 = Number(process.argv[5] || 0);
const Y1 = Number(process.argv[6] || 1930);
const DARK = Number(process.argv[7] || 120);
const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;
const W_ = X1 - X0 + 1;
let zeroRuns = [];
let run = 0;
for (let y = Y0; y <= Math.min(Y1, H - 1); y++) {
  let n = 0;
  for (let x = X0; x <= X1; x++) {
    const q = img.getPixelColor(x, y);
    const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
    if (0.299 * r + 0.587 * g + 0.114 * b < DARK) n++;
  }
  if (n === 0) { run++; }
  else { if (run > 0) { zeroRuns.push([y - run, y - 1, run]); run = 0; }
    if (n > 0) console.log(`${y}\t${n}`);
  }
}
if (run > 0) zeroRuns.push([Math.min(Y1, H - 1) - run + 1, Math.min(Y1, H - 1), run]);
console.log(`\n== نطاقات صفرية (فارغة تماماً) بفجوة ≥3 ==`);
for (const [a, b, n] of zeroRuns.filter((r) => r[2] >= 3)) console.log(`  y=${a}..${b} (فجوة ${n})`);
