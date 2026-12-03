// يقارن مراكز مربعات التظليل بأسطر النص الفعلية في كل صفحة ويقترح إزاحة رأسية.
// الاستخدام: node tools/audit-box-rows.mjs
import { Jimp } from "jimp";
import fs from "node:fs";

const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));

const measureRows = async (fileName) => {
  const img = await Jimp.read(`public/pages/${fileName}`);
  const { width, height } = img.bitmap;
  const counts = new Array(height).fill(0);
  for (let y = 60; y < Math.min(height, 1830); y++) {
    let dark = 0, minX = width, maxX = 0;
    for (let x = 0; x < width; x += 2) {
      const c = img.getPixelColor(x, y);
      const r = (c >> 24) & 0xff, g = (c >> 16) & 0xff, b = (c >> 8) & 0xff;
      if (r < 110 && g < 110 && b < 110) { dark++; if (x < minX) minX = x; if (x > maxX) maxX = x; }
    }
    counts[y] = dark > Math.max(3, Math.round((width / 2) * 0.012)) ? { dark, minX, maxX } : null;
  }
  // تجميع الأسطر ودمج الفراغات الصغيرة
  const raw = [];
  let start = null;
  for (let y = 60; y < Math.min(height, 1830); y++) {
    const on = !!counts[y];
    if (on && start === null) start = y;
    if (!on && start !== null) { raw.push([start, y - 1]); start = null; }
  }
  if (start !== null) raw.push([start, Math.min(height, 1830) - 1]);
  // أسطر النص فقط: نستبعد البسملة (نطاق أفقي ضيق) وشريط السورة (طويل جداً)
  const rows = raw
    .filter(([a, b]) => b - a + 1 >= 40 && b - a + 1 <= 130)
    .map(([a, b]) => {
      let minX = width, maxX = 0;
      for (let y = a; y <= b; y++) {
        const c = counts[y];
        if (!c) continue;
        if (c.minX < minX) minX = c.minX;
        if (c.maxX > maxX) maxX = c.maxX;
      }
      return { a, b, mid: Math.round((a + b) / 2), width: maxX - minX };
    })
    .filter((r) => r.width >= 700);
  return rows;
};

for (const [src, boxes] of Object.entries(data)) {
  const name = src.split("/").pop();
  if (!src.startsWith("/pages/")) continue;
  let file = name;
  if (!fs.existsSync(`public/pages/${file}`)) continue;
  const rows = await measureRows(file);
  if (!rows.length) { console.log(`\n${name}: لا أسطر مقاسة`); continue; }

  // اجمع بحسب السورة
  const bySurah = new Map();
  boxes.forEach((b) => {
    if (!bySurah.has(b.surah)) bySurah.set(b.surah, []);
    bySurah.get(b.surah).push(b);
  });

  const report = [];
  for (const [surah, list] of bySurah) {
    let best = { off: 0, cost: Infinity };
    for (let off = -180; off <= 180; off += 5) {
      let cost = 0;
      list.forEach((b) => {
        const c = b.y + b.height / 2 + off;
        const d = Math.min(...rows.map((r) => Math.abs(r.mid - c)));
        cost += d;
      });
      if (cost < best.cost) best = { off, cost };
    }
    const avg = best.cost / list.length;
    report.push({ surah, off: best.off, avg: Math.round(avg) });
  }
  const bad = report.filter((r) => Math.abs(r.off) >= 25);
  console.log(`\n=== ${name} rows=${rows.length} ${bad.length ? "⚠" : "✓"}`);
  console.log("   " + report.map((r) => `س${r.surah}:${r.off >= 0 ? "+" : ""}${r.off}(${r.avg})`).join("  "));
}
