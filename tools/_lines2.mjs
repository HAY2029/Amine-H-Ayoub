// كشف سطور النص لكل صفحة: ملف حبر أفقي (x=55..1205, LUM<120)، ثم تقسيم عند الصفوف "المنخفضة".
// node tools/_lines2.mjs 602 [T] [minGap]
import { Jimp } from "jimp";
const page = process.argv[2] || "602";
const T = Number(process.argv[3] || 8);
const MIN_GAP = Number(process.argv[4] || 3);
const X0 = 55, X1 = 1205, LUM = 120;
const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;
const prof = new Int32Array(H);
for (let y = 0; y < H; y++) {
  let n = 0;
  for (let x = X0; x <= X1; x++) {
    const q = img.getPixelColor(x, y);
    const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
    if (0.299 * r + 0.587 * g + 0.114 * b < LUM) n++;
  }
  prof[y] = n;
}
const blank = (y) => prof[y] < T;
const lines = [];
let s = -1, gap = 0;
for (let y = 0; y < H; y++) {
  if (!blank(y)) { if (s < 0) { s = y; } gap = 0; }
  else if (s >= 0) { if (++gap > MIN_GAP) { lines.push([s, y - gap]); s = -1; gap = 0; } }
}
if (s >= 0) lines.push([s, H - 1]);
console.log(`page ${page} T=${T} minGap=${MIN_GAP} lines=${lines.length}`);
for (const [a, b] of lines) {
  let mx = 0, at = 0;
  for (let y = a; y <= b; y++) if (prof[y] > mx) { mx = prof[y]; at = y; }
  console.log(`  y=${a}..${b} (h=${b - a + 1}) peak=${mx}@${at}  pitch=${lines.length > 1 ? "" : ""}`);
}
// الفواصل (pitch) بين قمم السطور
const peaks = [];
for (const [a, b] of lines) { let mx = 0, at = a; for (let y = a; y <= b; y++) if (prof[y] > mx) { mx = prof[y]; at = y; } peaks.push(at); }
const diffs = [];
for (let i = 1; i < peaks.length; i++) diffs.push(peaks[i] - peaks[i - 1]);
console.log("  قمم:", peaks.join(","), "\n  فروق:", diffs.join(","));
