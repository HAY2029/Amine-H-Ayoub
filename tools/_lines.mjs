// يطبع أسطر النص المكتشفة من الصورة (بدقة رأسية) لصفحة معيّنة.
// node tools/_lines.mjs 602
import { Jimp } from "jimp";

const page = process.argv[2] || "602";
const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;
const X0 = 48, X1 = 1212;

const prof = new Int32Array(H);
for (let y = 0; y < H; y++) {
  let n = 0;
  for (let x = X0; x <= X1; x++) {
    const p = img.getPixelColor(x, y);
    const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, b = (p >> 8) & 0xff;
    if (0.299 * r + 0.587 * g + 0.114 * b < 120) n++;
  }
  prof[y] = n;
}

const isDeco = (y) => prof[y] > 620;
const TH = 18, GAP = 12, MINH = 30;

const bands = [];
let s = -1, gap = 0, lastInk = -1;
for (let y = 60; y < H - 60; y++) {
  const on = prof[y] > TH && !isDeco(y);
  if (on) { if (s < 0) s = y; lastInk = y; gap = 0; }
  else if (s >= 0) { if (++gap > GAP) { bands.push([s, lastInk]); s = -1; gap = 0; } }
}
if (s >= 0) bands.push([s, lastInk]);

// نطاق أفقي + كثافة لكل سطر
const out = [];
for (const [a, b] of bands) {
  if (b - a + 1 < MINH) continue;
  let minX = W, maxX = 0;
  for (let y = a; y <= b; y++) for (let x = X0; x <= X1; x++) {
    const p = img.getPixelColor(x, y);
    const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, b2 = (p >> 8) & 0xff;
    if (0.299 * r + 0.587 * g + 0.114 * b2 < 120) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  }
  out.push({ a, b, minX, maxX, w: maxX - minX });
}
console.log(`page ${page} (${W}x${H}) lines=${out.length}`);
out.forEach((l, i) => console.log(`#${i} y=${l.a}..${l.b} h=${l.b - l.a + 1} mid=${Math.round((l.a + l.b) / 2)} x=${l.minX}..${l.maxX} w=${l.w}`));
