// يقيس نطاقات أسطر النص في صورة صفحة المصحف (لتوليد مربعات تظليل مطابقة).
// الاستخدام: node tools/measure-page-rows.mjs 603 602
import { Jimp } from "jimp";

const args = process.argv.slice(2);
const pages = args.length ? args : ["603", "602"];

for (const page of pages) {
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  const { width, height } = img.bitmap;
  const rows = [];
  for (let y = 0; y < height; y++) {
    let dark = 0;
    for (let x = 0; x < width; x += 2) {
      const c = img.getPixelColor(x, y);
      const r = (c >> 24) & 0xff, g = (c >> 16) & 0xff, b = (c >> 8) & 0xff;
      // نص أسود/داكن فقط (نتجاهل الزخارف الخضراء والملونة)
      if (r < 110 && g < 110 && b < 110) dark++;
    }
    rows.push(dark);
  }
  const threshold = Math.max(3, Math.round(width / 2 * 0.012));
  const bands = [];
  let start = null;
  for (let y = 0; y < height; y++) {
    const on = rows[y] > threshold;
    if (on && start === null) start = y;
    if (!on && start !== null) {
      if (y - start >= 6) bands.push([start, y - 1]);
      start = null;
    }
  }
  if (start !== null) bands.push([start, height - 1]);

  console.log(`\n=== page ${page} (${width}x${height}) bands=${bands.length} ===`);
  bands.forEach(([a, b], i) => console.log(`#${i} y=${a}..${b} h=${b - a + 1} mid=${Math.round((a + b) / 2)}`));

  // النطاق الأفقي للنص داخل كل سطر
  bands.forEach(([a, b], i) => {
    let minX = width, maxX = 0;
    for (let y = a; y <= b; y++) {
      for (let x = 0; x < width; x += 2) {
        const c = img.getPixelColor(x, y);
        const r = (c >> 24) & 0xff, g = (c >> 16) & 0xff, b2 = (c >> 8) & 0xff;
        if (r < 110 && g < 110 && b2 < 110) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
      }
    }
    if (maxX > minX) console.log(`   #${i} x=${minX}..${maxX}`);
  });
}
