// يكتشف مراكز أسطر النص (قمم كثافة الحبر) لصفحة، ويقارنها بمراكز مربعات التظليل الحالية.
// node tools/_peaks.mjs 602
import { Jimp } from "jimp";
import fs from "node:fs";

const page = process.argv[2] || "602";
const dump = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;
const X0 = 48, X1 = 1212;

const prof = new Float64Array(H);
for (let y = 0; y < H; y++) {
  let n = 0;
  for (let x = X0; x <= X1; x++) {
    const p = img.getPixelColor(x, y);
    const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, b = (p >> 8) & 0xff;
    if (0.299 * r + 0.587 * g + 0.114 * b < 120) n++;
  }
  prof[y] = n;
}
// تمهيد
const sm = new Float64Array(H);
for (let y = 0; y < H; y++) {
  let s = 0, c = 0;
  for (let k = Math.max(0, y - 5); k <= Math.min(H - 1, y + 5); k++) { s += prof[k]; c++; }
  sm[y] = s / c;
}
const isDeco = (y) => prof[y] > 620;

const peaks = [];
for (let y = 70; y < H - 60; y++) {
  if (isDeco(y) || sm[y] < 22) continue;
  let ok = true;
  for (let d = 1; d <= 42 && ok; d++) {
    if (sm[y - d] > sm[y] || sm[y + d] > sm[y]) ok = false;
  }
  if (!ok) continue;
  if (peaks.length && y - peaks[peaks.length - 1].y < 55) {
    if (sm[y] > sm[peaks[peaks.length - 1].y]) peaks[peaks.length - 1] = { y, v: sm[y] };
  } else peaks.push({ y, v: sm[y] });
}

console.log(`page ${page} peaks=${peaks.length}`);
peaks.forEach((p, i) => console.log(`  peak#${i} y=${p.y} ink=${p.v.toFixed(0)}`));

const boxes = dump[`/pages/${page}.jpg`] || [];
console.log("\nboxes:");
boxes.forEach((b) => {
  const cy = b.y + b.height / 2;
  let best = null, bd = Infinity;
  for (const p of peaks) { const d = Math.abs(p.y - cy); if (d < bd) { bd = d; best = p; } }
  const flag = bd > 22 ? "  <== OFFSET" : "";
  console.log(`  س${b.surah}:${b.ayah} y=${b.y} h=${b.height} cy=${cy.toFixed(0)} → nearest peak ${best ? best.y : "-"} Δ=${best ? (cy - best.y).toFixed(0) : "-"}${flag}`);
});
