// يستخرج شبكة سطور الصفحة (bands) من ملف الحبر بعرض كامل، ويقسّم النطاقات المدموجة عند أعمق فجوة.
// node tools/pagelines.mjs 602 [T]
import { Jimp } from "jimp";

const page = process.argv[2] || "602";
const T = Number(process.argv[3] || 20);
const X0 = 55, X1 = 1205, LUM = 120, GAP = 6, MINH = 26;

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

// نطاقات: صف "حبر" إذا prof >= T
const raw = [];
let s = -1, gap = 0;
for (let y = 0; y < H; y++) {
  if (prof[y] >= T) { if (s < 0) s = y; gap = 0; }
  else if (s >= 0) { if (++gap > GAP) { raw.push([s, y - gap]); s = -1; gap = 0; } }
}
if (s >= 0) raw.push([s, H - 1]);

// ارتفاع السطر النموذجي = وسيط ارتفاعات النطاقات المعقولة
const hs = raw.map(([a, z]) => z - a + 1).filter((h) => h >= 30 && h <= 130).sort((a, b) => a - b);
const medH = hs.length ? hs[Math.floor(hs.length / 2)] : 100;

// تقسيم النطاق الطويل عند أعمق فجوة داخلية
function splitBand(a, z) {
  const h = z - a + 1;
  if (h <= medH * 1.5) return [[a, z]];
  const lo = Math.round(a + medH * 0.45), hi = Math.round(z - medH * 0.45);
  let cutY = -1, best = Infinity;
  for (let y = lo; y <= hi; y++) if (prof[y] < best) { best = prof[y]; cutY = y; }
  if (cutY < 0 || best > T * 2.2) return [[a, z]]; // لا فجوة واضحة
  return [...splitBand(a, cutY - 1), ...splitBand(cutY, z)];
}

const bands = raw.filter(([a, z]) => z - a + 1 >= MINH).flatMap(([a, z]) => splitBand(a, z));

console.log(`page ${page} T=${T} medH=${medH}  raw=${raw.length} bands=${bands.length}`);
bands.forEach(([a, z], i) => {
  let mx = 0, at = a;
  for (let y = a; y <= z; y++) if (prof[y] > mx) { mx = prof[y]; at = y; }
  console.log(`  #${i} y=${a}..${z} h=${z - a + 1} peak=${mx}@${at}`);
});
