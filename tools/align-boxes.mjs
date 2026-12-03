/**
 * محاذاة كل مربعات التظليل لسطور النص الحقيقية في الصورة.
 * ----------------------------------------------------------------
 * لكل صفحة:
 *  1) يُحسب ملف الحبر الأفقي بعرض النص الكامل (x=55..1205).
 *  2) تُستخرج «النطاقات» (bands): كل سطر نص أو بسملة أو عنوان سورة،
 *     باستخدام عتبة T وفجوة GAP، مع تقسيم النطاقات الطويلة عند أعمق فجوة
 *     (الأسلوب المعتمد في مشروع quran/ayah-detection).
 *  3) لكل مربع: يُختار النطاق الذي يحوي أكبر قدر من الحبر ضمن نطاقه الأفقي
 *     (x الخاص بالمربع)، فتُضبط (y, height) لتطابق النطاق بهامش صغير.
 *  لا يمسّ x/width/surah/ayah/التوقيتات — فقط y و height.
 *
 *   node tools/align-boxes.mjs            # تقرير فقط
 *   node tools/align-boxes.mjs --write    # كتابة على الملفات الثلاثة
 */
import { Jimp } from "jimp";
import fs from "node:fs";

const WRITE = process.argv.includes("--write");
const X0 = 55, X1 = 1205, LUM = 120, T = 20, GAP = 6, PAD_Y = 4, MINH = 22;
const TARGETS = ["ملف_التظليل/shading_data.json", "boxes-dump.json", "src/data/shading/boxes-dump.json"];

const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const pages = Object.keys(data).filter((k) => k.startsWith("/pages/"));

let totalBoxes = 0, changed = 0, pagesAligned = 0;
const report = [];

for (const key of pages) {
  const page = key.match(/(\d+)\.jpg/)[1];
  if (page === "0") { report.push(`صفحة ${page}: يدوية — تُترك`); continue; }
  let img;
  try { img = await Jimp.read(`public/pages/${page}.jpg`); } catch { report.push(`صفحة ${page}: لا صورة`); continue; }
  const { width: W, height: H } = img.bitmap;

  // مصفوفة بادئة لكل صف للحساب السريع لعدد الحبر في أي نطاق أفقي
  const rowPrefix = [];
  for (let y = 0; y < H; y++) {
    const row = new Int32Array(W + 1);
    let sum = 0;
    for (let x = 0; x < W; x++) {
      const q = img.getPixelColor(x, y);
      const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
      if (0.299 * r + 0.587 * g + 0.114 * b < LUM) sum++;
      row[x + 1] = sum;
    }
    rowPrefix[y] = row;
  }

  // ملف الحبر الأفقي بعرض النص الكامل (للكشف عن النطاقات)
  const prof = new Int32Array(H);
  for (let y = 0; y < H; y++) prof[y] = rowPrefix[y][X1 + 1] - rowPrefix[y][X0];

  // عدد الحبر في مستطيل [x0,x1) × [y0,y1]
  const inkRect = (x0, x1, y0, y1) => {
    let s = 0;
    for (let y = y0; y <= y1; y++) s += rowPrefix[y][x1] - rowPrefix[y][x0];
    return s;
  };

  // نطاقات أولية: صف حبر إذا prof[y] >= T
  const raw = [];
  let s = -1, gap = 0;
  for (let y = 0; y < H; y++) {
    if (prof[y] >= T) { if (s < 0) s = y; gap = 0; }
    else if (s >= 0) { if (++gap > GAP) { raw.push([s, y - gap]); s = -1; gap = 0; } }
  }
  if (s >= 0) raw.push([s, H - 1]);

  // ارتفاع السطر النموذجي
  const hs = raw.map(([a, z]) => z - a + 1).filter((h) => h >= 30 && h <= 130).sort((a, b) => a - b);
  const medH = hs.length ? hs[Math.floor(hs.length / 2)] : 100;

  // تقسيم النطاق الطويل عند أعمق فجوة داخلية
  function splitBand(a, z) {
    const h = z - a + 1;
    if (h <= medH * 1.5) return [[a, z]];
    const lo = Math.round(a + medH * 0.4), hi = Math.round(z - medH * 0.4);
    let cutY = -1, best = Infinity;
    for (let y = lo; y <= hi; y++) if (prof[y] < best) { best = prof[y]; cutY = y; }
    if (cutY < 0 || best > T * 2.0) return [[a, z]];
    return [...splitBand(a, cutY - 1), ...splitBand(cutY, z)];
  }

  const bands = raw.filter(([a, z]) => z - a + 1 >= MINH).flatMap(([a, z]) => splitBand(a, z));

  const boxes = data[key];
  const pageChanges = [];
  let pageChanged = 0;
  boxes.forEach((b) => {
    totalBoxes++;
    const bx0 = Math.max(0, b.x), bx1 = Math.min(W, b.x + b.width);
    if (bx1 <= bx0) return;

    // الملف المحلي للحبر: عدد النقاط المظلمة في كل صف ضمن نطاق x للمربع
    // ثم نجد ذروة الحبر (سطر النص الفعلي) وحدوده السفلية/العليا.
    let peakY = -1, peakVal = 0;
    for (let y = 0; y < H; y++) {
      const v = rowPrefix[y][bx1] - rowPrefix[y][bx0];
      if (v > peakVal) { peakVal = v; peakY = y; }
    }
    if (peakVal < 5) return; // مربع فارغ — لا يُعدّل

    // حدود السطر: نمشي من الذروة حتى ينخفض الحبر عن 8% من الذروة
    const lt = Math.max(2, Math.floor(peakVal * 0.08));
    let ya = peakY, yz = peakY;
    for (let y = peakY; y >= 0; y--) {
      if (rowPrefix[y][bx1] - rowPrefix[y][bx0] < lt) break;
      ya = y;
    }
    for (let y = peakY; y < H; y++) {
      if (rowPrefix[y][bx1] - rowPrefix[y][bx0] < lt) break;
      yz = y;
    }

    const ny = Math.max(0, ya - PAD_Y);
    const nh = Math.min(H - ny, yz - ya + 1 + PAD_Y * 2);

    if (Math.abs(ny - b.y) > 2 || Math.abs(nh - b.height) > 3) {
      pageChanges.push(`س${b.surah}:${b.ayah} y=${b.y}→${ny} h=${b.height}→${nh}`);
      b.y = ny; b.height = nh;
      pageChanged++; changed++;
    }
  });

  if (pageChanged > 0) {
    pagesAligned++;
    report.push(`صفحة ${page}: ${pageChanged}/${boxes.length} تعديل\n   ` + pageChanges.slice(0, 12).join("\n   ") + (pageChanges.length > 12 ? `\n   ... (+${pageChanges.length - 12} آخر)` : ""));
  }
}

console.log(report.join("\n"));
console.log(`\nالإجمالي: ${totalBoxes} مربع، ${changed} معدّل في ${pagesAligned} صفحة (T=${T}, PAD_Y=${PAD_Y})`);

if (WRITE) {
  const json = JSON.stringify(data, null, 2);
  for (const t of TARGETS) {
    fs.writeFileSync(t, t.endsWith("boxes-dump.json") ? json : JSON.stringify(data, null, 0));
    console.log("كُتب", t);
  }
}
