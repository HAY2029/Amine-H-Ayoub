/**
 * إعادة ضبط (y,height) لكل مربع اعتماداً على حبر الصورة الحقيقي داخل مدى x الخاص بالمربع.
 * لا يمسّ x/width/surah/ayah/التوقيتات — فقط y/height.
 *
 *   node tools/refit-boxes.mjs           # تقرير فقط (لا كتابة)
 *   node tools/refit-boxes.mjs --write    # كتابة على ملفات الإحداثيات الثلاثة
 */
import { Jimp } from "jimp";
import fs from "node:fs";

const WRITE = process.argv.includes("--write");
const LUM = 120;
const MIN_INK = 3;
const GAP = 10;
const PAD_Y = 6;
const TARGETS = ["ملف_التظليل/shading_data.json", "boxes-dump.json", "src/data/shading/boxes-dump.json"];

const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const pages = Object.keys(data).filter((k) => k.startsWith("/pages/"));

let totalBoxes = 0, changed = 0;
const report = [];

for (const key of pages) {
  const page = key.match(/(\d+)\.jpg/)[1];
  const isManual = page === "0";
  let img;
  try { img = await Jimp.read(`public/pages/${page}.jpg`); } catch { continue; }
  const { width: W, height: H } = img.bitmap;

  // prefix per row
  const pref = new Uint16Array(H * (W + 1));
  for (let y = 0; y < H; y++) {
    const ro = y * W, po = y * (W + 1);
    let acc = 0;
    for (let x = 0; x < W; x++) {
      const q = img.getPixelColor(x, y);
      const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
      pref[po + x] = acc;
      if (0.299 * r + 0.587 * g + 0.114 * b < LUM) acc++;
    }
    pref[po + W] = acc;
  }
  const profIn = (x0, x1) => {
    const p = new Int32Array(H);
    const a = Math.max(0, x0), b = Math.min(W - 1, x1);
    for (let y = 0; y < H; y++) { const o = y * (W + 1); p[y] = pref[o + b + 1] - pref[o + a]; }
    return p;
  };

  const boxes = data[key];
  if (isManual) { report.push(`صفحة ${page}: يدوية — تُترك`); continue; }

  // قياس السطور داخل كل مربع
  const segsByBox = boxes.map((b) => {
    const prof = profIn(b.x, b.x + b.width - 1);
    const segs = [];
    let s = -1, last = -1, gap = 0;
    for (let y = 0; y < H; y++) {
      if (prof[y] >= MIN_INK) { if (s < 0) s = y; last = y; gap = 0; }
      else if (s >= 0) { if (++gap > GAP) { segs.push([s, last]); s = -1; gap = 0; } }
    }
    if (s >= 0) segs.push([s, last]);
    return segs;
  });

  // أدنى/أكبر ارتفاع سطر مرشّح
  const heights = segsByBox.flat().map(([a, z]) => z - a + 1).filter((h) => h >= 40 && h <= 150);
  const medH = heights.length ? heights.sort((a, b) => a - b)[Math.floor(heights.length / 2)] : 100;

  const pageChanges = [];
  boxes.forEach((b, i) => {
    totalBoxes++;
    const segs = segsByBox[i];
    if (!segs.length) return;
    const by0 = b.y, by1 = b.y + b.height - 1, bc = (by0 + by1) / 2;
    // أفضل مقطع: أكبر تقاطع، ثم الأقرب للمركز
    let best = null, bestScore = -Infinity;
    for (const [a, z] of segs) {
      const ov = Math.max(0, Math.min(z, by1) - Math.max(a, by0) + 1);
      const dist = Math.abs((a + z) / 2 - bc);
      const score = ov * 1000 - dist;
      if (score > bestScore) { bestScore = score; best = [a, z]; }
    }
    let [a, z] = best;
    // إن كان المقطع مدموجاً (طويل جداً)، اقسمه عند أعمق قاع قريب من مركز المربع
    if (z - a + 1 > medH * 1.7) {
      const prof = profIn(b.x, b.x + b.width - 1);
      const half = medH / 2;
      let cutY = -1, bestVal = Infinity;
      for (let y = Math.round(bc - half); y <= Math.round(bc + half); y++) {
        if (y <= a || y >= z) continue;
        if (prof[y] < bestVal) { bestVal = prof[y]; cutY = y; }
      }
      if (cutY > 0) { if (bc < cutY) z = cutY; else a = cutY; }
    }
    const ny = Math.max(0, a - PAD_Y);
    const nh = Math.min(H - ny, z - a + 1 + PAD_Y * 2);
    if (Math.abs(ny - b.y) > 3 || Math.abs(nh - b.height) > 5) {
      pageChanges.push(`س${b.surah}:${b.ayah} x=${b.x} [y=${b.y},h=${b.height}]→[y=${ny},h=${nh}]`);
      b.y = ny; b.height = nh;
      changed++;
    }
  });
  if (pageChanges.length) report.push(`صفحة ${page}: ${pageChanges.length} تعديل\n   ` + pageChanges.join("\n   "));
}

console.log(report.join("\n"));
console.log(`\nإجمالي المربعات=${totalBoxes} المعدّلة=${changed} (medH-based, LUM=${LUM}, PAD_Y=${PAD_Y})`);

if (WRITE) {
  const json = JSON.stringify(data, null, 2);
  for (const t of TARGETS) {
    if (t === "src/data/shading/boxes-dump.json") continue; // يُكتب أدناه بالصيغة الجميلة
    fs.writeFileSync(t, JSON.stringify(data, null, 0));
    console.log("wrote", t);
  }
}
