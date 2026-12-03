// يعرض نطاقات الأعمدة (النص) والفجوات بين الكلمات في سطر محدّد من صورة صفحة.
// الاستخدام: node tools/measure-row-gaps.mjs 602 1477 1566
import { Jimp } from "jimp";

const [page, y1, y2] = process.argv.slice(2);
const img = await Jimp.read(`public/pages/${page}.jpg`);
const W = img.bitmap.width;
const cols = new Array(W).fill(0);
for (let y = Number(y1); y <= Number(y2); y++) {
  for (let x = 0; x < W; x++) {
    const c = img.getPixelColor(x, y);
    const r = (c >> 24) & 0xff, g = (c >> 16) & 0xff, b = (c >> 8) & 0xff;
    if (r < 110 && g < 110 && b < 110) cols[x]++;
  }
}
const runs = [];
let start = null;
let gap = 0;
for (let x = 0; x < W; x++) {
  const on = cols[x] > 0;
  if (on) {
    if (start === null) start = x;
    gap = 0;
  } else if (start !== null) {
    gap++;
    if (gap >= 18) {
      runs.push([start, x - gap]);
      start = null;
      gap = 0;
    }
  }
}
if (start !== null) runs.push([start, W - 1]);
console.log(`page ${page} y ${y1}..${y2} runs=${runs.length}`);
runs.forEach(([a, b]) => console.log(`  x=${a}..${b} (w=${b - a + 1})`));
