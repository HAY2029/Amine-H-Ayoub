// تحقق مستقل لكل مربع باستخدام نطاق الحبر داخل عرض المربع نفسه (x0..x1)
// بدل الملف الشخصي العام للصفحة، لتفادي تشويش الميداليات/النص المجاور.
// node tools/_verify-boxes.mjs [page]
import { Jimp } from "jimp";
import fs from "node:fs";

const only = process.argv[2] || null;
const PAD_Y = 4, TH = 12, TOL = 6;
const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));

const pages = Object.keys(data).filter((k) => k.startsWith("/pages/"));
const targets = only ? pages.filter((k) => k.includes(`/${only}.`)) : pages;

for (const key of targets) {
  const page = key.match(/(\d+)\.jpg/)[1];
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  const { width: W, height: H } = img.bitmap;
  const boxes = data[key];
  const rows = [];
  for (const b of boxes) {
    if (b.height > 165) { rows.push({ b, flag: "LARGE" }); continue; }
    const x0 = Math.max(2, b.x), x1 = Math.min(W - 3, b.x + b.width - 1);
    const prof = new Int32Array(H);
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = x0; x <= x1; x++) {
        const p = img.getPixelColor(x, y);
        const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, bb = (p >> 8) & 0xff;
        if (0.299 * r + 0.587 * g + 0.114 * bb < 130) n++;
      }
      prof[y] = n;
    }
    const walk = (cy, dir) => {
      let y = Math.round(cy), gap = 0, last = y;
      while (true) {
        const ny = y + dir;
        if (ny <= 40 || ny >= H - 40) break;
        if (prof[ny] > TH) { y = ny; last = ny; gap = 0; } else { y = ny; if (++gap > TOL) break; }
      }
      return last;
    };
    const cy = b.y + b.height / 2;
    const top = walk(cy, -1), bot = walk(cy, 1);
    const detY = Math.max(0, top - PAD_Y), detH = bot - top + 1 + PAD_Y * 2;
    const dCen = Math.round((detY + detH / 2) - cy);
    rows.push({ b, cy, top, bot, detY, detH, dCen });
  }
  console.log(`\n=== page ${page} (${boxes.length} boxes) ===`);
  for (const r of rows) {
    const { b } = r;
    if (r.flag) { console.log(`  س${b.surah}:${b.ayah} LARGE h=${b.height} (skipped)`); continue; }
    const bad = Math.abs(r.dCen) >= 9;
    console.log(
      `  س${b.surah}:${b.ayah} x=${b.x} w=${b.width}  box[y=${b.y},h=${b.height}]  band[y=${r.top}..${r.bot}]  ${
        bad ? `→ new[y=${r.detY},h=${r.detH}] Δc=${r.dCen} ⚠` : `ok Δc=${r.dCen}`
      }`,
    );
  }
}
